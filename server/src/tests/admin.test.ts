import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createClient } from '@libsql/client';
import { v4 as uuidv4 } from 'uuid';
import { execute, resetDbClientForTests } from '../db/client.js';
import { initializeDatabase } from '../db/schema.js';
import { hashPassword } from '../utils/crypto.js';
import { createApp } from '../app.js';

const app = createApp();

describe('Admin Portal Security & Functional Tests', () => {
  let adminToken = '';
  let adminId = '';
  let userToken = '';
  let userId = '';
  let userEmail = 'member@linkwell.test';
  let reporterToken = '';

  beforeAll(async () => {
    const testDb = createClient({ url: ':memory:' });
    resetDbClientForTests(testDb);
    await initializeDatabase();

    // Seed an admin user strictly inside this isolated test database
    adminId = uuidv4();
    const adminHash = await hashPassword('AdminPass123!');
    await execute(
      `INSERT INTO users (id, full_name, email, username, user_code, password_hash, role, is_verified, is_active, is_suspended, onboarding_completed)
       VALUES (?, 'Test Admin', 'admin@linkwell.test', 'testadmin', 'LW-ADM001', ?, 'admin', 1, 1, 0, 1)`,
      [adminId, adminHash]
    );
    await execute(`INSERT INTO user_profiles (id, user_id) VALUES (?, ?)`, [uuidv4(), adminId]);
    await execute(`INSERT INTO business_profiles (id, user_id, business_name) VALUES (?, ?, 'Lead Note HQ')`, [uuidv4(), adminId]);
    await execute(`INSERT INTO subscriptions (id, user_id, plan_id, status) VALUES (?, ?, 'plan_free', 'active')`, [uuidv4(), adminId]);

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@linkwell.test',
      password: 'AdminPass123!',
    });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.token;

    // Register normal user
    const regUser = await request(app).post('/api/auth/register').send({
      fullName: 'Regular Member',
      email: userEmail,
      mobile: '+919876540001',
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
    expect(regUser.status).toBe(201);
    userToken = regUser.body.token;
    userId = regUser.body.user.id;

    // Register reporter user
    const regReporter = await request(app).post('/api/auth/register').send({
      fullName: 'Reporter User',
      email: 'reporter@linkwell.test',
      mobile: '+919876540002',
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
    expect(regReporter.status).toBe(201);
    reporterToken = regReporter.body.token;
  });

  it('blocks non-admin users with 403 on admin routes', async () => {
    const r1 = await request(app).get('/api/admin/overview').set('Authorization', `Bearer ${userToken}`);
    expect(r1.status).toBe(403);

    const r2 = await request(app).get('/api/admin/users').set('Authorization', `Bearer ${userToken}`);
    expect(r2.status).toBe(403);

    const r3 = await request(app).get('/api/admin/complaints').set('Authorization', `Bearer ${userToken}`);
    expect(r3.status).toBe(403);
  });

  it('blocks admin from suspending their own account', async () => {
    const res = await request(app)
      .post(`/api/admin/users/${adminId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Testing self suspend' });
    expect(res.status).toBe(400);
  });

  it('suspends user with reason, blocks login, and auto-reactivates after expiry', async () => {
    const suspendRes = await request(app)
      .post(`/api/admin/users/${userId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Repeated spam reports', until: new Date(Date.now() + 86400_000).toISOString() });
    expect(suspendRes.status).toBe(200);

    const loginBlocked = await request(app).post('/api/auth/login').send({
      email: userEmail,
      password: 'Password123!',
    });
    expect(loginBlocked.status).toBe(403);
    expect(String(loginBlocked.body.error)).toContain('Repeated spam reports');

    // Expire suspension manually and verify auto-reactivation on login
    await execute(`UPDATE users SET suspended_until = ? WHERE id = ?`, [
      new Date(Date.now() - 60_000).toISOString(),
      userId,
    ]);
    const loginOk = await request(app).post('/api/auth/login').send({
      email: userEmail,
      password: 'Password123!',
    });
    expect(loginOk.status).toBe(200);
    expect(loginOk.body.token).toBeTruthy();
  });

  it('rejects wrong mime type and oversize logo uploads', async () => {
    const badMime = await request(app)
      .post('/api/admin/uploads/logo')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('logo', Buffer.from('not an image'), { filename: 'evil.txt', contentType: 'text/plain' });
    expect(badMime.status).toBe(400);

    const tooBig = Buffer.alloc(1 * 1024 * 1024 + 50, 1);
    const bigRes = await request(app)
      .post('/api/admin/uploads/logo')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('logo', tooBig, { filename: 'huge.png', contentType: 'image/png' });
    expect(bigRes.status).toBe(400);
  });

  it('requires matching confirmEmail for soft-delete and blocks when open complaint exists', async () => {
    // Submit a complaint against user
    const reportRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({
        reportedUserId: userId,
        reason: 'spam',
        description: 'Sending unsolicited links repeatedly.',
      });
    expect(reportRes.status).toBe(201);
    const complaintId = reportRes.body.complaintId;

    // Duplicate open complaint blocked
    const dupRes = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${reporterToken}`)
      .send({
        reportedUserId: userId,
        reason: 'spam',
        description: 'Another duplicate report.',
      });
    expect(dupRes.status).toBe(409);

    // Wrong confirmEmail rejected
    const badDel = await request(app)
      .delete(`/api/admin/users/${userId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ confirmEmail: 'wrong@example.com' });
    expect(badDel.status).toBe(400);

    // Matching email still blocked while open complaint exists
    const openDel = await request(app)
      .delete(`/api/admin/users/${userId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ confirmEmail: userEmail });
    expect(openDel.status).toBe(409);

    // Dismiss complaint then soft-delete succeeds
    const dismissRes = await request(app)
      .patch(`/api/admin/complaints/${complaintId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'dismiss', admin_note: 'Reviewed' });
    expect(dismissRes.status).toBe(200);

    const goodDel = await request(app)
      .delete(`/api/admin/users/${userId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ confirmEmail: userEmail });
    expect(goodDel.status).toBe(200);
  });

  it('serves signup stats, organizations, and full user detail to admin', async () => {
    const signups = await request(app)
      .get('/api/admin/stats/signups?months=6')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(signups.status).toBe(200);
    expect(signups.body.series.length).toBe(6);

    const orgs = await request(app)
      .get('/api/admin/organizations?page=1&limit=10')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(orgs.status).toBe(200);
    expect(Array.isArray(orgs.body.organizations)).toBe(true);

    const detail = await request(app)
      .get(`/api/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.user.password_hash).toBeUndefined();
  });
});
