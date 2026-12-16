export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL === 'same-origin' ? '' : process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

const SESSION_KEY = 'hasp-organiser-session';
const STAFF_KEY = 'hasp-staff-token';
export function clearSessionToken(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(SESSION_KEY);
}

export function getSavedStaffToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage.getItem(STAFF_KEY);
}

export function saveStaffToken(token: string): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(STAFF_KEY);
  window.sessionStorage.setItem(STAFF_KEY, token);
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
  if (norm === 'SUSD') return numeric+' SUSD';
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

export class AccessError extends Error {
  constructor(readonly status:401|403) {
    super(status===401?'Sign in to continue.':'This account does not have access.');
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    ...(init?.body ? {'Content-Type': 'application/json'} : {}),
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers,
    cache: 'no-store',
  });

  if ((!init?.method || init.method==='GET') && (res.status===401 || res.status===403)) {
    throw new AccessError(res.status);
  }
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

export function clearStaffToken() {
  window.sessionStorage.removeItem(STAFF_KEY);
}
