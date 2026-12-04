import type { HexString } from './types.js';

const SHANNONS_PER_CKB = 100_000_000n;

/** Convert a non-negative integer or bigint to a 0x-prefixed hex quantity for Fiber JSON-RPC. */
export function toHex(value: number | bigint): HexString {
  const n = typeof value === 'bigint' ? value : BigInt(Math.trunc(value));
  if (n < 0n) {
    throw new RangeError(`Hex quantity must be non-negative, got ${n}`);
  }
  return `0x${n.toString(16)}`;
}

/** Parse a 0x-prefixed hex quantity string into a bigint. */
export function fromHex(hex: string): bigint {
  return BigInt(hex);
}

/** Convert CKB (whole or decimal string/number) into Shannons. */
export function ckbToShannons(ckb: number | string): bigint {
  const str = String(ckb).trim();
  if (!/^\d+(\.\d+)?$/.test(str)) {
    throw new RangeError(`Invalid CKB amount: ${ckb}`);
  }
  const [whole, frac = ''] = str.split('.');
  if (frac.length > 8) {
    throw new RangeError(`CKB precision exceeds 8 decimals: ${ckb}`);
  }
  const paddedFrac = frac.padEnd(8, '0');
  return BigInt(whole) * SHANNONS_PER_CKB + BigInt(paddedFrac);
}

/** Format Shannons as a CKB string. */
export function shannonsToCkb(shannons: bigint | string): string {
  const value = typeof shannons === 'bigint' ? shannons : BigInt(shannons);
  const whole = value / SHANNONS_PER_CKB;
  const rem = value % SHANNONS_PER_CKB;
  if (rem === 0n) return whole.toString();
  return `${whole}.${rem.toString().padStart(8, '0').replace(/0+$/, '')}`;
}
