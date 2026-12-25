import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { batchWrite, execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { calculateGstTotals } from '../utils/gst.js';
import { generateSecureToken } from '../utils/crypto.js';
import { streamCommercialPdf } from '../utils/pdfDocument.js';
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
  const [biz, existing] = await Promise.all([
    queryOne<{ quotation_prefix: string | null }>(
      `SELECT quotation_prefix FROM business_profiles WHERE user_id = ?`,
      [userId]
    ),
    queryAll<{ quotation_number: string }>(
      `SELECT quotation_number FROM quotations WHERE user_id = ?`,
      [userId]
    ),
  ]);
  const prefix = biz?.quotation_prefix || 'QT';
  const year = new Date().getFullYear();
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
  const notSent = byStatus('draft');
  const sentRows = rows.filter((r) => ['sent', 'viewed', 'accepted', 'rejected'].includes(r.status));
  const totalQuotedValue = rows.reduce((s, r) => s + Number(r.grand_total || 0), 0);
  const sentViaAppValue = sentRows.reduce((s, r) => s + Number(r.grand_total || 0), 0);
  const acceptedRows = rows.filter((r) => r.status === 'accepted');
  const totalAcceptedValue = acceptedRows.reduce((s, r) => s + Number(r.grand_total || 0), 0);
  const conversionRate = total > 0 ? Math.round((acceptedRows.length / total) * 100) : 0;

  res.json({
    total,
    draft: notSent,
    notSent,
    sent: sentRows.length,
    sentViaApp: sentRows.length,
    sentViaAppValue,
    viewed: byStatus('viewed'),
    accepted: acceptedRows.length,
    agreed: acceptedRows.length,
    rejected: byStatus('rejected'),
    disagreed: byStatus('rejected'),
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
            (SELECT COUNT(*) FROM invoices i WHERE i.quotation_id = q.id AND i.user_id = q.user_id AND COALESCE(i.document_type, 'invoice') = 'proforma') AS proforma_count,
            (SELECT COUNT(*) FROM invoices i WHERE i.quotation_id = q.id AND i.user_id = q.user_id AND COALESCE(i.document_type, 'invoice') = 'invoice') AS invoice_count,
            (SELECT i.id FROM invoices i WHERE i.quotation_id = q.id AND i.user_id = q.user_id ORDER BY i.created_at DESC LIMIT 1) AS invoice_id,
            (SELECT i.invoice_number FROM invoices i WHERE i.quotation_id = q.id AND i.user_id = q.user_id ORDER BY i.created_at DESC LIMIT 1) AS invoice_number,
            (SELECT i.document_type FROM invoices i WHERE i.quotation_id = q.id AND i.user_id = q.user_id ORDER BY i.created_at DESC LIMIT 1) AS invoice_document_type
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

    const createdPayload = {
      id,
      user_id: userId,
      quotation_number: baseNumber,
      base_number: baseNumber,
      version: 1,
      contact_id: d.contact_id || null,
      lead_id: d.lead_id || null,
      customer_id: d.customer_id || null,
      customer_name: d.customer_name || '',
      business_name: d.business_name || null,
      phone: d.phone || null,
      email: d.email || null,
      billing_address: d.billing_address || null,
      customer_gstin: d.customer_gstin || null,
      customer_state: d.customer_state || null,
      supplier_state: d.supplier_state || null,
      quotation_date: d.quotation_date || '',
      valid_until: d.valid_until || '',
      prepared_by: d.prepared_by || null,
      from_details: d.from_details || null,
      currency: d.currency,
      gst_mode: d.gst_mode,
      subtotal: calc.subtotal,
      item_discount_total: calc.itemDiscountTotal,
      overall_discount: calc.overallDiscount,
      taxable_amount: calc.taxableAmount,
      cgst_amount: calc.cgstAmount,
      sgst_amount: calc.sgstAmount,
      igst_amount: calc.igstAmount,
      additional_charges: calc.additionalCharges,
      grand_total: calc.grandTotal,
      payment_terms: d.payment_terms || '',
      terms_and_conditions: d.terms_and_conditions || null,
      notes: d.notes || null,
      status: d.status,
      share_token: shareToken,
      sent_at: sentAt,
    };

    const activityId = uuidv4();
    const activityDesc = `Created quotation ${baseNumber} for ${d.customer_name} (${d.currency} ${calc.grandTotal})`;

    const writes: Array<{ sql: string; args?: any[] }> = [
      {
        sql: `INSERT INTO quotations (
          id, user_id, quotation_number, base_number, version, contact_id, lead_id, customer_id,
          customer_name, business_name, phone, email, billing_address, customer_gstin,
          customer_state, supplier_state, quotation_date, valid_until, prepared_by, from_details, currency,
          gst_mode, subtotal, item_discount_total, overall_discount, taxable_amount,
          cgst_amount, sgst_amount, igst_amount, additional_charges, grand_total,
          payment_terms, terms_and_conditions, notes, status, share_token, sent_at
        ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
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
        ],
      },
      ...calc.items.map((it, i) => ({
        sql: `INSERT INTO quotation_items (id, quotation_id, product_id, item_name, description, quantity, unit_price, discount_amount, tax_rate, tax_amount, line_total, sort_order)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [uuidv4(), id, it.product_id || null, it.item_name, it.description || null, it.quantity, it.unit_price, it.discount_amount, it.tax_rate, it.tax_amount, it.line_total, i],
      })),
      {
        sql: `INSERT INTO quotation_revisions (id, quotation_id, base_number, version, snapshot_json, created_by) VALUES (?, ?, ?, 1, ?, ?)`,
        args: [uuidv4(), id, baseNumber, JSON.stringify({ quotation: createdPayload, items: calc.items }), userId],
      },
      {
        sql: `INSERT INTO activity_logs (id, user_id, entity_type, entity_id, action, description, metadata) VALUES (?, ?, 'quotation', ?, 'created', ?, NULL)`,
        args: [activityId, userId, id, activityDesc],
      },
    ];

    await batchWrite(writes);
    const created = await queryOne(`SELECT * FROM quotations WHERE id = ?`, [id]);

    emitToUser(userId, 'quotations:changed', { action: 'created', quotation: created });
    emitToUser(userId, 'activity:new', {
      id: activityId,
      entity_type: 'quotation',
      entity_id: id,
      action: 'created',
      description: activityDesc,
      created_at: new Date().toISOString(),
    });

    res.status(201).json({ quotation: created, items: calc.items });
  } catch (err: any) {
    console.error('Create quotation error:', err);
    res.status(500).json({ error: err?.message ? `Failed to create quotation: ${err.message}` : 'Failed to create quotation' });
  }
});

