import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import PDFDocument from 'pdfkit';
import { execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { calculateGstTotals } from '../utils/gst.js';
import { generateSecureToken } from '../utils/crypto.js';
import { emitToUser } from '../services/realtime.js';
import { createNotification, logActivity } from '../services/activity.js';
import { sendGenericEmail } from '../services/email.js';
import { env } from '../config/env.js';

const router = Router();
let ensuredFromDetailsColumn = false;

async function ensureFromDetailsColumn() {
  if (ensuredFromDetailsColumn) return;
  try {
    await execute(`ALTER TABLE quotations ADD COLUMN from_details TEXT`);
  } catch {
    // Column already exists
  }
  ensuredFromDetailsColumn = true;
}

const itemSchema = z.object({
  product_id: z.string().optional().nullable(),
  item_name: z.string().nullish().transform((v) => v ?? ''),
  description: z.string().optional().nullable(),
  quantity: z.coerce.number().nonnegative().optional().default(0),
  unit_price: z.coerce.number().nonnegative().optional().default(0),
  discount_amount: z.coerce.number().nonnegative().optional().default(0),
  tax_rate: z.coerce.number().min(0).max(100).optional().default(0),
});

const quotationSchema = z.object({
  quotation_number: z.string().optional().nullable(),
  contact_id: z.string().optional().nullable(),
  lead_id: z.string().optional().nullable(),
  customer_id: z.string().optional().nullable(),
  customer_name: z.string().nullish().transform((v) => v ?? ''),
  business_name: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  billing_address: z.string().optional().nullable(),
  customer_gstin: z.string().optional().nullable(),
  customer_state: z.string().optional().nullable(),
  supplier_state: z.string().optional().nullable(),
  quotation_date: z.string().nullish().transform((v) => v ?? ''),
  valid_until: z.string().nullish().transform((v) => v ?? ''),
  prepared_by: z.string().optional().nullable(),
  from_details: z.string().optional().nullable(),
  currency: z.string().nullish().transform((v) => v || 'INR'),
  gst_mode: z.enum(['cgst_sgst', 'igst', 'none']).optional().default('cgst_sgst'),
  overall_discount: z.coerce.number().nonnegative().optional().default(0),
  additional_charges: z.coerce.number().nonnegative().optional().default(0),
  payment_terms: z.string().optional().nullable(),
  terms_and_conditions: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  status: z.enum(['draft', 'sent']).optional().default('draft'),
  items: z.array(itemSchema).optional().default([]),
});

function amountToRupeesWords(amount: number): string {
  const whole = Math.round(Math.max(0, Number(amount || 0)));
  if (whole === 0) return 'Rupees Zero Only';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`.trim();
  };
  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return `${h ? ones[h] + ' Hundred' : ''}${h && rem ? ' ' : ''}${rem ? twoDigits(rem) : ''}`.trim();
  };
  const parts: string[] = [];
  const crore = Math.floor(whole / 10000000);
  const lakh = Math.floor((whole % 10000000) / 100000);
  const thousand = Math.floor((whole % 100000) / 1000);
  const rest = whole % 1000;
  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return `Rupees ${parts.join(' ')} Only`;
}

async function nextQuotationBaseNumber(userId: string): Promise<string> {
  const biz = await queryOne<{ quotation_prefix: string | null }>(
    `SELECT quotation_prefix FROM business_profiles WHERE user_id = ?`,
    [userId]
  );
  const prefix = biz?.quotation_prefix || 'QT';
  const year = new Date().getFullYear();
  const existing = await queryAll<{ quotation_number: string }>(
    `SELECT quotation_number FROM quotations WHERE user_id = ?`,
    [userId]
  );
  const usedSet = new Set(existing.map((r) => r.quotation_number));
  let seqNum = existing.length + 1;
  while (usedSet.has(`${prefix}-${year}-${String(seqNum).padStart(3, '0')}`)) {
    seqNum += 1;
  }
  return `${prefix}-${year}-${String(seqNum).padStart(3, '0')}`;
}

router.get('/stats', requireAuth, async (req: Request, res: Response) => {
  const rows = await queryAll<{ status: string; grand_total: number }>(
    `SELECT status, grand_total FROM quotations WHERE user_id = ?`,
    [req.user!.id]
  );
  const total = rows.length;
  const byStatus = (s: string) => rows.filter((r) => r.status === s).length;
  const totalQuotedValue = rows.reduce((s, r) => s + Number(r.grand_total || 0), 0);
  const acceptedRows = rows.filter((r) => r.status === 'accepted');
  const totalAcceptedValue = acceptedRows.reduce((s, r) => s + Number(r.grand_total || 0), 0);
  const conversionRate = total > 0 ? Math.round((acceptedRows.length / total) * 100) : 0;

  res.json({
    total,
    draft: byStatus('draft'),
    sent: byStatus('sent'),
    viewed: byStatus('viewed'),
    accepted: acceptedRows.length,
    rejected: byStatus('rejected'),
    expired: byStatus('expired'),
    revised: byStatus('revised'),
    totalQuotedValue,
    totalAcceptedValue,
    conversionRate,
  });
});

router.get('/', requireAuth, async (req: Request, res: Response) => {
  const quotations = await queryAll(
    `SELECT q.*,
            (SELECT i.id FROM invoices i WHERE i.quotation_id = q.id AND i.user_id = q.user_id LIMIT 1) AS invoice_id,
            (SELECT i.invoice_number FROM invoices i WHERE i.quotation_id = q.id AND i.user_id = q.user_id LIMIT 1) AS invoice_number
     FROM quotations q
     WHERE q.user_id = ?
     ORDER BY q.created_at DESC`,
    [req.user!.id]
  );
  res.json({ quotations });
});

router.post('/', requireAuth, async (req: Request, res: Response) => {
  try {
    const parsed = quotationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid quotation data' });
      return;
    }
    const d = parsed.data;
    const userId = req.user!.id;
    await ensureFromDetailsColumn();

    const cleanItems = (d.items || []).filter(
      (it) => it.item_name.trim() || (it.description && it.description.trim()) || Number(it.quantity) > 0 || Number(it.unit_price) > 0
    );

    const calc = calculateGstTotals(cleanItems, {
      gstMode: d.gst_mode,
      overallDiscount: d.overall_discount,
      additionalCharges: d.additional_charges,
    });

    const baseNumber = d.quotation_number?.trim() || (await nextQuotationBaseNumber(userId));
    const id = uuidv4();
    const shareToken = `qt_${generateSecureToken(16)}`;
    const sentAt = d.status === 'sent' ? new Date().toISOString() : null;

    await execute(
      `INSERT INTO quotations (
        id, user_id, quotation_number, base_number, version, contact_id, lead_id, customer_id,
        customer_name, business_name, phone, email, billing_address, customer_gstin,
        customer_state, supplier_state, quotation_date, valid_until, prepared_by, from_details, currency,
        gst_mode, subtotal, item_discount_total, overall_discount, taxable_amount,
        cgst_amount, sgst_amount, igst_amount, additional_charges, grand_total,
        payment_terms, terms_and_conditions, notes, status, share_token, sent_at
      ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        baseNumber,
        baseNumber,
        d.contact_id || null,
        d.lead_id || null,
        d.customer_id || null,
        d.customer_name || '',
        d.business_name || null,
        d.phone || null,
        d.email || null,
        d.billing_address || null,
        d.customer_gstin || null,
        d.customer_state || null,
        d.supplier_state || null,
        d.quotation_date || '',
        d.valid_until || '',
        d.prepared_by || null,
        d.from_details || null,
        d.currency,
        d.gst_mode,
        calc.subtotal,
        calc.itemDiscountTotal,
        calc.overallDiscount,
        calc.taxableAmount,
        calc.cgstAmount,
        calc.sgstAmount,
        calc.igstAmount,
        calc.additionalCharges,
        calc.grandTotal,
        d.payment_terms || '',
        d.terms_and_conditions || null,
        d.notes || null,
        d.status,
        shareToken,
        sentAt,
      ]
    );

    for (let i = 0; i < calc.items.length; i++) {
      const it = calc.items[i];
      await execute(
        `INSERT INTO quotation_items (id, quotation_id, product_id, item_name, description, quantity, unit_price, discount_amount, tax_rate, tax_amount, line_total, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [uuidv4(), id, it.product_id || null, it.item_name, it.description || null, it.quantity, it.unit_price, it.discount_amount, it.tax_rate, it.tax_amount, it.line_total, i]
      );
    }

    const created = await queryOne(`SELECT * FROM quotations WHERE id = ?`, [id]);
    await execute(
      `INSERT INTO quotation_revisions (id, quotation_id, base_number, version, snapshot_json, created_by) VALUES (?, ?, ?, 1, ?, ?)`,
      [uuidv4(), id, baseNumber, JSON.stringify({ quotation: created, items: calc.items }), userId]
    );

    emitToUser(userId, 'quotations:changed', { action: 'created', quotation: created });
    await logActivity({
      userId,
      entityType: 'quotation',
      entityId: id,
      action: 'created',
      description: `Created quotation ${baseNumber} for ${d.customer_name} (${d.currency} ${calc.grandTotal})`,
    });

    res.status(201).json({ quotation: created, items: calc.items });
  } catch (err: any) {
    console.error('Create quotation error:', err);
    res.status(500).json({ error: err?.message ? `Failed to create quotation: ${err.message}` : 'Failed to create quotation' });
  }
});

// Public Quotation Link (no auth)
router.get('/public/:shareToken', async (req: Request, res: Response) => {
  const quotation = await queryOne<{ id: string; user_id: string; status: string; quotation_number: string }>(
    `SELECT * FROM quotations WHERE share_token = ?`,
    [String(req.params.shareToken)]
  );
  if (!quotation) {
    res.status(404).json({ error: 'Quotation not found or link expired' });
    return;
  }

  if (quotation.status === 'sent') {
    await execute(
      `UPDATE quotations SET status = 'viewed', viewed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`,
      [quotation.id]
    );
    emitToUser(quotation.user_id, 'quotations:changed', { action: 'viewed', id: quotation.id });
    await createNotification({
      userId: quotation.user_id,
      type: 'quotation',
      title: 'Quotation Viewed',
      message: `Quotation ${quotation.quotation_number} was opened by the customer`,
      link: `/quotations/${quotation.id}`,
    });
  }

  const [updatedQuotation, items, business, acceptances] = await Promise.all([
    queryOne(`SELECT * FROM quotations WHERE id = ?`, [quotation.id]),
    queryAll(`SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY sort_order ASC`, [quotation.id]),
    queryOne(`SELECT business_name, logo_url, address, city, state, gstin, website, authorized_signature_name FROM business_profiles WHERE user_id = ?`, [quotation.user_id]),
    queryAll(`SELECT * FROM quotation_acceptances WHERE quotation_id = ? ORDER BY responded_at DESC`, [quotation.id]),
  ]);

  res.json({ quotation: updatedQuotation, items, business, acceptances });
});

router.post('/public/:shareToken/respond', async (req: Request, res: Response) => {
  const schema = z.object({
    decision: z.enum(['accepted', 'rejected']),
    customer_name: z.string().min(1, 'Name is required'),
    customer_comments: z.string().optional().nullable(),
    signature_text: z.string().optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid response' });
    return;
  }

  const quotation = await queryOne<{ id: string; user_id: string; version: number; quotation_number: string; status: string }>(
    `SELECT id, user_id, version, quotation_number, status FROM quotations WHERE share_token = ?`,
    [String(req.params.shareToken)]
  );
  if (!quotation) {
    res.status(404).json({ error: 'Quotation not found' });
    return;
  }

  const existingAcceptance = await queryOne<{ id: string; decision: string }>(
    `SELECT id, decision FROM quotation_acceptances WHERE quotation_id = ? AND version = ?`,
    [quotation.id, quotation.version]
  );
  if (quotation.status === 'accepted' || quotation.status === 'rejected' || existingAcceptance) {
    const prevStatus = existingAcceptance?.decision || quotation.status;
    res.status(409).json({
      error: `This quotation has already been ${prevStatus} and can only be responded to once.`,
    });
    return;
  }

  const d = parsed.data;
  await execute(
    `INSERT INTO quotation_acceptances (id, quotation_id, version, decision, customer_name, customer_comments, signature_text, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [uuidv4(), quotation.id, quotation.version, d.decision, d.customer_name, d.customer_comments || null, d.signature_text || d.customer_name, req.ip || null]
  );

  await execute(
    `UPDATE quotations SET status = ?, updated_at = datetime('now') WHERE id = ?`,
    [d.decision, quotation.id]
  );

  await createNotification({
    userId: quotation.user_id,
    type: 'quotation',
    title: `Quotation ${d.decision === 'accepted' ? 'Accepted' : 'Rejected'}`,
    message: `${d.customer_name} ${d.decision} quotation ${quotation.quotation_number}`,
    link: `/quotations/${quotation.id}`,
  });

  emitToUser(quotation.user_id, 'quotations:changed', { action: d.decision, id: quotation.id });
  res.json({ message: `Quotation ${d.decision} successfully`, status: d.decision });
});

router.get('/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const quotation = await queryOne(`SELECT * FROM quotations WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  if (!quotation) {
    res.status(404).json({ error: 'Quotation not found' });
    return;
  }
  const [items, revisions, acceptances, business] = await Promise.all([
    queryAll(`SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY sort_order ASC`, [String(req.params.id)]),
    queryAll(`SELECT id, quotation_id, base_number, version, created_at FROM quotation_revisions WHERE base_number = ? ORDER BY version DESC`, [(quotation as any).base_number]),
    queryAll(`SELECT * FROM quotation_acceptances WHERE quotation_id = ? ORDER BY responded_at DESC`, [String(req.params.id)]),
    queryOne(`SELECT * FROM business_profiles WHERE user_id = ?`, [userId]),
  ]);

  res.json({ quotation, items, revisions, acceptances, business });
});

