import { createClient as createHttpClient, type Client, type InValue } from '@libsql/client/http';
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { env } from '../config/env.js';

let client: Client | null = null;

export function getDb(): Client {
  if (client) return client;

  const useTurso = Boolean(env.TURSO_DATABASE_URL && env.TURSO_AUTH_TOKEN);
  if (process.env.VERCEL && !useTurso) {
    throw new Error('Missing TURSO_DATABASE_URL or TURSO_AUTH_TOKEN in Vercel Environment Variables.');
  }

  if (useTurso) {
    const httpUrl = env.TURSO_DATABASE_URL.replace(/^libsql:\/\//, 'https://');
    client = createHttpClient({
      url: httpUrl,
      authToken: env.TURSO_AUTH_TOKEN,
    });
    return client;
  }

  // Local SQLite file fallback for development/testing only (never runs on Vercel)
  let url = env.LOCAL_DB_URL;
  if (url.startsWith('file:')) {
    const filePath = url.replace(/^file:/, '');
    const resolved = path.isAbsolute(filePath)
      ? filePath
      : path.resolve(process.cwd(), filePath);
    const dir = path.dirname(resolved);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    url = `file:${resolved.replace(/\\/g, '/')}`;
  }

  const require = createRequire(import.meta.url || path.resolve(process.cwd(), 'package.json'));
  const { createClient: createLocalClient } = require('@libsql/client') as typeof import('@libsql/client');
  client = createLocalClient({ url });
  return client;
}

export function resetDbClientForTests(customClient: Client) {
  client = customClient;
}

export async function queryAll<T = Record<string, unknown>>(
  sql: string,
  args: InValue[] = []
): Promise<T[]> {
  const db = getDb();
  const res = await db.execute({ sql, args });
  return res.rows as unknown as T[];
}

export async function queryOne<T = Record<string, unknown>>(
  sql: string,
  args: InValue[] = []
): Promise<T | null> {
  const rows = await queryAll<T>(sql, args);
  return rows[0] ?? null;
}

export async function execute(sql: string, args: InValue[] = []) {
  const db = getDb();
  return db.execute({ sql, args });
}
