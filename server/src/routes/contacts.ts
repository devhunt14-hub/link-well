import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { batchWrite, execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';
import { emitToUser } from '../services/realtime.js';
import { logActivity } from '../services/activity.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

const contactSchema = z.object({
  full_name: z.string().max(150).optional().nullable().default(''),
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  designation: z.string().max(120).optional().nullable(),
  profile_picture: z.string().optional().nullable(),
  business_name: z.string().max(150).optional().nullable(),
  business_category: z.string().max(100).optional().nullable(),
  business_website: z.string().max(255).optional().nullable(),
  services_required: z.string().max(500).optional().nullable(),
  business_requirements: z.string().max(1000).optional().nullable(),
  where_we_met: z.string().max(200).optional().nullable(),
  event_id: z.string().optional().nullable(),
  event_name: z.string().max(150).optional().nullable(),
  meeting_location: z.string().max(200).optional().nullable(),
  meeting_date: z.string().max(40).optional().nullable(),
  meeting_time: z.string().max(20).optional().nullable(),
  alarm_date: z.string().max(40).optional().nullable(),
  alarm_time: z.string().max(20).optional().nullable(),
  meeting_notes: z.string().max(2000).optional().nullable(),
  followup_date: z.string().max(40).optional().nullable(),
  followup_time: z.string().max(20).optional().nullable(),
  reminder_preferences: z.string().max(200).optional().nullable(),
  category: z.string().max(80).default('General'),
  tags: z.string().max(300).optional().nullable(),
  is_favorite: z.boolean().optional(),
  source: z.enum(['manual', 'qr', 'ocr', 'import']).default('manual'),
  forceDuplicate: z.boolean().optional(),
});

async function findDuplicates(userId: string, phone?: string | null, email?: string | null, excludeId?: string) {
  const cleanPhone = phone?.replace(/\D/g, '') || '';
  const cleanEmail = email?.trim().toLowerCase() || '';
  if (!cleanPhone && !cleanEmail) return [];

  const all = await queryAll<{ id: string; full_name: string; phone: string | null; email: string | null; business_name: string | null }>(
    `SELECT id, full_name, phone, email, business_name FROM contacts WHERE user_id = ?`,
    [userId]
  );

  return all.filter((c) => {
    if (excludeId && c.id === excludeId) return false;
    const cPhone = c.phone?.replace(/\D/g, '') || '';
    const cEmail = c.email?.trim().toLowerCase() || '';
    const phoneMatch = cleanPhone.length >= 7 && cPhone.length >= 7 && (cPhone.endsWith(cleanPhone.slice(-10)) || cleanPhone.endsWith(cPhone.slice(-10)));
    const emailMatch = cleanEmail.length > 0 && cEmail === cleanEmail;
    return phoneMatch || emailMatch;
  });
}

router.get('/', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const search = String(req.query.search || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim();
  const eventId = String(req.query.eventId || '').trim();
  const favorite = req.query.favorite === '1';

  let sql = `SELECT * FROM contacts WHERE user_id = ?`;
  const args: (string | number)[] = [userId];

  if (category && category !== 'all') {
    sql += ` AND category = ?`;
    args.push(category);
  }
  if (eventId) {
    sql += ` AND event_id = ?`;
    args.push(eventId);
  }
  if (favorite) {
    sql += ` AND is_favorite = 1`;
  }
  sql += ` ORDER BY updated_at DESC, created_at DESC`;

  let rows = await queryAll<Record<string, unknown>>(sql, args);
  if (search) {
    rows = rows.filter((r) =>
      [r.full_name, r.phone, r.email, r.business_name, r.designation, r.event_name, r.where_we_met, r.meeting_location, r.business_category, r.category]
        .some((v) => String(v || '').toLowerCase().includes(search))
    );
  }
  res.json({ contacts: rows });
});

router.post('/check-duplicate', requireAuth, async (req: Request, res: Response) => {
  const { phone, email, excludeId } = req.body as { phone?: string; email?: string; excludeId?: string };
  const duplicates = await findDuplicates(req.user!.id, phone, email, excludeId);
  res.json({ hasDuplicates: duplicates.length > 0, duplicates });
});

router.post('/', requireAuth, async (req: Request, res: Response) => {
  try {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid contact data' });
      return;
    }
    const d = parsed.data;
    const userId = req.user!.id;

    const [duplicates, ev] = await Promise.all([
      d.forceDuplicate ? Promise.resolve([]) : findDuplicates(userId, d.phone, d.email),
      d.event_id
        ? queryOne<{ name: string }>(`SELECT name FROM networking_events WHERE id = ? AND user_id = ?`, [d.event_id, userId])
        : Promise.resolve(null),
    ]);

    if (duplicates.length > 0) {
      res.status(409).json({
        error: 'Potential duplicate contact found',
        code: 'DUPLICATE_CONTACT',
        duplicates,
      });
      return;
    }

    const resolvedEventName = ev?.name || d.event_name || null;

    const id = uuidv4();
    const contactName = (d.full_name || '').trim() || (d.business_name || '').trim() || (d.phone || '').trim() || 'Contact';
    const writes: Array<{ sql: string; args?: any[] }> = [
      {
        sql: `INSERT INTO contacts (
          id, user_id, full_name, phone, email, designation, profile_picture,
          business_name, business_category, business_website, services_required, business_requirements,
          where_we_met, event_id, event_name, meeting_location, meeting_date, meeting_notes,
          followup_date, followup_time, reminder_preferences, category, tags, is_favorite, source
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          userId,
          contactName,
          d.phone || null,
          d.email || null,
          d.designation || null,
          d.profile_picture || null,
          d.business_name || null,
          d.business_category || null,
          d.business_website || null,
          d.services_required || null,
          d.business_requirements || null,
          d.where_we_met || null,
          d.event_id || null,
          resolvedEventName,
          d.meeting_location || null,
          d.meeting_date || null,
          d.meeting_notes || null,
          d.followup_date || null,
          d.followup_time || null,
          d.reminder_preferences || null,
          d.category,
          d.tags || null,
          d.is_favorite ? 1 : 0,
          d.source,
        ],
      },
    ];

    if (d.event_id) {
      writes.push({
        sql: `INSERT OR IGNORE INTO event_contacts (id, event_id, contact_id, user_id) VALUES (?, ?, ?, ?)`,
        args: [uuidv4(), d.event_id, id, userId],
      });
    }

    // Create optional meeting/followup/alarm ONLY from fields the user actually provided
    const hasCustomMeeting = Boolean(d.meeting_date && d.meeting_date.trim());
    const hasCustomAlarm = Boolean(d.alarm_date && d.alarm_date.trim() && d.alarm_time && d.alarm_time.trim());
    const fPurpose = d.business_requirements || d.services_required || 'Follow-up Meeting';

    if (d.followup_date && d.followup_date.trim()) {
      writes.push({
        sql: `INSERT INTO followups (id, user_id, contact_id, contact_name, purpose, followup_date, followup_time, notes)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [uuidv4(), userId, id, contactName, fPurpose, d.followup_date.trim(), (d.followup_time || '10:00').slice(0, 5), d.meeting_notes || null],
      });
    }

    let createdMeetingId: string | null = null;
    if (hasCustomMeeting || hasCustomAlarm) {
      const mDate = (d.meeting_date || d.alarm_date || '').trim();
      const mTime = (d.meeting_time || d.alarm_time || '10:00').slice(0, 5);
      const baseDate = new Date(`${mDate}T${mTime}:00+05:30`);
      if (!Number.isNaN(baseDate.getTime())) {
        const meetingId = uuidv4();
        createdMeetingId = meetingId;
        writes.push({
          sql: `INSERT INTO meetings (id, user_id, contact_id, contact_name, business_name, contact_phone, purpose, meeting_type, meeting_date, meeting_time, scheduled_at, location, notes, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'Follow-up Meeting', ?, ?, ?, ?, ?, 'upcoming')`,
          args: [
            meetingId,
            userId,
            id,
            contactName,
            d.business_name || null,
            d.phone || null,
            fPurpose,
            mDate,
            mTime,
            baseDate.toISOString(),
            d.meeting_location || d.where_we_met || null,
            d.meeting_notes || null,
          ],
        });

        if (hasCustomAlarm) {
          const alarmDt = new Date(`${d.alarm_date!.trim()}T${d.alarm_time!.slice(0, 5)}:00+05:30`);
          if (!Number.isNaN(alarmDt.getTime())) {
            const minsBefore = Math.max(0, Math.round((baseDate.getTime() - alarmDt.getTime()) / 60000));
            writes.push({
              sql: `INSERT INTO meeting_reminders (id, user_id, meeting_id, minutes_before, label, trigger_at, status)
                    VALUES (?, ?, ?, ?, 'Custom Alarm', ?, 'scheduled')`,
              args: [uuidv4(), userId, meetingId, minsBefore, alarmDt.toISOString()],
            });
          }
        }
      }
    }

    // If the contact has a requirement, automatically treat it as a lead
    const reqText = String(d.business_requirements || d.services_required || '').trim();
    if (reqText) {
      writes.push({
        sql: `INSERT INTO leads (
          id, user_id, contact_id, lead_name, business_name, phone, email,
          required_service, business_requirements, event_id, event_name, source, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new')`,
        args: [
          uuidv4(),
          userId,
          id,
          contactName,
          d.business_name || null,
          d.phone || null,
          d.email || null,
          d.services_required || reqText,
          d.business_requirements || reqText,
          d.event_id || null,
          resolvedEventName,
          d.source || 'manual',
        ],
      });
    }

    const activityId = uuidv4();
    const activityDesc = `Added contact ${d.full_name}${d.business_name ? ` (${d.business_name})` : ''}`;
    writes.push({
      sql: `INSERT INTO activity_logs (id, user_id, entity_type, entity_id, action, description, metadata) VALUES (?, ?, 'contact', ?, 'created', ?, NULL)`,
      args: [activityId, userId, id, activityDesc],
    });

    await batchWrite(writes);

    const created = await queryOne(`SELECT * FROM contacts WHERE id = ?`, [id]);
    emitToUser(userId, 'contacts:changed', { action: 'created', contact: created });
    emitToUser(userId, 'activity:new', {
      id: activityId,
      entity_type: 'contact',
      entity_id: id,
      action: 'created',
      description: activityDesc,
      created_at: new Date().toISOString(),
    });

    res.status(201).json({ contact: created, meetingId: createdMeetingId });
  } catch (err) {
    console.error('Create contact error:', err);
    res.status(500).json({ error: 'Failed to create contact' });
  }
});

