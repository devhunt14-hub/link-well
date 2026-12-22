import { createClient as createHttpClient, type Client, type InValue } from '@libsql/client/http';
import { env } from '../config/env.js';

let client: Client | null = null;

export function getDb(): Client {
  if (client) return client;

  if (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN) {
    throw new Error('Missing TURSO_DATABASE_URL or TURSO_AUTH_TOKEN environment variables.');
  }

  const httpUrl = env.TURSO_DATABASE_URL.replace(/^libsql:\/\//, 'https://');
  client = createHttpClient({
    url: httpUrl,
    authToken: env.TURSO_AUTH_TOKEN,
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

export async function batchWrite(statements: Array<{ sql: string; args?: InValue[] }>) {
  if (statements.length === 0) return [];
  const db = getDb();
  return db.batch(
    statements.map((s) => ({ sql: s.sql, args: s.args ?? [] })),
    'write'
  );
}
