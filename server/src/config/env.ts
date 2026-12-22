import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

if (!process.env.VERCEL) {
  const baseDir = import.meta.url ? path.dirname(fileURLToPath(import.meta.url)) : process.cwd();
  dotenv.config({ path: path.resolve(baseDir, '../../../.env') });
  dotenv.config();
}

const vercelOrigin = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '';

export const env = {
  PORT: Number(process.env.PORT || 5000),
  NODE_ENV: process.env.NODE_ENV || 'development',
  CLIENT_URL: process.env.CLIENT_URL || vercelOrigin || 'http://localhost:5173',
  JWT_SECRET: process.env.JWT_SECRET || 'linkwell-dev-secret-change-in-prod',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL || '',
  TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN || '',
  LOCAL_DB_URL: process.env.LOCAL_DB_URL || 'file:./data/linkwell.db',
  RESEND_API_KEY: process.env.RESEND_API_KEY || '',
  EMAIL_FROM: process.env.EMAIL_FROM || 'LeadNote <noreply@leadnote.app>',
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: (process.env.SMTP_PASS || '').replace(/\s+/g, ''),
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || '',
  OPENAI_MODEL: process.env.OPENAI_MODEL || 'gpt-4o-mini',
};
