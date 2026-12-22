import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import PDFDocument from 'pdfkit';
import { execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { calculateGstTotals } from '../utils/gst.js';
import { emitToUser } from '../services/realtime.js';
import { logActivity } from '../services/activity.js';

const router = Router();

const itemSchema = z.object({
  product_id: z.string().optional().nullable(),
  item_name: z.string().min(1),
  description: z.string().optional().nullable(),
  quantity: z.number().positive(),
  unit_price: z.number().nonnegative(),
  discount_amount: z.number().nonnegative().default(0),
  tax_rate: z.number().min(0).max(100).default(18),
});

const invoiceSchema = z.object({
  customer_id: z.string().optional().nullable(),
  contact_id: z.string().optional().nullable(),
  customer_name: z.string().min(1),
  business_name: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  billing_address: z.string().optional().nullable(),
  customer_gstin: z.string().optional().nullable(),
  invoice_date: z.string().min(1),
  due_date: z.string().min(1),
  currency: z.string().default('INR'),
  gst_mode: z.enum(['cgst_sgst', 'igst', 'none']).default('cgst_sgst'),
  overall_discount: z.number().nonnegative().default(0),
  additional_charges: z.number().nonnegative().default(0),
  payment_terms: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  status: z.enum(['draft', 'issued']).default('issued'),
  items: z.array(itemSchema).min(1),
});

async function nextInvoiceNumber(userId: string, documentType: 'proforma' | 'invoice' = 'invoice'): Promise<string> {
  const biz = await queryOne<{ invoice_prefix: string | null }>(
    `SELECT invoice_prefix FROM business_profiles WHERE user_id = ?`,
    [userId]
  );
  const prefix = documentType === 'proforma' ? 'PI' : (biz?.invoice_prefix || 'INV');
  const year = new Date().getFullYear();
  const countRow = await queryOne<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM invoices WHERE user_id = ? AND COALESCE(document_type, 'invoice') = ?`,
    [userId, documentType]
  );
  const seq = String(Number(countRow?.cnt ?? 0) + 1).padStart(3, '0');
  return `${prefix}-${year}-${seq}`;
}

router.get('/', requireAuth, async (req: Request, res: Response) => {
  const invoices = await queryAll(`SELECT * FROM invoices WHERE user_id = ? ORDER BY created_at DESC`, [req.user!.id]);
  res.json({ invoices });
});

router.post('/', requireAuth, async (req: Request, res: Response) => {
  const parsed = invoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid invoice data' });
    return;
  }
  const d = parsed.data;
  const userId = req.user!.id;
  const calc = calculateGstTotals(d.items, {
    gstMode: d.gst_mode,
    overallDiscount: d.overall_discount,
    additionalCharges: d.additional_charges,
  });

  const id = uuidv4();
  const invoiceNumber = await nextInvoiceNumber(userId);
  await execute(
    `INSERT INTO invoices (
      id, user_id, invoice_number, customer_id, contact_id, customer_name, business_name,
      phone, email, billing_address, customer_gstin, invoice_date, due_date, currency, gst_mode,
      subtotal, discount_total, taxable_amount, cgst_amount, sgst_amount, igst_amount,
      additional_charges, grand_total, paid_amount, balance_due, payment_terms, notes, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
    [
      id,
      userId,
      invoiceNumber,
      d.customer_id || null,
      d.contact_id || null,
      d.customer_name,
      d.business_name || null,
      d.phone || null,
      d.email || null,
      d.billing_address || null,
      d.customer_gstin || null,
      d.invoice_date,
      d.due_date,
      d.currency,
      d.gst_mode,
      calc.subtotal,
      calc.itemDiscountTotal + calc.overallDiscount,
      calc.taxableAmount,
      calc.cgstAmount,
      calc.sgstAmount,
      calc.igstAmount,
      calc.additionalCharges,
      calc.grandTotal,
      calc.grandTotal,
      d.payment_terms || 'Net 15 Days',
      d.notes || null,
      d.status,
    ]
  );

  for (let i = 0; i < calc.items.length; i++) {
    const it = calc.items[i];
    await execute(
      `INSERT INTO invoice_items (id, invoice_id, product_id, item_name, description, quantity, unit_price, discount_amount, tax_rate, tax_amount, line_total, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuidv4(), id, it.product_id || null, it.item_name, it.description || null, it.quantity, it.unit_price, it.discount_amount, it.tax_rate, it.tax_amount, it.line_total, i]
    );
  }

  const created = await queryOne(`SELECT * FROM invoices WHERE id = ?`, [id]);
  emitToUser(userId, 'invoices:changed', { action: 'created', invoice: created });
  await logActivity({
    userId,
    entityType: 'invoice',
    entityId: id,
    action: 'created',
    description: `Created invoice ${invoiceNumber} for ${d.customer_name} (${d.currency} ${calc.grandTotal})`,
  });

  res.status(201).json({ invoice: created, items: calc.items });
});

// Convert Quotation -> ProForma Invoice or Invoice (never marks as paid automatically)
router.post('/from-quotation/:quotationId', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const bodySchema = z.object({
    document_type: z.enum(['proforma', 'invoice']).default('invoice'),
    hsn_code: z.string().max(40).optional().nullable(),
  });
  const parsedBody = bodySchema.safeParse(req.body || {});
  const documentType: 'proforma' | 'invoice' = parsedBody.success ? parsedBody.data.document_type : 'invoice';
  const hsnCode = parsedBody.success ? (parsedBody.data.hsn_code?.trim() || null) : null;

  const q = await queryOne<Record<string, any>>(
    `SELECT * FROM quotations WHERE id = ? AND user_id = ?`,
    [String(req.params.quotationId), userId]
  );
  if (!q) {
    res.status(404).json({ error: 'Quotation not found' });
    return;
  }

  const existingInvoice = await queryOne<{ id: string; invoice_number: string; document_type: string }>(
    `SELECT id, invoice_number, COALESCE(document_type, 'invoice') AS document_type FROM invoices WHERE quotation_id = ? AND user_id = ?`,
    [q.id, userId]
  );
  if (existingInvoice) {
    res.status(409).json({
      error: `${existingInvoice.document_type === 'proforma' ? 'ProForma Invoice' : 'Invoice'} ${existingInvoice.invoice_number} has already been created for this quotation.`,
      invoice: existingInvoice,
    });
    return;
  }

  const qItems = await queryAll<Record<string, any>>(
    `SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY sort_order ASC`,
    [q.id]
  );

  const invoiceId = uuidv4();
  const invoiceNumber = await nextInvoiceNumber(userId, documentType);
  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

  await execute(
    `INSERT INTO invoices (
      id, user_id, invoice_number, quotation_id, customer_id, contact_id,
      customer_name, business_name, phone, email, billing_address, customer_gstin,
      invoice_date, due_date, currency, gst_mode, subtotal, discount_total,
      taxable_amount, cgst_amount, sgst_amount, igst_amount, additional_charges,
      grand_total, paid_amount, balance_due, payment_terms, notes, document_type, hsn_code, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'issued')`,
    [
      invoiceId,
      userId,
      invoiceNumber,
      q.id,
      q.customer_id,
      q.contact_id,
      q.customer_name,
      q.business_name,
      q.phone,
      q.email,
      q.billing_address,
      q.customer_gstin,
      today,
      due,
      q.currency,
      q.gst_mode,
      q.subtotal,
      Number(q.item_discount_total || 0) + Number(q.overall_discount || 0),
      q.taxable_amount,
      q.cgst_amount,
      q.sgst_amount,
      q.igst_amount,
      q.additional_charges,
      q.grand_total,
      q.grand_total,
      q.payment_terms,
      `Converted from Quotation ${q.quotation_number}`,
      documentType,
      hsnCode,
    ]
  );

  for (const it of qItems) {
    await execute(
      `INSERT INTO invoice_items (id, invoice_id, product_id, item_name, description, quantity, unit_price, discount_amount, tax_rate, tax_amount, line_total, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuidv4(), invoiceId, it.product_id, it.item_name, it.description, it.quantity, it.unit_price, it.discount_amount, it.tax_rate, it.tax_amount, it.line_total, it.sort_order]
    );
  }

  const created = await queryOne(`SELECT * FROM invoices WHERE id = ?`, [invoiceId]);
  emitToUser(userId, 'invoices:changed', { action: 'converted', invoice: created });
  await logActivity({
    userId,
    entityType: 'invoice',
    entityId: invoiceId,
    action: documentType === 'proforma' ? 'converted_from_quotation_to_proforma' : 'converted_from_quotation',
    description: `Converted quotation ${q.quotation_number} to ${documentType === 'proforma' ? 'ProForma Invoice' : 'Invoice'} ${invoiceNumber}`,
  });

  res.status(201).json({ invoice: created });
});

