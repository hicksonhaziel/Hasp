export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000';

export function formatShannonsAsCkb(shannons: string | number | bigint): string {
  const v = BigInt(shannons);
  const whole = v / 100_000_000n;
  const rem = v % 100_000_000n;
  if (rem === 0n) return `${whole} CKB`;
  return `${whole}.${rem.toString().padStart(8, '0').replace(/0+$/, '')} CKB`;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error ? JSON.stringify(data.error) : `HTTP ${res.status}`);
  }
  return data as T;
}
