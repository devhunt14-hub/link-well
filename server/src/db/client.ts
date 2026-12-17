import { createClient, Client, InValue } from '@libsql/client';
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
  let url = useTurso ? env.TURSO_DATABASE_URL : env.LOCAL_DB_URL;

  if (!useTurso && url.startsWith('file:')) {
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

  client = createClient({
    url,
    authToken: useTurso ? env.TURSO_AUTH_TOKEN : undefined,
  });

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
