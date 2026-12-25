import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { batchWrite, execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { calculateGstTotals } from '../utils/gst.js';
import { streamCommercialPdf } from '../utils/pdfDocument.js';
import { emitToUser } from '../services/realtime.js';
import { createNotification, logActivity } from '../services/activity.js';

const router = Router();
let ensuredTrackingCols = false;

async function ensureInvoiceTrackingColumns() {
  if (ensuredTrackingCols) return;
  for (const sql of [
    `ALTER TABLE invoices ADD COLUMN sent_at TEXT`,
    `ALTER TABLE invoices ADD COLUMN response_status TEXT DEFAULT 'not_sent'`,
  ]) {
    try {
      await execute(sql);
    } catch {
      // Column already exists
    }
  }
  ensuredTrackingCols = true;
}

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
  const [biz, existingRows] = await Promise.all([
    queryOne<{ invoice_prefix: string | null }>(
      `SELECT invoice_prefix FROM business_profiles WHERE user_id = ?`,
      [userId]
    ),
    queryAll<{ invoice_number: string }>(
      `SELECT invoice_number FROM invoices WHERE user_id = ?`,
      [userId]
    ),
  ]);
  const prefix = documentType === 'proforma' ? 'PI' : (biz?.invoice_prefix || 'INV');
  const year = new Date().getFullYear();
  const used = new Set(existingRows.map((r) => r.invoice_number));
  let seqNum = existingRows.length + 1;
  // Find first unused sequential number for this prefix+year
  const prefixStart = `${prefix}-${year}-`;
  const maxForPrefix = existingRows
    .filter((r) => r.invoice_number?.startsWith(prefixStart))
    .reduce((max, r) => {
      const n = parseInt(r.invoice_number.slice(prefixStart.length), 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 0);
  seqNum = maxForPrefix + 1;
  while (used.has(`${prefixStart}${String(seqNum).padStart(3, '0')}`)) {
    seqNum += 1;
  }
  return `${prefixStart}${String(seqNum).padStart(3, '0')}`;
}

router.get('/', requireAuth, async (req: Request, res: Response) => {
  await ensureInvoiceTrackingColumns();
  const typeFilter = String(req.query.type || '').toLowerCase();
  const quotationId = String(req.query.quotationId || '').trim();
  const conditions = [`i.user_id = ?`];
  const args: any[] = [req.user!.id];

  if (typeFilter === 'proforma' || typeFilter === 'invoice') {
    conditions.push(`COALESCE(i.document_type, 'invoice') = ?`);
    args.push(typeFilter);
  }
  if (quotationId) {
    conditions.push(`i.quotation_id = ?`);
    args.push(quotationId);
  }

  const invoices = await queryAll(
    `SELECT i.*, q.quotation_number
     FROM invoices i
     LEFT JOIN quotations q ON q.id = i.quotation_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY i.created_at DESC`,
    args
  );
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
  const activityId = uuidv4();
  const activityDesc = `Created invoice ${invoiceNumber} for ${d.customer_name} (${d.currency} ${calc.grandTotal})`;
  await batchWrite([
    {
      sql: `INSERT INTO invoices (
        id, user_id, invoice_number, customer_id, contact_id, customer_name, business_name,
        phone, email, billing_address, customer_gstin, invoice_date, due_date, currency, gst_mode,
        subtotal, discount_total, taxable_amount, cgst_amount, sgst_amount, igst_amount,
        additional_charges, grand_total, paid_amount, balance_due, payment_terms, notes, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      args: [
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
      ],
    },
    ...calc.items.map((it, i) => ({
      sql: `INSERT INTO invoice_items (id, invoice_id, product_id, item_name, description, quantity, unit_price, discount_amount, tax_rate, tax_amount, line_total, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [uuidv4(), id, it.product_id || null, it.item_name, it.description || null, it.quantity, it.unit_price, it.discount_amount, it.tax_rate, it.tax_amount, it.line_total, i],
    })),
    {
      sql: `INSERT INTO activity_logs (id, user_id, entity_type, entity_id, action, description, metadata) VALUES (?, ?, 'invoice', ?, 'created', ?, NULL)`,
      args: [activityId, userId, id, activityDesc],
    },
  ]);

  const created = await queryOne(`SELECT * FROM invoices WHERE id = ?`, [id]);
  emitToUser(userId, 'invoices:changed', { action: 'created', invoice: created });
  emitToUser(userId, 'activity:new', {
    id: activityId,
    entity_type: 'invoice',
    entity_id: id,
    action: 'created',
    description: activityDesc,
    created_at: new Date().toISOString(),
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

  const [qItems, invoiceNumber] = await Promise.all([
    queryAll<Record<string, any>>(
      `SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY sort_order ASC`,
      [q.id]
    ),
    nextInvoiceNumber(userId, documentType),
  ]);

  const invoiceId = uuidv4();
  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
  const convActId = uuidv4();
  const convAction = documentType === 'proforma' ? 'converted_from_quotation_to_proforma' : 'converted_from_quotation';
  const convDesc = `Converted quotation ${q.quotation_number} to ${documentType === 'proforma' ? 'ProForma Invoice' : 'Invoice'} ${invoiceNumber}`;

  await batchWrite([
    {
      sql: `INSERT INTO invoices (
        id, user_id, invoice_number, quotation_id, customer_id, contact_id,
        customer_name, business_name, phone, email, billing_address, customer_gstin,
        invoice_date, due_date, currency, gst_mode, subtotal, discount_total,
        taxable_amount, cgst_amount, sgst_amount, igst_amount, additional_charges,
        grand_total, paid_amount, balance_due, payment_terms, notes, from_details, document_type, hsn_code, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, 'issued')`,
      args: [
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
        q.from_details || null,
        documentType,
        hsnCode,
      ],
    },
    ...qItems.map((it) => ({
      sql: `INSERT INTO invoice_items (id, invoice_id, product_id, item_name, description, quantity, unit_price, discount_amount, tax_rate, tax_amount, line_total, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [uuidv4(), invoiceId, it.product_id, it.item_name, it.description, it.quantity, it.unit_price, it.discount_amount, it.tax_rate, it.tax_amount, it.line_total, it.sort_order],
    })),
    {
      sql: `INSERT INTO activity_logs (id, user_id, entity_type, entity_id, action, description, metadata) VALUES (?, ?, 'invoice', ?, ?, ?, NULL)`,
      args: [convActId, userId, invoiceId, convAction, convDesc],
    },
  ]);

  const created = await queryOne(`SELECT * FROM invoices WHERE id = ?`, [invoiceId]);
  emitToUser(userId, 'invoices:changed', { action: 'converted', invoice: created });
  emitToUser(userId, 'activity:new', {
    id: convActId,
    entity_type: 'invoice',
    entity_id: invoiceId,
    action: convAction,
    description: convDesc,
    created_at: new Date().toISOString(),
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
  const [items, payments, business, linkedQuote] = await Promise.all([
    queryAll(`SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC`, [String(req.params.id)]),
    queryAll(`SELECT * FROM payments WHERE invoice_id = ? ORDER BY payment_date DESC, created_at DESC`, [String(req.params.id)]),
    queryOne(`SELECT * FROM business_profiles WHERE user_id = ?`, [userId]),
    (invoice as any).quotation_id
      ? queryOne<Record<string, any>>(`SELECT from_details, terms_and_conditions, prepared_by FROM quotations WHERE id = ?`, [String((invoice as any).quotation_id)])
      : Promise.resolve(null),
  ]);
  res.json({ invoice, items, payments, business, quotation: linkedQuote });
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
  const [items, biz, linkedQuote] = await Promise.all([
    queryAll<Record<string, any>>(`SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC`, [inv.id]),
    queryOne<Record<string, any>>(`SELECT * FROM business_profiles WHERE user_id = ?`, [userId]),
    inv.quotation_id
      ? queryOne<Record<string, any>>(`SELECT from_details, terms_and_conditions, prepared_by FROM quotations WHERE id = ?`, [String(inv.quotation_id)])
      : Promise.resolve(null),
  ]);

  const isProforma = (inv.document_type || 'invoice') === 'proforma';
  streamCommercialPdf(res, {
    documentTitle: isProforma ? 'PRO FORMA INVOICE' : 'INVOICE',
    filename: inv.invoice_number || (isProforma ? 'proforma-invoice' : 'invoice'),
    numberLabel: isProforma ? 'ProForma No.' : 'Invoice No.',
    documentNumber: inv.invoice_number ? String(inv.invoice_number) : '—',
    issuedDateLabel: 'Issued Date',
    issuedDate: inv.invoice_date ? String(inv.invoice_date) : '—',
    validDateLabel: 'Due Date',
    validDate: inv.due_date ? String(inv.due_date) : '—',
    hsnCode: inv.hsn_code,
    fromDetails: inv.from_details || linkedQuote?.from_details,
    preparedBy: linkedQuote?.prepared_by || req.user!.full_name,
    business: biz,
    customerName: inv.customer_name,
    businessName: inv.business_name,
    billingAddress: inv.billing_address,
    phone: inv.phone,
    email: inv.email,
    customerGstin: inv.customer_gstin,
    currency: inv.currency,
    gstMode: inv.gst_mode,
    subtotal: Number(inv.subtotal || 0),
    cgstAmount: Number(inv.cgst_amount || 0),
    sgstAmount: Number(inv.sgst_amount || 0),
    igstAmount: Number(inv.igst_amount || 0),
    discountTotal: Number(inv.discount_total || 0),
    additionalCharges: Number(inv.additional_charges || 0),
    grandTotal: Number(inv.grand_total || 0),
    termsAndConditions: linkedQuote?.terms_and_conditions || inv.payment_terms,
    items,
  });
});

router.post('/:id/send', requireAuth, async (req: Request, res: Response) => {
  await ensureInvoiceTrackingColumns();
  const userId = req.user!.id;
  const recipientUserId = String(req.body?.recipient_user_id || '').trim() || null;
  const inv = await queryOne<Record<string, any>>(
    `SELECT * FROM invoices WHERE id = ? AND user_id = ?`,
    [String(req.params.id), userId]
  );
  if (!inv) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }
  await execute(
    `UPDATE invoices
     SET sent_at = COALESCE(sent_at, datetime('now')),
         response_status = CASE WHEN COALESCE(response_status, 'not_sent') = 'not_sent' THEN 'sent' ELSE response_status END,
         updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`,
    [inv.id, userId]
  );

  if (recipientUserId) {
    const docLabel = (inv.document_type || 'invoice') === 'proforma' ? 'ProForma Invoice' : 'Invoice';
    await createNotification({
      userId: recipientUserId,
      type: 'invoice',
      title: `${docLabel} Received`,
      message: `${req.user!.full_name} sent you ${docLabel} ${inv.invoice_number} (${inv.currency} ${Number(inv.grand_total || 0).toLocaleString()})`,
      link: '/invoices',
    });
    emitToUser(recipientUserId, 'notifications:changed', { title: `${docLabel} Received` });

    const conn = await queryOne<{ id: string }>(
      `SELECT id FROM connections WHERE user_id = ? AND connected_user_id = ? LIMIT 1`,
      [userId, recipientUserId]
    );
    if (conn) {
      try {
        const msgText = `Sent ${docLabel} ${inv.invoice_number} — Total: ${inv.currency} ${Number(inv.grand_total || 0).toLocaleString()}, Balance Due: ${inv.currency} ${Number(inv.balance_due || 0).toLocaleString()}`;
        await execute(
          `INSERT INTO connection_messages (id, connection_id, sender_id, recipient_id, message) VALUES (?, ?, ?, ?, ?)`,
          [uuidv4(), conn.id, userId, recipientUserId, msgText]
        );
        emitToUser(recipientUserId, 'messages:new', { from: userId });
      } catch {
        // Non-blocking if message table schema differs
      }
    }
  }

  const updated = await queryOne(`SELECT * FROM invoices WHERE id = ?`, [inv.id]);
  emitToUser(userId, 'invoices:changed', { action: 'sent', invoice: updated });
  res.json({ invoice: updated, message: 'Sent via app' });
});

router.patch('/:id/tracking', requireAuth, async (req: Request, res: Response) => {
  await ensureInvoiceTrackingColumns();
  const schema = z.object({
    response_status: z.enum(['not_sent', 'sent', 'agreed', 'disagreed']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid tracking status' });
    return;
  }
  const userId = req.user!.id;
  const inv = await queryOne<{ id: string }>(`SELECT id FROM invoices WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  if (!inv) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }
  const nextStatus = parsed.data.response_status;
  await execute(
    `UPDATE invoices
     SET response_status = ?,
         sent_at = CASE WHEN ? IN ('sent', 'agreed', 'disagreed') THEN COALESCE(sent_at, datetime('now')) ELSE sent_at END,
         updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`,
    [nextStatus, nextStatus, inv.id, userId]
  );
  const updated = await queryOne(`SELECT * FROM invoices WHERE id = ?`, [inv.id]);
  emitToUser(userId, 'invoices:changed', { action: 'tracking', invoice: updated });
  res.json({ invoice: updated });
});

// Edit Invoice or ProForma Invoice in place (recalculates GST totals & balance due)
router.put('/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    await ensureInvoiceTrackingColumns();
    const userId = req.user!.id;
    const id = String(req.params.id);
    const existing = await queryOne<Record<string, any>>(
      `SELECT * FROM invoices WHERE id = ? AND user_id = ?`,
      [id, userId]
    );
    if (!existing) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }

    const editSchema = z.object({
      invoice_number: z.string().optional().nullable(),
      customer_name: z.string().min(1).optional(),
      business_name: z.string().optional().nullable(),
      phone: z.string().optional().nullable(),
      email: z.string().optional().nullable(),
      billing_address: z.string().optional().nullable(),
      customer_gstin: z.string().optional().nullable(),
      hsn_code: z.string().max(40).optional().nullable(),
      invoice_date: z.string().optional().nullable(),
      due_date: z.string().optional().nullable(),
      from_details: z.string().optional().nullable(),
      currency: z.string().optional().nullable(),
      gst_mode: z.enum(['cgst_sgst', 'igst', 'none']).optional(),
      overall_discount: z.coerce.number().nonnegative().optional().default(0),
      additional_charges: z.coerce.number().nonnegative().optional().default(0),
      payment_terms: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
      items: z.array(
        z.object({
          product_id: z.string().optional().nullable(),
          item_name: z.string().nullish().transform((v) => v ?? ''),
          description: z.string().optional().nullable(),
          quantity: z.coerce.number().nonnegative().optional().default(0),
          unit_price: z.coerce.number().nonnegative().optional().default(0),
          discount_amount: z.coerce.number().nonnegative().optional().default(0),
          tax_rate: z.coerce.number().min(0).max(100).optional().default(0),
        })
      ).optional().default([]),
    });

    const parsed = editSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid invoice data' });
      return;
    }
    const d = parsed.data;
    const gstMode = (d.gst_mode || existing.gst_mode || 'cgst_sgst') as 'cgst_sgst' | 'igst' | 'none';
    const cleanItems = (d.items || []).filter(
      (it) => it.item_name.trim() || (it.description && it.description.trim()) || Number(it.quantity) > 0 || Number(it.unit_price) > 0
    );
    const calc = calculateGstTotals(cleanItems, {
      gstMode,
      overallDiscount: d.overall_discount,
      additionalCharges: d.additional_charges,
    });
    const paid = Number(existing.paid_amount || 0);
    const balanceDue = Math.max(0, Math.round((calc.grandTotal - paid) * 100) / 100);

    await batchWrite([
      {
        sql: `UPDATE invoices SET
          invoice_number = ?,
          customer_name = ?,
          business_name = ?,
          phone = ?,
          email = ?,
          billing_address = ?,
          customer_gstin = ?,
          hsn_code = ?,
          invoice_date = ?,
          due_date = ?,
          from_details = ?,
          currency = ?,
          gst_mode = ?,
          subtotal = ?,
          discount_total = ?,
          taxable_amount = ?,
          cgst_amount = ?,
          sgst_amount = ?,
          igst_amount = ?,
          additional_charges = ?,
          grand_total = ?,
          balance_due = ?,
          payment_terms = ?,
          notes = ?,
          updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
        args: [
          d.invoice_number?.trim() || existing.invoice_number,
          d.customer_name || existing.customer_name,
          d.business_name ?? existing.business_name,
          d.phone ?? existing.phone,
          d.email ?? existing.email,
          d.billing_address ?? existing.billing_address,
          d.customer_gstin ?? existing.customer_gstin,
          d.hsn_code !== undefined ? (d.hsn_code?.trim() || null) : existing.hsn_code,
          d.invoice_date || existing.invoice_date,
          d.due_date || existing.due_date,
          d.from_details ?? existing.from_details,
          d.currency || existing.currency,
          gstMode,
          calc.subtotal,
          calc.itemDiscountTotal + calc.overallDiscount,
          calc.taxableAmount,
          calc.cgstAmount,
          calc.sgstAmount,
          calc.igstAmount,
          calc.additionalCharges,
          calc.grandTotal,
          balanceDue,
          d.payment_terms ?? existing.payment_terms,
          d.notes ?? existing.notes,
          id,
          userId,
        ],
      },
      { sql: `DELETE FROM invoice_items WHERE invoice_id = ?`, args: [id] },
      ...calc.items.map((it, i) => ({
        sql: `INSERT INTO invoice_items (id, invoice_id, product_id, item_name, description, quantity, unit_price, discount_amount, tax_rate, tax_amount, line_total, sort_order)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [uuidv4(), id, it.product_id || null, it.item_name, it.description || null, it.quantity, it.unit_price, it.discount_amount, it.tax_rate, it.tax_amount, it.line_total, i],
      })),
    ]);

    const updated = await queryOne(`SELECT * FROM invoices WHERE id = ?`, [id]);
    emitToUser(userId, 'invoices:changed', { action: 'updated', invoice: updated });
    res.json({ invoice: updated, items: calc.items });
  } catch (err: any) {
    console.error('Update invoice error:', err);
    res.status(500).json({ error: err?.message || 'Failed to update invoice' });
  }
});

router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  await execute(`DELETE FROM invoices WHERE id = ? AND user_id = ?`, [String(req.params.id), req.user!.id]);
  emitToUser(req.user!.id, 'invoices:changed', { action: 'deleted', id: String(req.params.id) });
  res.json({ message: 'Invoice deleted' });
});

export default router;
