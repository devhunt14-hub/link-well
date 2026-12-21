import { Router, Request, Response } from 'express';
import { execute, queryAll } from '../db/client.js';

export const DEFAULT_SITE_CONFIG: Record<string, string> = {
  app_name: 'Lead Note',
  app_subtitle: 'CRM & NETWORK',
  tagline: 'Every Connection Counts. Every Opportunity Matters.',
  short_tagline: 'Every Connection Counts.',
  app_logo_url: '/leadnote-logo.jpg',
  partner_name: '',
  partner_logo_url: '',
  hero_badge: 'Smart Networking, CRM, Meeting Alarms & Billing',
  hero_title_line1: 'Every Connection Counts.',
  hero_title_line2: 'Every Opportunity Matters.',
  hero_subtitle:
    'Never lose a contact, forget a meeting, or miss a deal. Connect via QR codes, get clock-style ringing meeting alarms, manage leads, and send GST quotations & invoices from one mobile-first platform.',
  hero_cta_primary: 'Start Networking Free',
  hero_cta_secondary: 'Sign In to Workspace',
  login_badge: 'LOG INTO LEAD NOTE',
  login_headline: 'Welcome',
  register_headline: 'Create your account',
  support_email: 'support@leadnote.app',
  support_hours: 'Monday â€“ Saturday, 9:00 AM â€“ 7:00 PM IST',
  about_title: 'About Lead Note',
  about_subtitle: 'Every Connection Counts. Every Opportunity Matters.',
  about_body:
    'Lead Note unifies professional networking, QR digital cards, smart clock-style meeting alarms, CRM pipelines, GST quotations, and invoice management into one mobile-first SaaS platform.',
  features_title: 'Platform Features',
  features_subtitle: 'Built for Founders, Sales Teams & Networkers',
  features_body:
    'â€¢ Smart Contact Management with Duplicate Detection & OCR Card Scanner\nâ€¢ QR Connect & Event Networking Analytics\nâ€¢ Clock-Style Meeting Alarms with Snooze & Multi-Device Sync\nâ€¢ Kanban Lead Pipeline, Quotations with Revisions, & Invoice Payment Tracking',
  privacy_title: 'Privacy Policy',
  privacy_subtitle: 'Your networking records belong strictly to you',
  privacy_body:
    'Lead Note enforces strict multi-tenant user isolation. Private contact notes, leads, quotations, and invoices are never shared with other users. Public QR profiles only display fields you explicitly enable in Privacy Settings.',
  terms_title: 'Terms & Conditions',
  terms_subtitle: 'Lead Note SaaS Terms of Service',
  terms_body:
    'By using Lead Note, you agree to use the platform for legitimate business networking, CRM, and invoicing purposes.',
  footer_text: 'Â© 2026 Lead Note. All rights reserved.',
  primary_color: '#1d4ed8',
};

let ensuredTable = false;

export async function ensureSiteSettingsTable() {
  if (ensuredTable) return;
  await execute(`
    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  ensuredTable = true;
}

export async function getSiteConfig(): Promise<Record<string, string>> {
  await ensureSiteSettingsTable();
  const rows = await queryAll<{ key: string; value: string }>(`SELECT key, value FROM site_settings`);
  const merged: Record<string, string> = { ...DEFAULT_SITE_CONFIG };
  for (const row of rows) {
    merged[row.key] = row.value;
  }
  return merged;
}

const router = Router();

router.get('/', async (_req: Request, res: Response) => {
  const config = await getSiteConfig();
  res.json({ config });
});

export default router;
