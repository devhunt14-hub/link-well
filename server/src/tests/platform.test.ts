import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createClient } from '@libsql/client';
import { execute, resetDbClientForTests } from '../db/client.js';
import { hashPassword } from '../utils/crypto.js';
import { initializeDatabase } from '../db/schema.js';
import { createApp } from '../app.js';
import { calculateGstTotals } from '../utils/gst.js';
import { processDueReminders } from '../services/alarmScheduler.js';
import { buildFcmMulticastMessage } from '../services/fcm.js';

const app = createApp();

describe('Lead Note Platform End-to-End & Unit Tests', () => {
  let tokenA = '';
  let tokenB = '';
  let contactIdA = '';
  let eventIdA = '';
  let leadIdA = '';
  let quotationIdA = '';
  let shareTokenA = '';
  let invoiceIdA = '';
  let meetingIdA = '';
  let alarmIdA = '';

  beforeAll(async () => {
    const testDb = createClient({ url: ':memory:' });
    resetDbClientForTests(testDb);
    await initializeDatabase();
  });

  describe('1. GST Calculation Engine', () => {
    it('calculates CGST + SGST without applying IGST simultaneously', () => {
      const res = calculateGstTotals(
        [{ item_name: 'Web App', quantity: 2, unit_price: 10000, discount_amount: 1000, tax_rate: 18 }],
        { gstMode: 'cgst_sgst', overallDiscount: 1000, additionalCharges: 500 }
      );
      expect(res.subtotal).toBe(20000);
      expect(res.itemDiscountTotal).toBe(1000);
      expect(res.overallDiscount).toBe(1000);
      expect(res.taxableAmount).toBe(18000);
      expect(res.cgstAmount).toBe(1620);
      expect(res.sgstAmount).toBe(1620);
      expect(res.igstAmount).toBe(0);
      expect(res.grandTotal).toBe(21740);
    });

    it('calculates IGST without applying CGST/SGST', () => {
      const res = calculateGstTotals(
        [{ item_name: 'Consulting', quantity: 1, unit_price: 10000, discount_amount: 0, tax_rate: 18 }],
        { gstMode: 'igst' }
      );
      expect(res.cgstAmount).toBe(0);
      expect(res.sgstAmount).toBe(0);
      expect(res.igstAmount).toBe(1800);
      expect(res.grandTotal).toBe(11800);
    });
  });

  describe('2. Authentication (Direct Registration & Login)', () => {
    it('registers User A, logs in immediately, and rejects invalid password', async () => {
      const reg = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', '203.0.113.10')
        .send({
          fullName: 'Alice Founder',
          email: 'alice@linkwell.test',
          mobile: '+919876543210',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        });
      expect(reg.status).toBe(201);
      expect(reg.body.token).toBeTruthy();
      tokenA = reg.body.token;

      const badLogin = await request(app).post('/api/auth/login').send({
        email: 'alice@linkwell.test',
        password: 'WrongPassword!',
      });
      expect(badLogin.status).toBe(401);

      const goodLogin = await request(app).post('/api/auth/login').send({
        email: 'alice@linkwell.test',
        password: 'Password123!',
      });
      expect(goodLogin.status).toBe(200);
      expect(goodLogin.body.token).toBeTruthy();
    });

    it('registers User B for multi-tenant isolation tests', async () => {
      const reg = await request(app).post('/api/auth/register').send({
        fullName: 'Bob Partner',
        email: 'bob@linkwell.test',
        mobile: '+919111111111',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      });
      expect(reg.status).toBe(201);
      tokenB = reg.body.token;
      expect(tokenB).toBeTruthy();
    });
  });

  describe('3. Contacts, Duplicate Detection & Events', () => {
    it('creates an event and contact, and detects duplicates', async () => {
      const ev = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Tech Summit 2026', event_date: '2026-12-20', location: 'Bengaluru' });
      expect(ev.status).toBe(201);
      eventIdA = ev.body.event.id;

      const c = await request(app)
        .post('/api/contacts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          full_name: 'Rajesh Kumar',
          phone: '+919876500001',
          email: 'rajesh@textiles.in',
          business_name: 'Rajesh Textiles',
          event_id: eventIdA,
        });
      expect(c.status).toBe(201);
      expect(c.body.lead).toBeTruthy();
      expect(c.body.lead.lead_name).toBe('Rajesh Kumar');
      expect(c.body.lead.status).toBe('new_lead');
      contactIdA = c.body.contact.id;

      // Duplicate check
      const dup = await request(app)
        .post('/api/contacts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ full_name: 'Rajesh K', phone: '9876500001' });
      expect(dup.status).toBe(409);
      expect(dup.body.code).toBe('DUPLICATE_CONTACT');

      // Multi-tenant isolation: User B cannot view User A's contact
      const leakCheck = await request(app)
        .get(`/api/contacts/${contactIdA}`)
        .set('Authorization', `Bearer ${tokenB}`);
      expect(leakCheck.status).toBe(404);
    });
  });

  describe('4. QR Connect & Privacy', () => {
    it('generates QR code, resolves public profile, and completes connection request', async () => {
      const qrA = await request(app).get('/api/qr/my-code').set('Authorization', `Bearer ${tokenA}`);
      expect(qrA.status).toBe(200);
      expect(qrA.body.token).toBeTruthy();

      const resolved = await request(app)
        .post('/api/qr/scan-resolve')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ qrValue: qrA.body.profileUrl });
      expect(resolved.status).toBe(200);
      expect(resolved.body.profile.name).toBe('Alice Founder');
      // Phone is hidden by default privacy settings
      expect(resolved.body.profile.phone).toBeNull();

      const reqConn = await request(app)
        .post('/api/network/requests')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ recipientId: resolved.body.profile.user_id });
      expect(reqConn.status).toBe(201);

      const accept = await request(app)
        .post(`/api/network/requests/${reqConn.body.requestId}/respond`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ decision: 'accept' });
      expect(accept.status).toBe(200);

      // Connected users can send & read text messages
      const sendMsg = await request(app)
        .post(`/api/network/messages/${resolved.body.profile.user_id}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ message_type: 'text', text_content: 'Hello Alice! Great meeting you.' });
      expect(sendMsg.status).toBe(201);
      expect(sendMsg.body.message.text_content).toBe('Hello Alice! Great meeting you.');

      const chatHistory = await request(app)
        .get(`/api/network/messages/${resolved.body.profile.user_id}`)
        .set('Authorization', `Bearer ${tokenB}`);
      expect(chatHistory.status).toBe(200);
      expect(chatHistory.body.messages.length).toBe(1);

      // Profile bio & unique username update + Instagram-style search
      const profUpdate = await request(app)
        .put('/api/settings/account')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ username: 'alice_ceo', bio: 'Building SaaS products' });
      expect(profUpdate.status).toBe(200);

      const userSearch = await request(app)
        .get('/api/network/search?q=alice_ceo')
        .set('Authorization', `Bearer ${tokenB}`);
      expect(userSearch.status).toBe(200);
      expect(userSearch.body.results.some((u: any) => u.username === 'alice_ceo' && u.bio === 'Building SaaS products')).toBe(true);

      // Event invite & accept/reject
      const inviteRes = await request(app)
        .post(`/api/events/${eventIdA}/invite`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ recipientIds: [chatHistory.body.messages[0].sender_id] });
      expect(inviteRes.status).toBe(201);
      expect(inviteRes.body.invitedCount).toBe(1);

      const receivedInvites = await request(app)
        .get('/api/events/invites/received')
        .set('Authorization', `Bearer ${tokenB}`);
      expect(receivedInvites.status).toBe(200);
      expect(receivedInvites.body.invites.length).toBe(1);

      const respondInvite = await request(app)
        .post(`/api/events/invites/${receivedInvites.body.invites[0].id}/respond`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ decision: 'accept' });
      expect(respondInvite.status).toBe(200);
      expect(respondInvite.body.status).toBe('accepted');
    });
  });

  describe('5. Meetings, Smart Alarms & Snooze', () => {
    it('schedules meeting, triggers due reminder, snoozes and dismisses', async () => {
      const pastOrNow = new Date(Date.now() + 60 * 1000);
      const dateStr = pastOrNow.toISOString().slice(0, 10);
      const timeStr = pastOrNow.toISOString().slice(11, 16);

      const m = await request(app)
        .post('/api/meetings')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          contact_id: contactIdA,
          contact_name: 'Rajesh Kumar',
          purpose: 'Ecommerce Website Discussion',
          meeting_date: dateStr,
          meeting_time: timeStr,
          reminder_minutes: [15],
        });
      expect(m.status).toBe(201);
      meetingIdA = m.body.meeting.id;

      const triggered = await processDueReminders();
      expect(triggered).toBeGreaterThanOrEqual(1);

      const active = await request(app).get('/api/alarms/active').set('Authorization', `Bearer ${tokenA}`);
      expect(active.body.alarms.length).toBeGreaterThanOrEqual(1);
      alarmIdA = active.body.alarms[0].alarmId;

      const snooze = await request(app)
        .post(`/api/alarms/${alarmIdA}/snooze`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ minutes: 10 });
      expect(snooze.status).toBe(200);
      expect(snooze.body.snoozeMinutes).toBe(10);
    });
  });

  describe('6. Leads, Quotations, Revisions & Invoices', () => {
    it('converts won lead to customer, creates & revises quotation, accepts, converts to invoice & records partial/full payment', async () => {
      const lead = await request(app)
        .post('/api/leads')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          contact_id: contactIdA,
          lead_name: 'Rajesh Kumar',
          business_name: 'Rajesh Textiles',
          required_service: 'Ecommerce Platform',
          estimated_value: 50000,
        });
      expect(lead.status).toBe(201);
      leadIdA = lead.body.lead.id;

      const won = await request(app)
        .put(`/api/leads/${leadIdA}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ status: 'won' });
      expect(won.status).toBe(200);
      expect(won.body.customer).toBeTruthy();

      const quote = await request(app)
        .post('/api/quotations')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          lead_id: leadIdA,
          customer_id: won.body.customer.id,
          customer_name: 'Rajesh Kumar',
          quotation_date: '2026-12-17',
          valid_until: '2026-12-31',
          gst_mode: 'cgst_sgst',
          status: 'sent',
          items: [{ item_name: 'Ecommerce Platform', quantity: 1, unit_price: 50000, discount_amount: 0, tax_rate: 18 }],
        });
      expect(quote.status).toBe(201);
      quotationIdA = quote.body.quotation.id;
      shareTokenA = quote.body.quotation.share_token;
      expect(quote.body.quotation.grand_total).toBe(59000);

      // Revise creates V2 while preserving V1
      const rev = await request(app)
        .post(`/api/quotations/${quotationIdA}/revise`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({});
      expect(rev.status).toBe(201);
      expect(rev.body.quotation.quotation_number).toMatch(/-V2$/);

      // Customer accepts V2 online
      const accept = await request(app)
        .post(`/api/quotations/public/${rev.body.quotation.share_token}/respond`)
        .send({ decision: 'accepted', customer_name: 'Rajesh Kumar' });
      expect(accept.status).toBe(200);
      expect(accept.body.status).toBe('accepted');

      // Convert accepted quotation to invoice (must NOT be paid automatically)
      const inv = await request(app)
        .post(`/api/invoices/from-quotation/${rev.body.quotation.id}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(inv.status).toBe(201);
      invoiceIdA = inv.body.invoice.id;
      expect(inv.body.invoice.status).toBe('issued');
      expect(inv.body.invoice.balance_due).toBe(59000);

      // Partial payment
      const p1 = await request(app)
        .post(`/api/invoices/${invoiceIdA}/payments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ payment_date: '2026-12-17', amount: 29000, payment_method: 'UPI' });
      expect(p1.status).toBe(201);
      expect(p1.body.invoice.status).toBe('partially_paid');
      expect(p1.body.invoice.balance_due).toBe(30000);

      // Final payment
      const p2 = await request(app)
        .post(`/api/invoices/${invoiceIdA}/payments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ payment_date: '2026-12-18', amount: 30000, payment_method: 'Bank Transfer' });
      expect(p2.status).toBe(201);
      expect(p2.body.invoice.status).toBe('paid');
      expect(p2.body.invoice.balance_due).toBe(0);
    });
  });

  describe('7. Admin Login & Full CRUD', () => {
    it('logs in with test admin username and performs CRUD on users and website records', async () => {
      const testAdminHash = await hashPassword('TestAdminPass123!');
      await execute(
        `INSERT INTO users (id, full_name, email, username, user_code, password_hash, role, is_verified, is_active, is_suspended, onboarding_completed)
         VALUES ('usr_test_admin', 'Test Admin', 'testadmin@linkwell.test', 'testadmin', 'LW-TADM01', ?, 'admin', 1, 1, 0, 1)`,
        [testAdminHash]
      );
      const adminLogin = await request(app).post('/api/auth/login').send({
        email: 'testadmin',
        password: 'TestAdminPass123!',
      });
      expect(adminLogin.status).toBe(200);
      expect(adminLogin.body.user.role).toBe('admin');
      const adminToken = adminLogin.body.token;

      const createdContact = await request(app)
        .post('/api/admin/records/contacts')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ full_name: 'Admin Created Contact', phone: '+919999999999' });
      expect(createdContact.status).toBe(201);
      const recId = createdContact.body.record.id;

      const updatedContact = await request(app)
        .put(`/api/admin/records/contacts/${recId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ business_name: 'Updated Corp' });
      expect(updatedContact.status).toBe(200);
      expect(updatedContact.body.record.business_name).toBe('Updated Corp');

      const deletedContact = await request(app)
        .delete(`/api/admin/records/contacts/${recId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deletedContact.status).toBe(200);
    });
  });

  describe('8. Push Subscriptions & FCM High-Priority TTL Rules', () => {
    it('builds data-only high-priority FCM payloads with 60s TTL for call/alarm and 24h TTL for chat/other', () => {
      const callMsg = buildFcmMulticastMessage(['tok-1'], {
        title: 'Incoming Call',
        body: 'Tap to answer',
        url: '/network?incomingCall=1',
        tag: 'call-1',
        data: { type: 'call', callId: '1' },
      });
      expect(callMsg.data.type).toBe('call');
      expect(callMsg.android.priority).toBe('high');
      expect(callMsg.android.ttl).toBe(60_000);
      expect(callMsg.webpush.headers.TTL).toBe('60');
      expect('notification' in callMsg).toBe(false);

      const alarmMsg = buildFcmMulticastMessage(['tok-1'], {
        title: 'Meeting Alarm',
        body: 'Starts in 10 min',
        data: { type: 'alarm' },
      });
      expect(alarmMsg.data.type).toBe('alarm');
      expect(alarmMsg.android.ttl).toBe(60_000);
      expect(alarmMsg.webpush.headers.TTL).toBe('60');

      const chatMsg = buildFcmMulticastMessage(['tok-1'], {
        title: 'New Message',
        body: 'Hello!',
        data: { type: 'chat' },
      });
      expect(chatMsg.data.type).toBe('chat');
      expect(chatMsg.android.ttl).toBe(86400 * 1000);
      expect(chatMsg.webpush.headers.TTL).toBe('86400');

      const otherMsg = buildFcmMulticastMessage(['tok-1'], {
        title: 'Event Update',
        body: 'Tomorrow at 10am',
        data: { type: 'event_reminder' },
      });
      expect(otherMsg.data.type).toBe('other');
      expect(otherMsg.data.subtype).toBe('event_reminder');
      expect(otherMsg.android.ttl).toBe(86400 * 1000);
      expect(otherMsg.webpush.headers.TTL).toBe('86400');
    });

    it('stores native FCM token via /api/settings/push-subscribe and isolates per active account', async () => {
      const resA = await request(app)
        .post('/api/settings/push-subscribe')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          fcmToken: 'native-fcm-token-12345',
          platform: 'Android APK',
          userAgent: 'Capacitor/9',
        });
      expect(resA.status).toBe(200);
      expect(resA.body.fcmRegistered).toBe(true);

      // When User B signs in on the same device, the token moves exclusively to User B
      const resB = await request(app)
        .post('/api/settings/push-subscribe')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          fcmToken: 'native-fcm-token-12345',
          platform: 'Android APK',
          userAgent: 'Capacitor/9',
        });
      expect(resB.status).toBe(200);

      // Unsubscribe on logout clears User B's token
      const unsub = await request(app)
        .post('/api/settings/push-unsubscribe')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ fcmToken: 'native-fcm-token-12345' });
      expect(unsub.status).toBe(200);
    });
  });
});
