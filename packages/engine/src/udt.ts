export interface UdtScriptConfig {
  code_hash: `0x${string}`;
  hash_type: 'data' | 'type' | 'data1' | 'data2';
  args: `0x${string}`;
}

export type SupportedAsset = 'CKB' | 'HUSD' | 'SUSD' | 'RUSD';

/**
 * Hasp Pudge testnet simulated stablecoin (`HUSD`, 8 decimals) minted via Nervos xUDT (`docs.nervos.org/docs/dapp/create-token`).
 * Minted on-chain in tx `0x6cec1c918ea28a8e4500b7bce50582b9fb968253f64e521b2bc34e585045951e`.
 */
export const TESTNET_HUSD_UDT_SCRIPT: UdtScriptConfig = {
  code_hash: '0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb',
  hash_type: 'type',
  args: '0x28986647160d6398e3e7c064ae381f78b96178ff479c9510088dcca15bc8111300000000',
};

/**
 * Legacy Pudge testnet RUSD UDT script matching `infra/configs/*.yml` (`ENG-16` / Spike S9).
 */
export const TESTNET_RUSD_UDT_SCRIPT: UdtScriptConfig = {
  code_hash: '0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a',
  hash_type: 'type',
  args: '0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b',
};

// https://susd.truthixify.dev/api/token.json · Pudge xUDT, eight decimals.
export const TESTNET_SUSD_UDT_SCRIPT: UdtScriptConfig = {
  code_hash: '0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb',
  hash_type: 'type',
  args: '0x6ff0537e5c2510e58ecf8c82766d42e8ff281c993a90189b85178ba6ee19cdc000000000',
};

/** Return the Fiber UDT type script for token assets (`HUSD` / `RUSD`), or `undefined` for native `CKB`. */
export function getUdtScriptForAsset(asset: string | null | undefined): UdtScriptConfig | undefined {
  const norm = (asset ?? 'CKB').toUpperCase();
  if (norm === 'HUSD') return TESTNET_HUSD_UDT_SCRIPT;
  if (norm === 'SUSD') return TESTNET_SUSD_UDT_SCRIPT;
  if (norm === 'RUSD') return TESTNET_RUSD_UDT_SCRIPT;
  if (norm !== 'CKB') throw new RangeError('Unsupported deposit asset');
  return undefined;
}

/** Parse decimal deposit string into raw 8-decimal base units (`CKB` shannons, `HUSD`, or `RUSD` units). */
export function parseAssetAmount(input: number | string, _asset: SupportedAsset | string = 'CKB'): bigint {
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

/** Format raw 8-decimal units cleanly for UI display (`CKB`, `HUSD`, or `RUSD`). */
export function formatAssetAmount(raw: string | bigint, asset: SupportedAsset | string = 'CKB'): string {
  const val = typeof raw === 'bigint' ? raw : BigInt(raw || '0');
  const whole = val / 100_000_000n;
  const rem = (val % 100_000_000n).toString().padStart(8, '0').replace(/0+$/, '');
  const numeric = rem ? `${whole}.${rem}` : `${whole}`;
  const norm = asset.toUpperCase();
  if (norm === 'SUSD') return `${numeric} SUSD`;
  if (norm === 'HUSD') return `$${numeric} HUSD`;
  if (norm === 'RUSD') return `$${numeric} RUSD`;
  return `${numeric} CKB`;
}
