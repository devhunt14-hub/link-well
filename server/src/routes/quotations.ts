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

const itemSchema = z.object({
  product_id: z.string().optional().nullable(),
  item_name: z.string().min(1),
  description: z.string().optional().nullable(),
  quantity: z.number().positive(),
  unit_price: z.number().nonnegative(),
  discount_amount: z.number().nonnegative().default(0),
  tax_rate: z.number().min(0).max(100).default(18),
});

const quotationSchema = z.object({
  contact_id: z.string().optional().nullable(),
  lead_id: z.string().optional().nullable(),
  customer_id: z.string().optional().nullable(),
  customer_name: z.string().min(1, 'Customer name is required'),
  business_name: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  billing_address: z.string().optional().nullable(),
  customer_gstin: z.string().optional().nullable(),
  customer_state: z.string().optional().nullable(),
  supplier_state: z.string().optional().nullable(),
  quotation_date: z.string().min(1),
  valid_until: z.string().min(1),
  prepared_by: z.string().optional().nullable(),
  currency: z.string().default('INR'),
  gst_mode: z.enum(['cgst_sgst', 'igst', 'none']).default('cgst_sgst'),
  overall_discount: z.number().nonnegative().default(0),
  additional_charges: z.number().nonnegative().default(0),
  payment_terms: z.string().optional().nullable(),
  terms_and_conditions: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  status: z.enum(['draft', 'sent']).default('draft'),
  items: z.array(itemSchema).min(1, 'At least one quotation item is required'),
});

