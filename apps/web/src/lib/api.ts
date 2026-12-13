export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

const SESSION_KEY = 'hasp-organiser-session';
const STAFF_KEY = 'hasp-staff-token';
const ATTENDEE_KEY = 'hasp-attendee-identifier';

export function getSavedSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(SESSION_KEY);
}

export function saveSessionToken(token: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SESSION_KEY, token);
}

export function clearSessionToken(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(SESSION_KEY);
}

export function getSavedStaffToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(STAFF_KEY);
}

export function saveStaffToken(token: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STAFF_KEY, token);
}

export function getSavedAttendeeIdentifier(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(ATTENDEE_KEY) ?? '';
}

export function saveAttendeeIdentifier(identifier: string): void {
  if (typeof window === 'undefined') return;
  const cleaned = identifier.trim();
  if (cleaned) {
    window.localStorage.setItem(ATTENDEE_KEY, cleaned);
  }
}

export function formatShannonsAsCkb(shannons: string | number | bigint): string {
  return formatAssetAmount(shannons, 'CKB');
}

export function formatAssetAmount(
  raw: string | number | bigint,
  asset: string = 'CKB',
): string {
  const norm = asset.toUpperCase();
  const v = BigInt(raw || 0);
  const whole = v / 100_000_000n;
  const rem = v % 100_000_000n;
  const numeric =
    rem === 0n
      ? `${whole}`
      : `${whole}.${rem.toString().padStart(8, '0').replace(/0+$/, '')}`;
  if (norm === 'HUSD') return `${numeric} HUSD`;
  if (norm === 'RUSD') return `$${numeric} RUSD`;
  return `${numeric} CKB`;
}

export function formatDateRange(startsAt: string, endsAt?: string): string {
  const start = new Date(startsAt);
  const datePart = start.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const timePart = start.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (!endsAt) return `${datePart} · ${timePart}`;
  const endPart = new Date(endsAt).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} · ${timePart}–${endPart}`;
}

export function shortHash(hash: string | null | undefined, head = 8, tail = 6): string {
  if (!hash) return '—';
  if (hash.length <= head + tail + 3) return hash;
  return `${hash.slice(0, head)}…${hash.slice(-tail)}`;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const session = getSavedSessionToken();
  const staffToken = getSavedStaffToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(session ? { 'x-hasp-session': session } : {}),
    ...(staffToken ? { 'x-hasp-staff-token': staffToken } : {}),
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers,
    cache: 'no-store',
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    if (!res.ok) throw new Error(text || `HTTP ${res.status}`);
    return text as unknown as T;
  }

  if (!res.ok) {
    throw new Error(
      typeof data.error === 'string'
        ? data.error
        : data.error
          ? JSON.stringify(data.error)
          : `HTTP ${res.status}`,
    );
  }
  return data as T;
}
