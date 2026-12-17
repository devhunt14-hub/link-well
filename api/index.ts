import { createApp } from '../server/src/app.js';
import { initializeDatabase } from '../server/src/db/schema.js';

const app = createApp();
let dbReady: Promise<void> | null = null;

export default async function handler(req: any, res: any) {
  if (!dbReady) {
    dbReady = initializeDatabase();
  }
  await dbReady;
  return app(req, res);
}