// Convert ProForma Invoice -> Final Invoice
router.post('/:id/convert-to-invoice', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const inv = await queryOne<Record<string, any>>(
    `SELECT * FROM invoices WHERE id = ? AND user_id = ?`,
    [String(req.params.id), userId]
  );
  if (!inv) {
    res.status(404).json({ error: 'ProForma Invoice not found' });
    return;
  }
  if ((inv.document_type || 'invoice') !== 'proforma') {
    res.status(400).json({ error: 'This record is already a final Invoice.' });
    return;
  }

  const newNumber = await nextInvoiceNumber(userId, 'invoice');
  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

  await execute(
    `UPDATE invoices
     SET document_type = 'invoice',
         invoice_number = ?,
         invoice_date = ?,
         due_date = ?,
         status = 'issued',
         notes = ?,
         updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`,
    [
      newNumber,
      today,
      due,
      inv.notes ? `${inv.notes} (Converted from ProForma ${inv.invoice_number})` : `Converted from ProForma ${inv.invoice_number}`,
      inv.id,
      userId,
    ]
  );

  const updated = await queryOne(`SELECT * FROM invoices WHERE id = ?`, [inv.id]);
  emitToUser(userId, 'invoices:changed', { action: 'converted_to_invoice', invoice: updated });
  await logActivity({
    userId,
    entityType: 'invoice',
    entityId: String(inv.id),
    action: 'converted_proforma_to_invoice',
    description: `Converted ProForma Invoice ${inv.invoice_number} to Invoice ${newNumber}`,
  });

  res.json({ invoice: updated });
});

