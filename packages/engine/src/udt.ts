export interface UdtScriptConfig {
  code_hash: `0x${string}`;
  hash_type: 'data' | 'type' | 'data1' | 'data2';
  args: `0x${string}`;
}

/**
 * Pudge testnet RUSD UDT script matching `infra/configs/*.yml` (`ENG-16` / Spike S9).
 */
export const TESTNET_RUSD_UDT_SCRIPT: UdtScriptConfig = {
  code_hash: '0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a',
  hash_type: 'type',
  args: '0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b',
};

/** Parse decimal deposit string into raw 8-decimal base units (`CKB` shannons or `RUSD` base units). */
export function parseAssetAmount(input: number | string, _asset: 'CKB' | 'RUSD' = 'CKB'): bigint {
  const str = String(input).trim();
  if (!/^\d+(\.\d+)?$/.test(str)) {
    throw new RangeError(`Invalid amount: ${input}`);
  }
  const [whole, frac = ''] = str.split('.');
  if (frac.length > 8) {
    throw new RangeError(`Precision exceeds 8 decimal places: ${input}`);
  }
  const padded = frac.padEnd(8, '0');
  return BigInt(whole) * 100_000_000n + BigInt(padded);
}

/** Format raw 8-decimal units cleanly for UI display (`CKB` or `RUSD`). */
export function formatAssetAmount(raw: string | bigint, asset: 'CKB' | 'RUSD' = 'CKB'): string {
  const val = typeof raw === 'bigint' ? raw : BigInt(raw || '0');
  const whole = val / 100_000_000n;
  const rem = (val % 100_000_000n).toString().padStart(8, '0').replace(/0+$/, '');
  const numeric = rem ? `${whole}.${rem}` : `${whole}`;
  return asset === 'RUSD' ? `$${numeric} RUSD` : `${numeric} CKB`;
}