router.get('/export/csv', requireAuth, async (req: Request, res: Response) => {
  const rows = await queryAll<Record<string, unknown>>(
    `SELECT full_name, phone, email, designation, business_name, business_category, business_website, where_we_met, event_name, category, meeting_notes, created_at FROM contacts WHERE user_id = ? ORDER BY created_at DESC`,
    [req.user!.id]
  );
  const ws = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(ws);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="linkwell-contacts.csv"');
  res.send(csv);
});

router.get('/export/xlsx', requireAuth, async (req: Request, res: Response) => {
  const rows = await queryAll<Record<string, unknown>>(
    `SELECT full_name, phone, email, designation, business_name, business_category, business_website, where_we_met, event_name, category, meeting_notes, created_at FROM contacts WHERE user_id = ? ORDER BY created_at DESC`,
    [req.user!.id]
  );
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Contacts');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="linkwell-contacts.xlsx"');
  res.send(buf);
});

router.post('/import', requireAuth, upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Please upload a CSV or Excel file' });
      return;
    }
    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) {
      res.status(400).json({ error: 'Uploaded file has no sheets' });
      return;
    }
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet]);
    const userId = req.user!.id;
    let imported = 0;
    let skippedDuplicates = 0;

    for (const row of rows) {
      const fullName = String(row.full_name || row['Full Name'] || row.Name || row.name || '').trim();
      if (!fullName) continue;
      const phone = String(row.phone || row['Phone'] || row['Phone Number'] || row.mobile || '').trim() || null;
      const email = String(row.email || row['Email'] || '').trim() || null;

      const dups = await findDuplicates(userId, phone, email);
      if (dups.length > 0) {
        skippedDuplicates++;
        continue;
      }

      await execute(
        `INSERT INTO contacts (id, user_id, full_name, phone, email, designation, business_name, business_category, where_we_met, category, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'import')`,
        [
          uuidv4(),
          userId,
          fullName,
          phone,
          email,
          String(row.designation || row['Designation'] || '').trim() || null,
          String(row.business_name || row['Business Name'] || row.company || '').trim() || null,
          String(row.business_category || row['Category'] || '').trim() || null,
          String(row.where_we_met || row['Where We Met'] || '').trim() || null,
          String(row.category || 'General').trim() || 'General',
        ]
      );
      imported++;
    }

    emitToUser(userId, 'contacts:changed', { action: 'imported', count: imported });
    await logActivity({
      userId,
      entityType: 'contact',
      action: 'imported',
      description: `Imported ${imported} contacts (${skippedDuplicates} duplicates skipped)`,
    });

    res.json({ imported, skippedDuplicates, totalRows: rows.length });
  } catch (err) {
    console.error('Import contacts error:', err);
    res.status(500).json({ error: 'Failed to import contacts' });
  }
});