// Revise Quotation (creates new version e.g. QT-2026-001-V2, never overwriting sent version)
router.post('/:id/revise', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const original = await queryOne<Record<string, any>>(`SELECT * FROM quotations WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  if (!original) {
    res.status(404).json({ error: 'Quotation not found' });
    return;
  }

  const parsed = quotationSchema.partial().safeParse(req.body);
  const body = parsed.success ? parsed.data : {};

  const maxVerRow = await queryOne<{ max_ver: number }>(
    `SELECT MAX(version) as max_ver FROM quotations WHERE user_id = ? AND base_number = ?`,
    [userId, original.base_number]
  );
  const nextVersion = Number(maxVerRow?.max_ver || original.version) + 1;
  const nextNumber = `${original.base_number}-V${nextVersion}`;
  const newId = uuidv4();
  const shareToken = `qt_${generateSecureToken(16)}`;

  const existingItems = await queryAll<any>(`SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY sort_order ASC`, [original.id]);
  const rawItems = body.items || existingItems.map((i) => ({
    product_id: i.product_id,
    item_name: i.item_name,
    description: i.description,
    quantity: Number(i.quantity),
    unit_price: Number(i.unit_price),
    discount_amount: Number(i.discount_amount || 0),
    tax_rate: Number(i.tax_rate ?? 18),
  }));

  const gstMode = (body.gst_mode || original.gst_mode) as 'cgst_sgst' | 'igst' | 'none';
  const calc = calculateGstTotals(rawItems, {
    gstMode,
    overallDiscount: body.overall_discount ?? Number(original.overall_discount || 0),
    additionalCharges: body.additional_charges ?? Number(original.additional_charges || 0),
  });

  // Mark previous version as 'revised' if it was sent/viewed
  if (['sent', 'viewed'].includes(original.status)) {
    await execute(`UPDATE quotations SET status = 'revised', updated_at = datetime('now') WHERE id = ?`, [original.id]);
  }

  await execute(
    `INSERT INTO quotations (
      id, user_id, quotation_number, base_number, version, parent_quotation_id,
      contact_id, lead_id, customer_id, customer_name, business_name, phone, email,
      billing_address, customer_gstin, quotation_date, valid_until, prepared_by, currency,
      gst_mode, subtotal, item_discount_total, overall_discount, taxable_amount,
      cgst_amount, sgst_amount, igst_amount, additional_charges, grand_total,
      payment_terms, terms_and_conditions, notes, status, share_token
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
    [
      newId,
      userId,
      nextNumber,
      original.base_number,
      nextVersion,
      original.id,
      original.contact_id,
      original.lead_id,
      original.customer_id,
      body.customer_name || original.customer_name,
      body.business_name ?? original.business_name,
      body.phone ?? original.phone,
      body.email ?? original.email,
      body.billing_address ?? original.billing_address,
      body.customer_gstin ?? original.customer_gstin,
      body.quotation_date || original.quotation_date,
      body.valid_until || original.valid_until,
      original.prepared_by,
      original.currency,
      gstMode,
      calc.subtotal,
      calc.itemDiscountTotal,
      calc.overallDiscount,
      calc.taxableAmount,
      calc.cgstAmount,
      calc.sgstAmount,
      calc.igstAmount,
      calc.additionalCharges,
      calc.grandTotal,
      body.payment_terms ?? original.payment_terms,
      body.terms_and_conditions ?? original.terms_and_conditions,
      body.notes ?? original.notes,
      shareToken,
    ]
  );

  for (let i = 0; i < calc.items.length; i++) {
    const it = calc.items[i];
    await execute(
      `INSERT INTO quotation_items (id, quotation_id, product_id, item_name, description, quantity, unit_price, discount_amount, tax_rate, tax_amount, line_total, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuidv4(), newId, it.product_id || null, it.item_name, it.description || null, it.quantity, it.unit_price, it.discount_amount, it.tax_rate, it.tax_amount, it.line_total, i]
    );
  }

  const created = await queryOne(`SELECT * FROM quotations WHERE id = ?`, [newId]);
  await execute(
    `INSERT INTO quotation_revisions (id, quotation_id, base_number, version, snapshot_json, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
    [uuidv4(), newId, original.base_number, nextVersion, JSON.stringify({ quotation: created, items: calc.items }), userId]
  );

  emitToUser(userId, 'quotations:changed', { action: 'revised', quotation: created });
  res.status(201).json({ quotation: created, items: calc.items });
});

async function notifyQuotationReceiver(params: {
  senderId: string;
  senderName: string;
  quotationNumber: string;
  shareToken: string;
  email?: string | null;
  phone?: string | null;
  customerName?: string | null;
}) {
  const { senderId, senderName, quotationNumber, shareToken, email, phone, customerName } = params;
  const receiver = await queryOne<{ id: string }>(
    `SELECT id FROM users
     WHERE id != ? AND (
       (? IS NOT NULL AND LOWER(email) = LOWER(?))
       OR (? IS NOT NULL AND mobile = ?)
       OR (? IS NOT NULL AND LOWER(full_name) = LOWER(?))
     )
     LIMIT 1`,
    [
      senderId,
      email || null, email || null,
      phone || null, phone || null,
      customerName || null, customerName || null,
    ]
  );

  if (receiver) {
    await createNotification({
      userId: receiver.id,
      type: 'quotation',
      title: 'Quotation Received',
      message: `${senderName} sent you quotation ${quotationNumber}`,
      link: `/q/${shareToken}`,
    });
    emitToUser(receiver.id, 'notifications:changed', { title: 'Quotation Received' });
  }
}

router.post('/:id/send', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const q = await queryOne<{ id: string; quotation_number: string; email: string | null; phone: string | null; customer_name: string; share_token: string }>(
    `SELECT id, quotation_number, email, phone, customer_name, share_token FROM quotations WHERE id = ? AND user_id = ?`,
    [String(req.params.id), userId]
  );
  if (!q) {
    res.status(404).json({ error: 'Quotation not found' });
    return;
  }

  await execute(
    `UPDATE quotations SET status = 'sent', sent_at = COALESCE(sent_at, datetime('now')), updated_at = datetime('now') WHERE id = ?`,
    [q.id]
  );

  await notifyQuotationReceiver({
    senderId: userId,
    senderName: req.user!.full_name,
    quotationNumber: q.quotation_number,
    shareToken: q.share_token,
    email: q.email,
    phone: q.phone,
    customerName: q.customer_name,
  });

  const shareUrl = `${env.CLIENT_URL}/q/${q.share_token}`;
  if (req.body.sendEmail && q.email) {
    await sendGenericEmail(
      q.email,
      `Quotation ${q.quotation_number} from ${req.user!.full_name}`,
      `<p>Hi ${q.customer_name},</p><p>Please review your quotation <strong>${q.quotation_number}</strong> online:</p><p><a href="${shareUrl}">${shareUrl}</a></p>`
    );
  }

  emitToUser(userId, 'quotations:changed', { action: 'sent', id: q.id });
  res.json({ message: 'Quotation marked as sent', shareUrl });
});

router.get('/:id/pdf', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const q = await queryOne<Record<string, any>>(`SELECT * FROM quotations WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  if (!q) {
    res.status(404).json({ error: 'Quotation not found' });
    return;
  }
  const items = await queryAll<Record<string, any>>(`SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY sort_order ASC`, [q.id]);
  const biz = await queryOne<Record<string, any>>(`SELECT * FROM business_profiles WHERE user_id = ?`, [userId]);

  const doc = new PDFDocument({
    margins: { top: 36, left: 36, right: 36, bottom: 16 },
    size: 'A4',
    autoFirstPage: true,
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${q.quotation_number || 'quotation'}.pdf"`);
  doc.pipe(res);

  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const left = 36;
  const contentWidth = pageWidth - 72;
  const bottomLimit = pageHeight - 72;
  const cur = q.currency || 'INR';
  const curSym = cur === 'INR' ? '₹' : `${cur} `;

  const fmtMoney = (val: unknown) =>
    `${curSym}${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const drawWatermarkAndFooter = () => {
    doc.save();
    doc.fillColor('#2563eb').opacity(0.11);
    doc.font('Helvetica-Bold').fontSize(38);
    doc.text('Generated by LinkWell', left, pageHeight * 0.52, {
      width: contentWidth,
      align: 'center',
      lineBreak: false,
    });
    doc.font('Helvetica-Bold').fontSize(20);
    doc.text('from Techkey Monk', left, pageHeight * 0.52 + 44, {
      width: contentWidth,
      align: 'center',
      lineBreak: false,
    });
    doc.restore();

    doc.save();
    doc.opacity(1);
    doc.moveTo(left, pageHeight - 54).lineTo(pageWidth - left, pageHeight - 54).strokeColor('#e2e8f0').lineWidth(0.75).stroke();
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1d4ed8').text(
      'Generated by LinkWell from Techkey Monk',
      left,
      pageHeight - 42,
      { width: contentWidth, align: 'center', lineBreak: false }
    );
    doc.restore();
  };

  drawWatermarkAndFooter();
  doc.on('pageAdded', drawWatermarkAndFooter);

  // Header: QUOTATION on left, 3-cell rounded box on right
  const headerY = 40;
  doc.font('Helvetica-Bold').fontSize(22).fillColor('#1d4ed8').text('QUOTATION', left, headerY + 6, {
    width: 220,
    characterSpacing: 1.5,
  });

  const metaBoxW = 264;
  const metaBoxX = pageWidth - left - metaBoxW;
  const metaBoxH = 44;
  doc.roundedRect(metaBoxX, headerY, metaBoxW, metaBoxH, 6).strokeColor('#e2e8f0').lineWidth(1).stroke();
  const cellW = metaBoxW / 3;
  doc.moveTo(metaBoxX + cellW, headerY + 6).lineTo(metaBoxX + cellW, headerY + metaBoxH - 6).strokeColor('#e2e8f0').lineWidth(0.75).stroke();
  doc.moveTo(metaBoxX + cellW * 2, headerY + 6).lineTo(metaBoxX + cellW * 2, headerY + metaBoxH - 6).strokeColor('#e2e8f0').lineWidth(0.75).stroke();

  const metaCols = [
    { label: 'Quotation No.', value: q.quotation_number ? String(q.quotation_number) : '—' },
    { label: 'Issued Date', value: q.quotation_date ? String(q.quotation_date) : '—' },
    { label: 'Valid Date', value: q.valid_until ? String(q.valid_until) : '—' },
  ];
  metaCols.forEach((mc, i) => {
    const cx = metaBoxX + i * cellW + 10;
    doc.font('Helvetica').fontSize(7.5).fillColor('#64748b').text(mc.label, cx, headerY + 8, { width: cellW - 16, lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text(mc.value, cx, headerY + 21, { width: cellW - 16, ellipsis: true, lineBreak: false });
  });

  // FROM and BILL TO columns
  let curY = headerY + 64;
  const colGap = 24;
  const colW = (contentWidth - colGap) / 2;
  const rightColX = left + colW + colGap;

  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1d4ed8').text('FROM', left, curY, { width: colW });
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1d4ed8').text('BILL TO', rightColX, curY, { width: colW });
  curY += 14;
  doc.moveTo(left, curY).lineTo(left + colW, curY).strokeColor('#1d4ed8').lineWidth(1.5).stroke();
  doc.moveTo(rightColX, curY).lineTo(rightColX + colW, curY).strokeColor('#1d4ed8').lineWidth(1.5).stroke();
  curY += 8;

  const fromLines: string[] = [];
  if (q.from_details && String(q.from_details).trim()) {
    fromLines.push(String(q.from_details).trim());
  } else {
    if (biz?.business_name || q.prepared_by) fromLines.push(String(biz?.business_name || q.prepared_by));
    if (biz?.address) fromLines.push(String(biz.address));
    const bizContact = [biz?.business_phone, biz?.business_email].filter(Boolean).join(' • ');
    if (bizContact) fromLines.push(bizContact);
    if (biz?.gstin) fromLines.push(`GSTIN: ${biz.gstin}`);
  }
  const billToLines: string[] = [];
  if (q.customer_name) billToLines.push(String(q.customer_name));
  if (q.business_name) billToLines.push(String(q.business_name));
  if (q.billing_address) billToLines.push(String(q.billing_address));
  const custContact = [q.phone, q.email].filter(Boolean).join(' • ');
  if (custContact) billToLines.push(custContact);
  if (q.customer_gstin) billToLines.push(`GSTIN: ${q.customer_gstin}`);

  const fromText = fromLines.join('\n');
  const billToText = billToLines.join('\n');

  doc.font('Helvetica').fontSize(9).fillColor('#334155');
  const fromH = fromText ? doc.heightOfString(fromText, { width: colW }) : 12;
  const billH = billToText ? doc.heightOfString(billToText, { width: colW }) : 12;

  if (fromText) doc.text(fromText, left, curY, { width: colW });
  if (billToText) doc.text(billToText, rightColX, curY, { width: colW });
  curY += Math.max(fromH, billH) + 18;

  // Line Items
  const ensureSpace = (needed: number) => {
    if (curY + needed > bottomLimit) {
      doc.addPage();
      curY = 42;
      return true;
    }
    return false;
  };

  ensureSpace(60);
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f172a').text('Line Items', left, curY);
  curY += 18;

  const cols = {
    no: { x: left + 4, w: 24 },
    svc: { x: left + 30, w: 155 },
    deliv: { x: left + 190, w: 195 },
    qty: { x: left + 390, w: 45 },
    amt: { x: left + 440, w: contentWidth - 444 },
  };

  const drawTableHeader = (y: number) => {
    doc.rect(left, y, contentWidth, 24).fill('#f8fafc');
    doc.moveTo(left, y + 24).lineTo(left + contentWidth, y + 24).strokeColor('#1d4ed8').lineWidth(1.5).stroke();
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1e3a8a');
    doc.text('#', cols.no.x, y + 7, { width: cols.no.w });
    doc.text('Services', cols.svc.x, y + 7, { width: cols.svc.w });
    doc.text('Deliverables', cols.deliv.x, y + 7, { width: cols.deliv.w });
    doc.text('Qty', cols.qty.x, y + 7, { width: cols.qty.w, align: 'right' });
    doc.text('Amount', cols.amt.x, y + 7, { width: cols.amt.w, align: 'right' });
  };

  drawTableHeader(curY);
  curY += 26;

  items.forEach((it, idx) => {
    const svcText = String(it.item_name || '—');
    const delivText = String(it.description || '—');
    doc.font('Helvetica-Bold').fontSize(8.5);
    const svcH = doc.heightOfString(svcText, { width: cols.svc.w - 4 });
    doc.font('Helvetica').fontSize(8.5);
    const delivH = doc.heightOfString(delivText, { width: cols.deliv.w - 4 });
    const rowH = Math.max(24, Math.max(svcH, delivH) + 12);

    if (ensureSpace(rowH)) {
      drawTableHeader(curY);
      curY += 26;
    }

    doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(String(idx + 1), cols.no.x, curY + 6, { width: cols.no.w });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text(svcText, cols.svc.x, curY + 6, { width: cols.svc.w - 4 });
    doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(delivText, cols.deliv.x, curY + 6, { width: cols.deliv.w - 4 });
    doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a').text(String(it.quantity ?? 0), cols.qty.x, curY + 6, { width: cols.qty.w, align: 'right' });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text(fmtMoney(it.line_total ?? 0), cols.amt.x, curY + 6, { width: cols.amt.w, align: 'right' });

    doc.moveTo(left, curY + rowH).lineTo(left + contentWidth, curY + rowH).strokeColor('#f1f5f9').lineWidth(0.75).stroke();
    curY += rowH;
  });

  curY += 16;

  // SUMMARY (Right-aligned)
  const sumW = 225;
  const sumX = pageWidth - left - sumW;
  const totalTax = Number(q.cgst_amount || 0) + Number(q.sgst_amount || 0) + Number(q.igst_amount || 0);
  const totalDisc = Number(q.item_discount_total || 0) + Number(q.overall_discount || 0);
  const avgTaxPct = Number(q.taxable_amount || 0) > 0 ? Math.round((totalTax / Number(q.taxable_amount)) * 100) : 0;
  const halfPct = avgTaxPct / 2;

  const summaryRows: Array<[string, string]> = [
    ['Subtotal', fmtMoney(q.subtotal)],
    ...(q.gst_mode === 'igst'
      ? [[`IGST (${avgTaxPct}%)`, fmtMoney(q.igst_amount)] as [string, string]]
      : [
          [`CGST (${halfPct}%)`, fmtMoney(q.cgst_amount)] as [string, string],
          [`SGST (${halfPct}%)`, fmtMoney(q.sgst_amount)] as [string, string],
        ]),
    [`Total GST (${avgTaxPct}%)`, fmtMoney(totalTax)],
    ['Discount', `- ${fmtMoney(totalDisc)}`],
  ];
  if (Number(q.additional_charges || 0) > 0) {
    summaryRows.push(['Additional Charges', fmtMoney(q.additional_charges)]);
  }

  const summaryHeight = 18 + summaryRows.length * 22 + 38 + 20;
  ensureSpace(summaryHeight);

  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1d4ed8').text('SUMMARY', sumX, curY, { width: sumW });
  curY += 16;

  for (const [label, val] of summaryRows) {
    doc.font('Helvetica').fontSize(9).fillColor('#475569').text(label, sumX, curY, { width: 120 });
    doc.font('Helvetica').fontSize(9).fillColor('#0f172a').text(val, sumX + 120, curY, { width: sumW - 120, align: 'right' });
    doc.moveTo(sumX, curY + 16).lineTo(sumX + sumW, curY + 16).strokeColor('#f1f5f9').lineWidth(0.75).stroke();
    curY += 22;
  }

  curY += 4;
  doc.roundedRect(sumX, curY, sumW, 30, 6).fill('#1d4ed8');
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#ffffff').text('Total Price', sumX + 12, curY + 9, { width: 100 });
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#ffffff').text(fmtMoney(q.grand_total), sumX + 112, curY + 9, { width: sumW - 124, align: 'right' });
  curY += 38;

  doc.font('Helvetica').fontSize(8).fillColor('#64748b').text(amountToRupeesWords(Number(q.grand_total || 0)), sumX, curY, {
    width: sumW,
    align: 'right',
  });
  curY += 26;

  // TERMS & CONDITIONS
  const termsText = q.terms_and_conditions && String(q.terms_and_conditions).trim()
    ? String(q.terms_and_conditions).trim()
    : 'No terms added';
  doc.font('Helvetica').fontSize(9);
  const termsH = doc.heightOfString(termsText, { width: contentWidth });
  ensureSpace(termsH + 40);

  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1d4ed8').text('TERMS & CONDITIONS', left, curY);
  curY += 14;
  doc.moveTo(left, curY).lineTo(left + contentWidth, curY).strokeColor('#1d4ed8').lineWidth(1.5).stroke();
  curY += 8;

  if (q.terms_and_conditions && String(q.terms_and_conditions).trim()) {
    doc.font('Helvetica').fontSize(9).fillColor('#334155').text(termsText, left, curY, { width: contentWidth });
  } else {
    doc.font('Helvetica-Oblique').fontSize(9).fillColor('#64748b').text('No terms added', left, curY, { width: contentWidth });
  }
  curY += termsH + 34;

  // Signatures
  ensureSpace(45);
  const sigW = 160;
  const sigRightX = pageWidth - left - sigW;
  doc.moveTo(left, curY).lineTo(left + sigW, curY).strokeColor('#334155').lineWidth(0.75).stroke();
  doc.moveTo(sigRightX, curY).lineTo(sigRightX + sigW, curY).strokeColor('#334155').lineWidth(0.75).stroke();
  curY += 6;
  doc.font('Helvetica').fontSize(8.5).fillColor('#64748b').text('Client acceptance', left, curY, { width: sigW, align: 'center' });
  doc.font('Helvetica').fontSize(8.5).fillColor('#64748b').text('Authorised signatory', sigRightX, curY, { width: sigW, align: 'center' });

  doc.end();
});

router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  await execute(`DELETE FROM quotations WHERE id = ? AND user_id = ?`, [String(req.params.id), req.user!.id]);
  emitToUser(req.user!.id, 'quotations:changed', { action: 'deleted', id: String(req.params.id) });
  res.json({ message: 'Quotation deleted' });
});

export default router;
