import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { env } from './config/env.js';
import { initializeDatabase } from './db/schema.js';

import authRoutes from './routes/auth.js';
import onboardingRoutes from './routes/onboarding.js';
import contactsRoutes from './routes/contacts.js';
import eventsRoutes from './routes/events.js';
import qrRoutes from './routes/qr.js';
import networkRoutes from './routes/network.js';
import meetingsRoutes from './routes/meetings.js';
import alarmsRoutes from './routes/alarms.js';
import followupsRoutes from './routes/followups.js';
import leadsRoutes from './routes/leads.js';
import crmRoutes from './routes/crm.js';
import productsRoutes from './routes/products.js';
import quotationsRoutes from './routes/quotations.js';
import invoicesRoutes from './routes/invoices.js';
import dashboardRoutes from './routes/dashboard.js';
import aiRoutes from './routes/ai.js';
import settingsRoutes from './routes/settings.js';
import adminRoutes from './routes/admin.js';
import siteConfigRoutes from './routes/siteConfig.js';
import complaintsRoutes from './routes/complaints.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
  }));
  const allowedOrigins = Array.from(
    new Set([env.CLIENT_URL, 'https://linkwell-six.vercel.app'].filter(Boolean))
  );
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '15mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'Lead Note API', timestamp: new Date().toISOString() });
  });

  // Ensure database schema is initialized before any API route runs (crucial for serverless cold starts)
  let dbInitPromise: Promise<void> | null = null;
  app.use('/api', async (_req, _res, next) => {
    try {
      if (!dbInitPromise) {
        dbInitPromise = initializeDatabase().catch((err) => {
          dbInitPromise = null;
          throw err;
        });
      }
      await dbInitPromise;
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/onboarding', onboardingRoutes);
  app.use('/api/contacts', contactsRoutes);
  app.use('/api/events', eventsRoutes);
  app.use('/api/qr', qrRoutes);
  app.use('/api/network', networkRoutes);
  app.use('/api/meetings', meetingsRoutes);
  app.use('/api/alarms', alarmsRoutes);
  app.use('/api/followups', followupsRoutes);
  app.use('/api/leads', leadsRoutes);
  app.use('/api/crm', crmRoutes);
  app.use('/api/products', productsRoutes);
  app.use('/api/quotations', quotationsRoutes);
  app.use('/api/invoices', invoicesRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/site-config', siteConfigRoutes);
  app.use('/api/complaints', complaintsRoutes);

  // Global JSON error handler so errors never fall back to HTML 500
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled API error:', err);
    res.status(err?.status || 500).json({ error: err?.message || 'Internal server error' });
  });

  // Serve uploaded chat media & avatars (use /tmp on Vercel serverless)
  const baseDir = import.meta.url ? path.dirname(fileURLToPath(import.meta.url)) : process.cwd();
  const uploadsDir = process.env.VERCEL
    ? '/tmp/uploads'
    : path.resolve(baseDir, '../uploads');
  try {
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
  } catch {}
  app.use('/uploads', express.static(uploadsDir));

  // Serve built React website (client/dist) if present (local unified mode)
  if (!process.env.VERCEL) {
    const clientDist = path.resolve(baseDir, '../../client/dist');
    if (fs.existsSync(clientDist)) {
      app.use(express.static(clientDist));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
          return next();
        }
        res.sendFile(path.join(clientDist, 'index.html'));
      });
    }
  }

  return app;
}
