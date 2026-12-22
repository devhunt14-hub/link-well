export interface QuotationFromDetails {
  from_name: string;
  from_business: string;
  from_phone: string;
  from_email: string;
  from_address: string;
  from_gstin: string;
}

export const EMPTY_FROM_DETAILS: QuotationFromDetails = {
  from_name: '',
  from_business: '',
  from_phone: '',
  from_email: '',
  from_address: '',
  from_gstin: '',
};

function storageKey(userId?: string): string {
  return `leadnote_quotation_from_defaults_${userId || 'default'}`;
}

export function loadSavedFromDetails(userId?: string): QuotationFromDetails {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return { ...EMPTY_FROM_DETAILS };
    const parsed = JSON.parse(raw);
    return {
      from_name: String(parsed?.from_name || ''),
      from_business: String(parsed?.from_business || ''),
      from_phone: String(parsed?.from_phone || ''),
      from_email: String(parsed?.from_email || ''),
      from_address: String(parsed?.from_address || ''),
      from_gstin: String(parsed?.from_gstin || ''),
    };
  } catch {
    return { ...EMPTY_FROM_DETAILS };
  }
}

export function saveFromDetails(details: QuotationFromDetails, userId?: string): void {
  try {
    const clean: QuotationFromDetails = {
      from_name: (details.from_name || '').trim(),
      from_business: (details.from_business || '').trim(),
      from_phone: (details.from_phone || '').trim(),
      from_email: (details.from_email || '').trim(),
      from_address: (details.from_address || '').trim(),
      from_gstin: (details.from_gstin || '').trim(),
    };
    localStorage.setItem(storageKey(userId), JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

export function formatFromDetails(details: QuotationFromDetails): string {
  return [
    details.from_name,
    details.from_business,
    details.from_address,
    [details.from_phone, details.from_email].filter(Boolean).join(' | '),
    details.from_gstin ? `GSTIN: ${details.from_gstin}` : '',
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n');
}