router.get('/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const contact = await queryOne(`SELECT * FROM contacts WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  if (!contact) {
    res.status(404).json({ error: 'Contact not found' });
    return;
  }
  const [notes, meetings, followups, leads, quotations] = await Promise.all([
    queryAll(`SELECT * FROM notes WHERE user_id = ? AND entity_type = 'contact' AND entity_id = ? ORDER BY created_at DESC`, [userId, String(req.params.id)]),
    queryAll(`SELECT * FROM meetings WHERE user_id = ? AND contact_id = ? ORDER BY scheduled_at DESC`, [userId, String(req.params.id)]),
    queryAll(`SELECT * FROM followups WHERE user_id = ? AND contact_id = ? ORDER BY followup_date DESC`, [userId, String(req.params.id)]),
    queryAll(`SELECT * FROM leads WHERE user_id = ? AND contact_id = ? ORDER BY created_at DESC`, [userId, String(req.params.id)]),
    queryAll(`SELECT * FROM quotations WHERE user_id = ? AND contact_id = ? ORDER BY created_at DESC`, [userId, String(req.params.id)]),
  ]);

  res.json({ contact, notes, meetings, followups, leads, quotations });
});

router.put('/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const existing = await queryOne(`SELECT id FROM contacts WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  if (!existing) {
    res.status(404).json({ error: 'Contact not found' });
    return;
  }
  const parsed = contactSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid update data' });
    return;
  }
  const d = parsed.data;
  await execute(
    `UPDATE contacts SET
      full_name = COALESCE(?, full_name),
      phone = COALESCE(?, phone),
      email = COALESCE(?, email),
      designation = COALESCE(?, designation),
      business_name = COALESCE(?, business_name),
      business_category = COALESCE(?, business_category),
      business_website = COALESCE(?, business_website),
      services_required = COALESCE(?, services_required),
      business_requirements = COALESCE(?, business_requirements),
      where_we_met = COALESCE(?, where_we_met),
      event_id = COALESCE(?, event_id),
      event_name = COALESCE(?, event_name),
      meeting_location = COALESCE(?, meeting_location),
      meeting_date = COALESCE(?, meeting_date),
      meeting_notes = COALESCE(?, meeting_notes),
      category = COALESCE(?, category),
      tags = COALESCE(?, tags),
      is_favorite = COALESCE(?, is_favorite),
      updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`,
    [
      d.full_name ?? null,
      d.phone ?? null,
      d.email ?? null,
      d.designation ?? null,
      d.business_name ?? null,
      d.business_category ?? null,
      d.business_website ?? null,
      d.services_required ?? null,
      d.business_requirements ?? null,
      d.where_we_met ?? null,
      d.event_id ?? null,
      d.event_name ?? null,
      d.meeting_location ?? null,
      d.meeting_date ?? null,
      d.meeting_notes ?? null,
      d.category ?? null,
      d.tags ?? null,
      d.is_favorite !== undefined ? (d.is_favorite ? 1 : 0) : null,
      String(req.params.id),
      userId,
    ]
  );

  const updated = await queryOne<Record<string, any>>(`SELECT * FROM contacts WHERE id = ?`, [String(req.params.id)]);
  // If updated contact now has a requirement and has no lead yet, create one automatically
  const updatedReq = String(updated?.business_requirements || updated?.services_required || '').trim();
  if (updated && updatedReq) {
    const existingLead = await queryOne<{ id: string }>(
      `SELECT id FROM leads WHERE contact_id = ? AND user_id = ? LIMIT 1`,
      [updated.id, userId]
    );
    if (!existingLead) {
      await execute(
        `INSERT INTO leads (
          id, user_id, contact_id, lead_name, business_name, phone, email,
          required_service, business_requirements, event_id, event_name, source, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new')`,
        [
          uuidv4(),
          userId,
          updated.id,
          updated.full_name || 'Contact',
          updated.business_name || null,
          updated.phone || null,
          updated.email || null,
          updated.services_required || updatedReq,
          updated.business_requirements || updatedReq,
          updated.event_id || null,
          updated.event_name || null,
          updated.source || 'manual',
        ]
      );
      emitToUser(userId, 'leads:changed', { action: 'created' });
    }
  }
  emitToUser(userId, 'contacts:changed', { action: 'updated', contact: updated });
  res.json({ contact: updated });
});

router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  await execute(`DELETE FROM contacts WHERE id = ? AND user_id = ?`, [String(req.params.id), userId]);
  emitToUser(userId, 'contacts:changed', { action: 'deleted', id: String(req.params.id) });
  res.json({ message: 'Contact deleted' });
});

router.post('/:id/notes', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const content = String(req.body.content || '').trim();
  if (!content) {
    res.status(400).json({ error: 'Note content is required' });
    return;
  }
  const id = uuidv4();
  await execute(
    `INSERT INTO notes (id, user_id, entity_type, entity_id, content) VALUES (?, ?, 'contact', ?, ?)`,
    [id, userId, String(req.params.id), content]
  );
  const note = await queryOne(`SELECT * FROM notes WHERE id = ?`, [id]);
  res.status(201).json({ note });
});

export default router;
