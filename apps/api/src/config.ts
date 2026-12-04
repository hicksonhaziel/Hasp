import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

export interface ApiConfig {
  port: number;
  host: string;
  databaseUrl: string;
  hubRpcUrl: string;
  organiserRpcUrl: string;
  attendeeSandboxRpcUrl: string;
  preimageMasterKeyHex: string;
  checkinHmacSecret: string;
  evidenceFilePath: string;
  provenMinHoldDeltaMs: number;
  provenMaxHoldDeltaMs: number;
  safetyMarginMs: number;
  enableRefundFallback: boolean;
}

let cachedDevKey: string | null = null;
function getPreimageMasterKey(): string {
  const fromEnv = process.env.HASP_PREIMAGE_KEY_HEX?.trim();
  if (fromEnv) return fromEnv;
  if (!cachedDevKey) {
    // Ephemeral dev key only if unset; staging/prod must supply HASP_PREIMAGE_KEY_HEX
    cachedDevKey = randomBytes(32).toString('hex');
  }
  return cachedDevKey;
}

let cachedHmacSecret: string | null = null;
function getCheckinHmacSecret(): string {
  const fromEnv = process.env.HASP_CHECKIN_HMAC_SECRET?.trim();
  if (fromEnv) return fromEnv;
  if (!cachedHmacSecret) {
    cachedHmacSecret = randomBytes(32).toString('hex');
  }
  return cachedHmacSecret;
}

export function loadConfig(): ApiConfig {
  return {
    port: Number(process.env.PORT ?? 4000),
    host: process.env.HOST ?? '127.0.0.1',
    databaseUrl:
      process.env.DATABASE_URL ?? 'postgresql://hasp:hasp_dev@127.0.0.1:5433/hasp',
    hubRpcUrl: process.env.FIBER_HUB_RPC_URL ?? 'http://127.0.0.1:8227',
    organiserRpcUrl: process.env.FIBER_ORGANISER_RPC_URL ?? 'http://127.0.0.1:8327',
    attendeeSandboxRpcUrl:
      process.env.FIBER_ATTENDEE_RPC_URL ?? 'http://127.0.0.1:8427',
    preimageMasterKeyHex: getPreimageMasterKey(),
    checkinHmacSecret: getCheckinHmacSecret(),
    evidenceFilePath: resolve(
      process.env.HASP_EVIDENCE_DIR ?? resolve(process.cwd(), 'evidence'),
      'raw/api-rpc.jsonl',
    ),
    // Proven bounds from Spike S3 (ADR-2): 160 min to 7 days safe across multi-hop
    provenMinHoldDeltaMs: 9_600_000,
    provenMaxHoldDeltaMs: 7 * 24 * 3600 * 1000,
    safetyMarginMs: 5 * 60 * 1000,
    enableRefundFallback: process.env.ENABLE_REFUND_FALLBACK === 'true',
  };
}