router.get('/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const invoice = await queryOne(`SELECT * FROM invoices WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  if (!invoice) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }
  const [items, payments, business] = await Promise.all([
    queryAll(`SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC`, [String(req.params.id)]),
    queryAll(`SELECT * FROM payments WHERE invoice_id = ? ORDER BY payment_date DESC, created_at DESC`, [String(req.params.id)]),
    queryOne(`SELECT * FROM business_profiles WHERE user_id = ?`, [userId]),
  ]);
  res.json({ invoice, items, payments, business });
});

router.post('/:id/payments', requireAuth, async (req: Request, res: Response) => {
  const schema = z.object({
    payment_date: z.string().min(1),
    amount: z.number().positive('Payment amount must be greater than 0'),
    payment_method: z.string().default('UPI'),
    transaction_ref: z.string().optional().nullable(),
    notes: z.string().optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid payment data' });
    return;
  }
  const userId = req.user!.id;
  const inv = await queryOne<{ id: string; invoice_number: string; grand_total: number; paid_amount: number; customer_id: string | null }>(
    `SELECT id, invoice_number, grand_total, paid_amount, customer_id FROM invoices WHERE id = ? AND user_id = ?`,
    [String(req.params.id), userId]
  );
  if (!inv) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }

  const d = parsed.data;
  const paymentId = uuidv4();
  await execute(
    `INSERT INTO payments (id, user_id, invoice_id, payment_date, amount, payment_method, transaction_ref, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [paymentId, userId, inv.id, d.payment_date, d.amount, d.payment_method, d.transaction_ref || null, d.notes || null]
  );

  const newPaid = Math.round((Number(inv.paid_amount || 0) + d.amount) * 100) / 100;
  const balance = Math.max(0, Math.round((Number(inv.grand_total) - newPaid) * 100) / 100);
  const nextStatus = balance <= 0 ? 'paid' : 'partially_paid';

  await execute(
    `UPDATE invoices SET paid_amount = ?, balance_due = ?, status = ?, updated_at = datetime('now') WHERE id = ?`,
    [newPaid, balance, nextStatus, inv.id]
  );

  if (inv.customer_id) {
    await execute(
      `UPDATE customers SET total_revenue = total_revenue + ? WHERE id = ?`,
      [d.amount, inv.customer_id]
    );
  }

  const updated = await queryOne(`SELECT * FROM invoices WHERE id = ?`, [inv.id]);
  emitToUser(userId, 'invoices:changed', { action: 'payment_recorded', invoice: updated });
  await logActivity({
    userId,
    entityType: 'invoice',
    entityId: inv.id,
    action: 'payment_recorded',
    description: `Recorded payment of ${d.amount} for ${inv.invoice_number} (${nextStatus})`,
  });

  res.status(201).json({ invoice: updated, paymentId });
});

router.get('/:id/pdf', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const inv = await queryOne<Record<string, any>>(`SELECT * FROM invoices WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  if (!inv) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }
  const items = await queryAll<Record<string, any>>(`SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC`, [inv.id]);
  const biz = await queryOne<Record<string, any>>(`SELECT * FROM business_profiles WHERE user_id = ?`, [userId]);

  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${inv.invoice_number}.pdf"`);
  doc.pipe(res);

  doc.fontSize(20).fillColor('#5b21b6').text(biz?.business_name || req.user!.full_name);
  doc.fontSize(10).fillColor('#4b5563').text(biz?.address || '');
  if (biz?.gstin) doc.text(`GSTIN: ${biz.gstin}`);
  doc.moveDown();

  const isProforma = (inv.document_type || 'invoice') === 'proforma';
  doc.fontSize(16).fillColor('#111827').text(`${isProforma ? 'PROFORMA INVOICE' : 'TAX INVOICE'}: ${inv.invoice_number}`, { align: 'right' });
  doc.fontSize(10).text(`Date: ${inv.invoice_date} | Due: ${inv.due_date} | Status: ${String(inv.status).toUpperCase()}`, { align: 'right' });
  if (inv.hsn_code) doc.fontSize(10).text(`HSN Code: ${inv.hsn_code}`, { align: 'right' });
  doc.moveDown();

  doc.fontSize(11).fillColor('#111827').text(`Bill To: ${inv.customer_name}`);
  if (inv.business_name) doc.fontSize(10).text(inv.business_name);
  if (inv.billing_address) doc.text(inv.billing_address);
  if (inv.customer_gstin) doc.text(`Customer GSTIN: ${inv.customer_gstin}`);
  doc.moveDown();

  for (const it of items) {
    doc.text(`${it.item_name}  |  Qty: ${it.quantity}  |  ${inv.currency} ${it.unit_price}  |  Tax: ${it.tax_rate}%  |  Total: ${inv.currency} ${it.line_total}`);
  }

  doc.moveDown();
  doc.text(`Grand Total: ${inv.currency} ${inv.grand_total}`, { align: 'right' });
  doc.text(`Paid Amount: ${inv.currency} ${inv.paid_amount}`, { align: 'right' });
  doc.fontSize(13).fillColor('#5b21b6').text(`Balance Due: ${inv.currency} ${inv.balance_due}`, { align: 'right' });
  doc.moveDown(2);
  doc.fontSize(8.5).fillColor('#1d4ed8').text('Generated By LeadNote', { align: 'center' });
  doc.end();
});

router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  await execute(`DELETE FROM invoices WHERE id = ? AND user_id = ?`, [String(req.params.id), req.user!.id]);
  emitToUser(req.user!.id, 'invoices:changed', { action: 'deleted', id: String(req.params.id) });
  res.json({ message: 'Invoice deleted' });
});

export default router;