// Shared Quotation Link — requires a registered/logged-in Lead Note account to view or respond
router.get('/public/:shareToken', requireAuth, async (req: Request, res: Response) => {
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

router.post('/public/:shareToken/respond', requireAuth, async (req: Request, res: Response) => {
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
  const recipientUserId = String(req.body?.recipient_user_id || '').trim() || null;
  const q = await queryOne<{ id: string; quotation_number: string; email: string | null; phone: string | null; customer_name: string; share_token: string; currency: string; grand_total: number }>(
    `SELECT id, quotation_number, email, phone, customer_name, share_token, currency, grand_total FROM quotations WHERE id = ? AND user_id = ?`,
    [String(req.params.id), userId]
  );
  if (!q) {
    res.status(404).json({ error: 'Quotation not found' });
    return;
  }

  await execute(
    `UPDATE quotations SET status = CASE WHEN status = 'draft' THEN 'sent' ELSE status END, sent_at = COALESCE(sent_at, datetime('now')), updated_at = datetime('now') WHERE id = ?`,
    [q.id]
  );

  const shareUrl = `${env.CLIENT_URL}/q/${q.share_token}`;
  if (recipientUserId) {
    await createNotification({
      userId: recipientUserId,
      type: 'quotation',
      title: 'Quotation Received',
      message: `${req.user!.full_name} sent you quotation ${q.quotation_number} (${q.currency} ${Number(q.grand_total || 0).toLocaleString()})`,
      link: `/q/${q.share_token}`,
    });
    emitToUser(recipientUserId, 'notifications:changed', { title: 'Quotation Received' });

    const conn = await queryOne<{ id: string }>(
      `SELECT id FROM connections WHERE user_id = ? AND connected_user_id = ? LIMIT 1`,
      [userId, recipientUserId]
    );
    if (conn) {
      try {
        const msgText = `Sent Quotation ${q.quotation_number} (${q.currency} ${Number(q.grand_total || 0).toLocaleString()}): /q/${q.share_token}`;
        await execute(
          `INSERT INTO connection_messages (id, connection_id, sender_id, recipient_id, message) VALUES (?, ?, ?, ?, ?)`,
          [uuidv4(), conn.id, userId, recipientUserId, msgText]
        );
        emitToUser(recipientUserId, 'messages:new', { from: userId });
      } catch {
        // Non-blocking if message table schema differs
      }
    }
  } else {
    await notifyQuotationReceiver({
      senderId: userId,
      senderName: req.user!.full_name,
      quotationNumber: q.quotation_number,
      shareToken: q.share_token,
      email: q.email,
      phone: q.phone,
      customerName: q.customer_name,
    });
  }

  if (req.body.sendEmail && q.email) {
    await sendGenericEmail(
      q.email,
      `Quotation ${q.quotation_number} from ${req.user!.full_name}`,
      `<p>Hi ${q.customer_name},</p><p>Please review your quotation <strong>${q.quotation_number}</strong> online:</p><p><a href="${shareUrl}">${shareUrl}</a></p>`
    );
  }

  emitToUser(userId, 'quotations:changed', { action: 'sent', id: q.id });
  res.json({ message: 'Quotation sent via app', shareUrl });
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

  streamCommercialPdf(res, {
    documentTitle: 'QUOTATION',
    filename: q.quotation_number || 'quotation',
    numberLabel: 'Quotation No.',
    documentNumber: q.quotation_number ? String(q.quotation_number) : '—',
    issuedDateLabel: 'Issued Date',
    issuedDate: q.quotation_date ? String(q.quotation_date) : '—',
    validDateLabel: 'Valid Date',
    validDate: q.valid_until ? String(q.valid_until) : '—',
    fromDetails: q.from_details,
    preparedBy: q.prepared_by,
    business: biz,
    customerName: q.customer_name,
    businessName: q.business_name,
    billingAddress: q.billing_address,
    phone: q.phone,
    email: q.email,
    customerGstin: q.customer_gstin,
    currency: q.currency,
    gstMode: q.gst_mode,
    subtotal: Number(q.subtotal || 0),
    cgstAmount: Number(q.cgst_amount || 0),
    sgstAmount: Number(q.sgst_amount || 0),
    igstAmount: Number(q.igst_amount || 0),
    discountTotal: Number(q.item_discount_total || 0) + Number(q.overall_discount || 0),
    additionalCharges: Number(q.additional_charges || 0),
    grandTotal: Number(q.grand_total || 0),
    termsAndConditions: q.terms_and_conditions,
    items,
  });
});

// Edit Quotation in place (recalculates GST totals & updates line items)
router.put('/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const id = String(req.params.id);
    const existing = await queryOne<Record<string, any>>(
      `SELECT * FROM quotations WHERE id = ? AND user_id = ?`,
      [id, userId]
    );
    if (!existing) {
      res.status(404).json({ error: 'Quotation not found' });
      return;
    }

    const parsed = quotationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid quotation data' });
      return;
    }
    const d = parsed.data;
    await ensureFromDetailsColumn();

    const cleanItems = (d.items || []).filter(
      (it) => it.item_name.trim() || (it.description && it.description.trim()) || Number(it.quantity) > 0 || Number(it.unit_price) > 0
    );
    const calc = calculateGstTotals(cleanItems, {
      gstMode: d.gst_mode,
      overallDiscount: d.overall_discount,
      additionalCharges: d.additional_charges,
    });

    await batchWrite([
      {
        sql: `UPDATE quotations SET
          quotation_number = ?,
          customer_name = ?,
          business_name = ?,
          phone = ?,
          email = ?,
          billing_address = ?,
          customer_gstin = ?,
          quotation_date = ?,
          valid_until = ?,
          from_details = ?,
          currency = ?,
          gst_mode = ?,
          subtotal = ?,
          item_discount_total = ?,
          overall_discount = ?,
          taxable_amount = ?,
          cgst_amount = ?,
          sgst_amount = ?,
          igst_amount = ?,
          additional_charges = ?,
          grand_total = ?,
          payment_terms = ?,
          terms_and_conditions = ?,
          notes = ?,
          updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
        args: [
          d.quotation_number?.trim() || existing.quotation_number,
          d.customer_name || existing.customer_name,
          d.business_name ?? existing.business_name,
          d.phone ?? existing.phone,
          d.email ?? existing.email,
          d.billing_address ?? existing.billing_address,
          d.customer_gstin ?? existing.customer_gstin,
          d.quotation_date || existing.quotation_date,
          d.valid_until || existing.valid_until,
          d.from_details ?? existing.from_details,
          d.currency || existing.currency,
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
          d.payment_terms ?? existing.payment_terms,
          d.terms_and_conditions ?? existing.terms_and_conditions,
          d.notes ?? existing.notes,
          id,
          userId,
        ],
      },
      { sql: `DELETE FROM quotation_items WHERE quotation_id = ?`, args: [id] },
      ...calc.items.map((it, i) => ({
        sql: `INSERT INTO quotation_items (id, quotation_id, product_id, item_name, description, quantity, unit_price, discount_amount, tax_rate, tax_amount, line_total, sort_order)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [uuidv4(), id, it.product_id || null, it.item_name, it.description || null, it.quantity, it.unit_price, it.discount_amount, it.tax_rate, it.tax_amount, it.line_total, i],
      })),
    ]);

    const updated = await queryOne(`SELECT * FROM quotations WHERE id = ?`, [id]);
    emitToUser(userId, 'quotations:changed', { action: 'updated', quotation: updated });
    res.json({ quotation: updated, items: calc.items });
  } catch (err: any) {
    console.error('Update quotation error:', err);
    res.status(500).json({ error: err?.message || 'Failed to update quotation' });
  }
});

router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  await execute(`DELETE FROM quotations WHERE id = ? AND user_id = ?`, [String(req.params.id), req.user!.id]);
  emitToUser(req.user!.id, 'quotations:changed', { action: 'deleted', id: String(req.params.id) });
  res.json({ message: 'Quotation deleted' });
});

export default router;
