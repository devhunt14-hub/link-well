const BASE_URL = '/api';

export function getToken(): string | null {
  return localStorage.getItem('linkwell_token');
}

export function setToken(token: string | null) {
  if (token) {
    localStorage.setItem('linkwell_token', token);
  } else {
    localStorage.removeItem('linkwell_token');
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: any;
  constructor(message: string, status: number, code?: string, data?: any) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let errData: any = {};
    let fallbackText = '';
    if (contentType.includes('application/json')) {
      errData = await res.json().catch(() => ({}));
    } else {
      fallbackText = (await res.text().catch(() => '')).replace(/<[^>]+>/g, ' ').trim().slice(0, 180);
    }
    throw new ApiError(
      errData.error || fallbackText || `Request failed (${res.status})`,
      res.status,
      errData.code,
      errData
    );
  }

  if (contentType.includes('application/json')) {
    return res.json() as Promise<T>;
  }
  return res as unknown as T;
}

export async function downloadWithAuth(path: string, fallbackFilename: string): Promise<void> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    headers,
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackFilename;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
