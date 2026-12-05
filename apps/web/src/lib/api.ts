export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000';

const SESSION_KEY = 'hasp-organiser-session';
const STAFF_KEY = 'hasp-staff-token';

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

export function formatShannonsAsCkb(shannons: string | number | bigint): string {
  const v = BigInt(shannons);
  const whole = v / 100_000_000n;
  const rem = v % 100_000_000n;
  if (rem === 0n) return `${whole} CKB`;
  return `${whole}.${rem.toString().padStart(8, '0').replace(/0+$/, '')} CKB`;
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
    headers,
    cache: 'no-store',
  });
  const data = await res.json();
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
