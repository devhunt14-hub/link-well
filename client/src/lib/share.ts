export function getAppBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return '';
}

export async function shareApplication(): Promise<'shared' | 'copied'> {
  const url = `${getAppBaseUrl()}/register`;
  const title = 'Lead Note — Smart Networking & CRM';
  const text =
    'Join me on Lead Note! Manage networking contacts, scan business cards, schedule meetings with smart alarms, and share events.';

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') return 'shared';
    }
  }

  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
  } catch {
    // ignore clipboard failures in restricted webviews
  }
  return 'copied';
}

export function normalizeWhatsAppDigits(phone?: string | null): string {
  let raw = String(phone || '').replace(/\D/g, '');
  if (!raw) return '';
  // Strip leading international 00 prefix (e.g. 00919876543210 -> 919876543210)
  if (raw.startsWith('00')) raw = raw.slice(2);
  // Strip single leading trunk 0 on local 11-digit numbers (e.g. 09876543210 -> 9876543210)
  if (raw.length === 11 && raw.startsWith('0')) raw = raw.slice(1);
  if (raw.length === 10) return `91${raw}`;
  return raw;
}

export function buildMeetingWhatsAppUrl(meeting: {
  contact_name?: string;
  contact_phone?: string;
  business_name?: string;
  purpose?: string;
  meeting_type?: string;
  meeting_date?: string;
  meeting_time?: string;
  duration_minutes?: number;
  location?: string;
  notes?: string;
}): string {
  const lines = [
    `Hello ${meeting.contact_name || 'there'},`,
    '',
    'Your meeting has been scheduled on Lead Note:',
    meeting.purpose ? `- Topic: ${meeting.purpose}` : '',
    meeting.meeting_type ? `- Type: ${meeting.meeting_type}` : '',
    meeting.meeting_date
      ? `- Date & Time: ${meeting.meeting_date}${meeting.meeting_time ? ` at ${meeting.meeting_time}` : ''}${meeting.duration_minutes ? ` (${meeting.duration_minutes} mins)` : ''}`
      : '',
    meeting.location ? `- Location / Link: ${meeting.location}` : '',
    meeting.notes ? `- Notes: ${meeting.notes}` : '',
    '',
    `Connect on Lead Note: ${getAppBaseUrl()}/register`,
  ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));

  const encoded = encodeURIComponent(lines.join('\n'));
  const digits = normalizeWhatsAppDigits(meeting.contact_phone);
  return digits
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function buildContactWhatsAppUrl(
  contact: {
    full_name?: string | null;
    business_name?: string | null;
    phone?: string | null;
    where_we_met?: string | null;
    event_name?: string | null;
  },
  senderName?: string | null
): string {
  const metAt = contact.where_we_met || contact.event_name;
  const lines = [
    `Hi ${contact.full_name || 'there'},`,
    '',
    `Great connecting with you${metAt ? ` at ${metAt}` : ''}${contact.business_name ? ` (${contact.business_name})` : ''}!`,
    senderName ? `- ${senderName}` : '',
    `Connect on Lead Note: ${getAppBaseUrl()}/register`,
  ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));

  const encoded = encodeURIComponent(lines.join('\n'));
  const digits = normalizeWhatsAppDigits(contact.phone);
  return digits
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function normalizeExternalUrl(raw?: string | null): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  return `https://${value}`;
}

export function buildEventWhatsAppUrl(event: {
  id?: string;
  name?: string;
  event_type?: string;
  event_date?: string;
  event_time?: string;
  end_date?: string;
  end_time?: string;
  location?: string;
  organizer?: string;
  description?: string;
  ticket_link?: string;
}): string {
  const eventPath = event.id ? `/events?event=${encodeURIComponent(event.id)}` : '/events';
  const signupUrl = `${getAppBaseUrl()}/register?next=${encodeURIComponent(eventPath)}`;

  const startLabel = [event.event_date, event.event_time].filter(Boolean).join(' at ');
  const endLabel = [event.end_date, event.end_time].filter(Boolean).join(' at ');
  const normalizedTicket = normalizeExternalUrl(event.ticket_link);

  const lines = [
    `You're invited to *${event.name || 'an Event'}*!`,
    event.event_type ? `- Category: ${event.event_type}` : '',
    startLabel ? `- Starts: ${startLabel}` : '',
    endLabel ? `- Ends: ${endLabel}` : '',
    event.location ? `- Location: ${event.location}` : '',
    event.organizer ? `- Organizer: ${event.organizer}` : '',
    event.description ? `- Details: ${event.description}` : '',
    normalizedTicket ? `- Tickets: ${normalizedTicket}` : '',
    '',
    `View event & RSVP on Lead Note (create a free account if you're new):`,
    signupUrl,
  ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));

  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
  'throwawaymail.com',
  'trashmail.com',
  'fakeinbox.com',
  'getnada.com',
  'dispostable.com',
  'maildrop.cc',
  'sharklasers.com',
  'emailondeck.com',
  'mintemail.com',
]);

export function validateOriginalEmail(email: string): string | null {
  const cleaned = email.trim().toLowerCase();
  const re = /^[a-z0-9._%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/;
  const match = cleaned.match(re);
  if (!match) return 'Please enter a valid original email address (e.g. name@gmail.com).';
  const domain = match[1];
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    return 'Disposable or temporary email IDs are not allowed. Please use your original email ID.';
  }
  const tld = domain.split('.').pop() || '';
  if (tld.length < 2 || domain === 'example.com' || domain === 'test.com') {
    return 'Please enter your real, original email ID.';
  }
  return null;
}

export function formatMinutesAsHoursMinutes(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return 'At scheduled time';
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hrs > 0 && mins > 0) return `${hrs} hr ${mins} min before`;
  if (hrs > 0) return `${hrs} hr before`;
  return `${mins} min before`;
}
