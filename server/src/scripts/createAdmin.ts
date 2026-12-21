import 'dotenv/config';
import { v4 as uuidv4 } from 'uuid';
import { initializeDatabase } from '../db/schema.js';
import { execute, queryOne } from '../db/client.js';
import { hashPassword } from '../utils/crypto.js';
import { provisionUserDefaults } from '../routes/auth.js';

async function main() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  const password = process.env.ADMIN_PASSWORD || '';
  const fullName = process.env.ADMIN_NAME || 'Platform Admin';

  if (!email || !password || password.length < 8) {
    console.error('Usage: ADMIN_EMAIL=you@domain.com ADMIN_PASSWORD=StrongPassword! [ADMIN_USERNAME=admin] [ADMIN_NAME="Platform Admin"] npx tsx src/scripts/createAdmin.ts');
    process.exit(1);
  }

  await initializeDatabase();

  const existing = await queryOne<{ id: string }>(
    `SELECT id FROM users WHERE lower(email) = ? OR lower(username) = ?`,
    [email, username]
  );
  const hash = await hashPassword(password);

  if (existing) {
    await execute(
      `UPDATE users SET role = 'admin', is_verified = 1, is_active = 1, is_suspended = 0, password_hash = ?, updated_at = datetime('now') WHERE id = ?`,
      [hash, existing.id]
    );
    await provisionUserDefaults(existing.id, fullName, email);
    console.log(`Updated existing user (${existing.id}) as verified admin: ${email} / @${username}`);
    return;
  }

  const id = uuidv4();
  const userCode = `LW-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
  await execute(
    `INSERT INTO users (id, full_name, email, username, user_code, password_hash, role, is_verified, is_active, is_suspended, onboarding_completed)
     VALUES (?, ?, ?, ?, ?, ?, 'admin', 1, 1, 0, 1)`,
    [id, fullName, email, username, userCode, hash]
  );
  await provisionUserDefaults(id, fullName, email);
  console.log(`Created admin user (${id}): ${email} / @${username}`);
}

main().catch((err) => {
  console.error('Failed to create admin user:', err);
  process.exit(1);
});
