import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface SiteConfig {
  app_name: string;
  app_subtitle: string;
  tagline: string;
  short_tagline: string;
  app_logo_url: string;
  partner_name: string;
  partner_logo_url: string;
  hero_badge: string;
  hero_title_line1: string;
  hero_title_line2: string;
  hero_subtitle: string;
  hero_cta_primary: string;
  hero_cta_secondary: string;
  login_badge: string;
  login_headline: string;
  register_headline: string;
  support_email: string;
  support_hours: string;
  about_title: string;
  about_subtitle: string;
  about_body: string;
  features_title: string;
  features_subtitle: string;
  features_body: string;
  privacy_title: string;
  privacy_subtitle: string;
  privacy_body: string;
  terms_title: string;
  terms_subtitle: string;
  terms_body: string;
  footer_text: string;
  primary_color: string;
  [key: string]: string;
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  app_name: 'LinkWell',
  app_subtitle: 'CRM & NETWORK',
  tagline: 'Every Connection Counts. Every Opportunity Matters.',
  short_tagline: 'Every Connection Counts.',
  app_logo_url: '',
  partner_name: 'Techkey Monk',
  partner_logo_url: '/techkey-monk-logo.png',
  hero_badge: 'Smart Networking, CRM, Meeting Alarms & Billing',
  hero_title_line1: 'Every Connection Counts.',
  hero_title_line2: 'Every Opportunity Matters.',
  hero_subtitle:
    'Never lose a contact, forget a meeting, or miss a deal. Connect via QR codes, get clock-style ringing meeting alarms, manage leads, and send GST quotations & invoices from one mobile-first platform.',
  hero_cta_primary: 'Start Networking Free',
  hero_cta_secondary: 'Sign In to Workspace',
  login_badge: 'LOG INTO LINKWELL',
  login_headline: 'Welcome Back',
  register_headline: 'Create your account',
  support_email: 'support@linkwell.app',
  support_hours: 'Monday – Saturday, 9:00 AM – 7:00 PM IST',
  about_title: 'About LinkWell',
  about_subtitle: 'Every Connection Counts. Every Opportunity Matters.',
  about_body:
    'LinkWell unifies professional networking, QR digital cards, smart clock-style meeting alarms, CRM pipelines, GST quotations, and invoice management into one mobile-first SaaS platform.',
  features_title: 'Platform Features',
  features_subtitle: 'Built for Founders, Sales Teams & Networkers',
  features_body:
    '• Smart Contact Management with Duplicate Detection & OCR Card Scanner\n• QR Connect & Event Networking Analytics\n• Clock-Style Meeting Alarms with Snooze & Multi-Device Sync\n• Kanban Lead Pipeline, Quotations with Revisions, & Invoice Payment Tracking',
  privacy_title: 'Privacy Policy',
  privacy_subtitle: 'Your networking records belong strictly to you',
  privacy_body:
    'LinkWell enforces strict multi-tenant user isolation. Private contact notes, leads, quotations, and invoices are never shared with other users. Public QR profiles only display fields you explicitly enable in Privacy Settings.',
  terms_title: 'Terms & Conditions',
  terms_subtitle: 'LinkWell SaaS Terms of Service',
  terms_body:
    'By using LinkWell, you agree to use the platform for legitimate business networking, CRM, and invoicing purposes.',
  footer_text: '© 2026 LinkWell. All rights reserved.',
  primary_color: '#1d4ed8',
};

export function useSiteConfig(): SiteConfig {
  const { data } = useQuery({
    queryKey: ['site-config'],
    queryFn: () => api<{ config: SiteConfig }>('/site-config'),
    staleTime: 5 * 60_000,
    refetchInterval: 120_000,
  });

  return {
    ...DEFAULT_SITE_CONFIG,
    ...(data?.config || {}),
  };
}

export function BrandLogo({
  config,
  size = 'md',
  className = '',
}: {
  config: SiteConfig;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const dim =
    size === 'xl'
      ? 'h-16 w-16 rounded-2xl text-2xl'
      : size === 'lg'
      ? 'h-10 w-10 rounded-xl text-xl'
      : size === 'sm'
      ? 'h-7 w-7 rounded-lg text-xs'
      : 'h-8 w-8 rounded-xl text-sm';

  if (config.app_logo_url) {
    return (
      <img
        src={config.app_logo_url}
        alt={config.app_name}
        className={`${dim} object-cover shrink-0 border border-slate-200 bg-white ${className}`}
      />
    );
  }

  return (
    <div
      style={{ backgroundColor: config.primary_color || '#1d4ed8' }}
      className={`${dim} text-white flex items-center justify-center font-extrabold shrink-0 border-2 border-red-600 ${className}`}
    >
      {config.app_name?.charAt(0)?.toUpperCase() || 'L'}
    </div>
  );
}