async function nextQuotationBaseNumber(userId: string): Promise<string> {
  const biz = await queryOne<{ quotation_prefix: string | null }>(
    `SELECT quotation_prefix FROM business_profiles WHERE user_id = ?`,
    [userId]
  );
  const prefix = biz?.quotation_prefix || 'QT';
  const year = new Date().getFullYear();
  const countRow = await queryOne<{ cnt: number }>(
    `SELECT COUNT(DISTINCT base_number) as cnt FROM quotations WHERE user_id = ?`,
    [userId]
  );
  const seq = String((Number(countRow?.cnt ?? 0) + 1)).padStart(3, '0');
  return `${prefix}-${year}-${seq}`;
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
    `SELECT * FROM quotations WHERE user_id = ? ORDER BY created_at DESC`,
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

    const calc = calculateGstTotals(d.items, {
      gstMode: d.gst_mode,
      overallDiscount: d.overall_discount,
      additionalCharges: d.additional_charges,
    });

    const baseNumber = await nextQuotationBaseNumber(userId);
    const id = uuidv4();
    const shareToken = `qt_${generateSecureToken(16)}`;
    const sentAt = d.status === 'sent' ? new Date().toISOString() : null;

    await execute(
      `INSERT INTO quotations (
        id, user_id, quotation_number, base_number, version, contact_id, lead_id, customer_id,
        customer_name, business_name, phone, email, billing_address, customer_gstin,
        customer_state, supplier_state, quotation_date, valid_until, prepared_by, currency,
        gst_mode, subtotal, item_discount_total, overall_discount, taxable_amount,
        cgst_amount, sgst_amount, igst_amount, additional_charges, grand_total,
        payment_terms, terms_and_conditions, notes, status, share_token, sent_at
      ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        baseNumber,
        baseNumber,
        d.contact_id || null,
        d.lead_id || null,
        d.customer_id || null,
        d.customer_name,
        d.business_name || null,
        d.phone || null,
        d.email || null,
        d.billing_address || null,
        d.customer_gstin || null,
        d.customer_state || null,
        d.supplier_state || null,
        d.quotation_date,
        d.valid_until,
        d.prepared_by || req.user!.full_name,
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
        d.payment_terms || 'Net 15 Days',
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
  } catch (err) {
    console.error('Create quotation error:', err);
    res.status(500).json({ error: 'Failed to create quotation' });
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

  const doc = new PDFDocument({ margin: 40, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${q.quotation_number}.pdf"`);
  doc.pipe(res);

  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const left = 40;
  const contentWidth = pageWidth - 80;
  const cur = q.currency || 'INR';

  const drawWatermark = () => {
    doc.save();
    doc.fillColor('#1d4ed8').opacity(0.06);
    doc.font('Helvetica-Bold').fontSize(64);
    doc.translate(pageWidth / 2, pageHeight / 2);
    doc.rotate(-35);
    doc.text('LinkWell', -160, -32, { width: 320, align: 'center' });
    doc.restore();
    doc.opacity(1);
  };

  drawWatermark();
  doc.on('pageAdded', drawWatermark);

  // Top Accent Bar
  doc.rect(0, 0, pageWidth, 8).fill('#1d4ed8');
  doc.rect(0, 8, pageWidth, 3).fill('#dc2626');

  // Header Section
  const headerY = 28;
  doc.font('Helvetica-Bold').fontSize(18).fillColor('#0f172a').text(biz?.business_name || req.user!.full_name, left, headerY, { width: 300 });
  let leftInfoY = doc.y + 3;
  doc.font('Helvetica').fontSize(9).fillColor('#475569');
  if (biz?.address) {
    doc.text(biz.address, left, leftInfoY, { width: 280 });
    leftInfoY = doc.y + 2;
  }
  const contactParts = [biz?.business_phone, biz?.business_email || req.user!.email].filter(Boolean);
  if (contactParts.length > 0) {
    doc.text(contactParts.join('  •  '), left, leftInfoY, { width: 280 });
    leftInfoY = doc.y + 2;
  }
  if (biz?.gstin) {
    doc.font('Helvetica-Bold').text(`GSTIN: ${biz.gstin}`, left, leftInfoY, { width: 280 });
    leftInfoY = doc.y + 2;
  }

  // Right Quotation Badge & Number
  doc.roundedRect(pageWidth - 210, headerY, 170, 56, 6).fill('#eff6ff').stroke('#bfdbfe');
  doc.font('Helvetica-Bold').fontSize(14).fillColor('#1d4ed8').text('QUOTATION', pageWidth - 200, headerY + 8, { width: 150, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a').text(String(q.quotation_number), pageWidth - 200, headerY + 27, { width: 150, align: 'right' });
  doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(`Status: ${String(q.status || 'draft').toUpperCase()}`, pageWidth - 200, headerY + 41, { width: 150, align: 'right' });

  const dividerY = Math.max(leftInfoY, headerY + 66) + 10;
  doc.moveTo(left, dividerY).lineTo(pageWidth - 40, dividerY).strokeColor('#e2e8f0').lineWidth(1).stroke();

  // Two-column Bill To & Quote Meta Cards
  const cardsY = dividerY + 12;
  const colW = (contentWidth - 14) / 2;

  doc.roundedRect(left, cardsY, colW, 86, 6).fill('#f8fafc').stroke('#e2e8f0');
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1d4ed8').text('BILL TO', left + 12, cardsY + 10);
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text(q.customer_name || '-', left + 12, cardsY + 24, { width: colW - 24 });
  let billY = doc.y + 2;
  doc.font('Helvetica').fontSize(8.5).fillColor('#475569');
  if (q.business_name) {
    doc.text(q.business_name, left + 12, billY, { width: colW - 24 });
    billY = doc.y + 1;
  }
  if (q.billing_address) {
    doc.text(q.billing_address, left + 12, billY, { width: colW - 24 });
    billY = doc.y + 1;
  }
  if (q.customer_gstin) {
    doc.text(`GSTIN: ${q.customer_gstin}`, left + 12, billY, { width: colW - 24 });
  }

  const metaX = left + colW + 14;
  doc.roundedRect(metaX, cardsY, colW, 86, 6).fill('#f8fafc').stroke('#e2e8f0');
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1d4ed8').text('QUOTATION DETAILS', metaX + 12, cardsY + 10);
  const metaRows = [
    ['Quotation Date', String(q.quotation_date || '-')],
    ['Valid Until', String(q.valid_until || '-')],
    ['Payment Terms', String(q.payment_terms || 'Net 15 Days')],
    ['Currency / Tax', `${cur} • ${String(q.gst_mode || 'cgst_sgst').toUpperCase()}`],
  ];
  let mY = cardsY + 25;
  for (const [k, v] of metaRows) {
    doc.font('Helvetica').fontSize(8.5).fillColor('#64748b').text(k, metaX + 12, mY, { width: 95 });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text(v, metaX + 105, mY, { width: colW - 117, align: 'right' });
    mY += 14;
  }

  // Line Items Table
  let tableY = cardsY + 102;
  const cols = {
    no: { x: left, w: 26 },
    item: { x: left + 26, w: 204 },
    qty: { x: left + 230, w: 42 },
    rate: { x: left + 272, w: 68 },
    disc: { x: left + 340, w: 52 },
    tax: { x: left + 392, w: 58 },
    total: { x: left + 450, w: 65 },
  };

  const drawTableHeader = (y: number) => {
    doc.rect(left, y, contentWidth, 24).fill('#1e3a8a');
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#ffffff');
    doc.text('#', cols.no.x + 6, y + 7, { width: cols.no.w - 6 });
    doc.text('ITEM & DESCRIPTION', cols.item.x + 4, y + 7, { width: cols.item.w - 8 });
    doc.text('QTY', cols.qty.x, y + 7, { width: cols.qty.w - 4, align: 'right' });
    doc.text('RATE', cols.rate.x, y + 7, { width: cols.rate.w - 4, align: 'right' });
    doc.text('DISC', cols.disc.x, y + 7, { width: cols.disc.w - 4, align: 'right' });
    doc.text('TAX', cols.tax.x, y + 7, { width: cols.tax.w - 4, align: 'right' });
    doc.text('TOTAL', cols.total.x, y + 7, { width: cols.total.w - 6, align: 'right' });
  };

  drawTableHeader(tableY);
  tableY += 24;

  items.forEach((it, idx) => {
    if (tableY > pageHeight - 170) {
      doc.addPage();
      tableY = 40;
      drawTableHeader(tableY);
      tableY += 24;
    }
    const rowH = it.description ? 30 : 22;
    if (idx % 2 === 1) {
      doc.rect(left, tableY, contentWidth, rowH).fill('#f8fafc');
    }
    doc.rect(left, tableY, contentWidth, rowH).strokeColor('#e2e8f0').lineWidth(0.5).stroke();

    doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(String(idx + 1), cols.no.x + 6, tableY + 6, { width: cols.no.w - 6 });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text(String(it.item_name || ''), cols.item.x + 4, tableY + 6, { width: cols.item.w - 8 });
    if (it.description) {
      doc.font('Helvetica').fontSize(7.5).fillColor('#64748b').text(String(it.description), cols.item.x + 4, tableY + 17, { width: cols.item.w - 8 });
    }
    doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a');
    doc.text(String(it.quantity ?? 1), cols.qty.x, tableY + 6, { width: cols.qty.w - 4, align: 'right' });
    doc.text(`${Number(it.unit_price || 0).toLocaleString()}`, cols.rate.x, tableY + 6, { width: cols.rate.w - 4, align: 'right' });
    doc.text(`${Number(it.discount_amount || 0).toLocaleString()}`, cols.disc.x, tableY + 6, { width: cols.disc.w - 4, align: 'right' });
    doc.text(`${it.tax_rate || 0}%`, cols.tax.x, tableY + 6, { width: cols.tax.w - 4, align: 'right' });
    doc.font('Helvetica-Bold').text(`${Number(it.line_total || 0).toLocaleString()}`, cols.total.x, tableY + 6, { width: cols.total.w - 6, align: 'right' });
    tableY += rowH;
  });

  // Summary Totals Box (Right) + Terms (Left)
  let summaryY = tableY + 16;
  if (summaryY > pageHeight - 160) {
    doc.addPage();
    summaryY = 40;
  }

  const sumBoxW = 215;
  const sumBoxX = pageWidth - 40 - sumBoxW;
  const totalLines: Array<[string, string, boolean?]> = [
    ['Subtotal', `${cur} ${Number(q.subtotal || 0).toLocaleString()}`],
    ['Taxable Amount', `${cur} ${Number(q.taxable_amount || 0).toLocaleString()}`],
  ];
  if (Number(q.cgst_amount) > 0) totalLines.push(['CGST', `${cur} ${Number(q.cgst_amount).toLocaleString()}`]);
  if (Number(q.sgst_amount) > 0) totalLines.push(['SGST', `${cur} ${Number(q.sgst_amount).toLocaleString()}`]);
  if (Number(q.igst_amount) > 0) totalLines.push(['IGST', `${cur} ${Number(q.igst_amount).toLocaleString()}`]);
  if (Number(q.additional_charges) > 0) totalLines.push(['Additional Charges', `${cur} ${Number(q.additional_charges).toLocaleString()}`]);

  const boxH = totalLines.length * 16 + 38;
  doc.roundedRect(sumBoxX, summaryY, sumBoxW, boxH, 6).fill('#f8fafc').stroke('#cbd5e1');

  let lineY = summaryY + 10;
  for (const [label, val] of totalLines) {
    doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(label, sumBoxX + 12, lineY, { width: 100 });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text(val, sumBoxX + 112, lineY, { width: sumBoxW - 124, align: 'right' });
    lineY += 16;
  }

  doc.rect(sumBoxX, summaryY + boxH - 28, sumBoxW, 28).fill('#1d4ed8');
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#ffffff').text('GRAND TOTAL', sumBoxX + 12, summaryY + boxH - 19, { width: 95 });
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#ffffff').text(`${cur} ${Number(q.grand_total || 0).toLocaleString()}`, sumBoxX + 105, summaryY + boxH - 20, { width: sumBoxW - 117, align: 'right' });

  if (q.terms_and_conditions) {
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text('Terms & Conditions', left, summaryY, { width: 270 });
    doc.font('Helvetica').fontSize(8).fillColor('#475569').text(String(q.terms_and_conditions), left, summaryY + 14, { width: 270 });
  }

  // Footer
  doc.font('Helvetica').fontSize(8).fillColor('#94a3b8').text('Generated with LinkWell CRM', left, pageHeight - 36, { width: contentWidth, align: 'center' });

  doc.end();
});

router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  await execute(`DELETE FROM quotations WHERE id = ? AND user_id = ?`, [String(req.params.id), req.user!.id]);
  emitToUser(req.user!.id, 'quotations:changed', { action: 'deleted', id: String(req.params.id) });
  res.json({ message: 'Quotation deleted' });
});

export default router;
