import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export interface ApiConfig {
  port: number;
  host: string;
  databaseUrl: string;
  hubRpcUrl: string;
  organiserRpcUrl: string;
  attendeeSandboxRpcUrl: string;
  hubP2pAddr: string;
  organiserP2pAddr: string;
  preimageMasterKeyHex: string;
  checkinHmacSecret: string;
  authSessionSecret: string;
  evidenceFilePath: string;
  provenMinHoldDeltaMs: number;
  provenMaxHoldDeltaMs: number;
  safetyMarginMs: number;
  enableRefundFallback: boolean;
  enableSandboxAuth: boolean;
  enableSandbox: boolean;
  devRoutes: boolean;
  adminKey?: string;
  webhookSecret?: string;
  publicWebUrl: string;
  smtpUrl?: string;
  smtpFrom: string;
  telegramBotToken?: string;
  telegramBotUsername?: string;
  telegramApiBaseUrl: string;
  opsAlertWebhookUrl?: string;
  ckbTestnetRpcUrl: string;
}

function loadLocalEnvFiles(): void {
  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '../../.env'),
  ];
  for (const path of candidates) {
    if (existsSync(path) && typeof process.loadEnvFile === 'function') {
      try {
        process.loadEnvFile(path);
        break;
      } catch {
        // Ignore malformed or unreadable optional local .env
      }
    }
  }
}

let cachedDevKey: string | null = null;
function getPreimageMasterKey(): string {
  const fromEnv = process.env.HASP_PREIMAGE_KEY_HEX?.trim();
  if (fromEnv) return fromEnv;
  if (!cachedDevKey) {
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

let cachedSessionSecret: string | null = null;
function getSessionSecret(): string {
  const fromEnv = process.env.HASP_SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;
  if (!cachedSessionSecret) {
    cachedSessionSecret = randomBytes(32).toString('hex');
  }
  return cachedSessionSecret;
}

export function loadConfig(): ApiConfig {
  loadLocalEnvFiles();
  return {
    port: Number(process.env.PORT ?? 4000),
    host: process.env.HOST ?? '127.0.0.1',
    databaseUrl:
      process.env.DATABASE_URL ?? 'postgresql://hasp:hasp_dev@127.0.0.1:5433/hasp',
    hubRpcUrl: process.env.FIBER_HUB_RPC_URL ?? 'http://127.0.0.1:8227',
    organiserRpcUrl: process.env.FIBER_ORGANISER_RPC_URL ?? 'http://127.0.0.1:8327',
    attendeeSandboxRpcUrl:
      process.env.FIBER_ATTENDEE_RPC_URL ?? 'http://127.0.0.1:8427',
    hubP2pAddr: process.env.FIBER_HUB_P2P_ADDR ?? '/ip4/172.28.0.10/tcp/8228',
    organiserP2pAddr: process.env.FIBER_ORGANISER_P2P_ADDR ?? '/ip4/172.28.0.11/tcp/8228',
    preimageMasterKeyHex: getPreimageMasterKey(),
    checkinHmacSecret: getCheckinHmacSecret(),
    authSessionSecret: getSessionSecret(),
    evidenceFilePath: resolve(
      process.env.HASP_EVIDENCE_DIR ?? resolve(process.cwd(), 'evidence'),
      'raw/api-rpc.jsonl',
    ),
    provenMinHoldDeltaMs: 9_600_000,
    provenMaxHoldDeltaMs: 7 * 24 * 3600 * 1000,
    safetyMarginMs: 5 * 60 * 1000,
    enableRefundFallback: process.env.ENABLE_REFUND_FALLBACK === 'true',
    enableSandboxAuth: ['localhost','127.0.0.1','::1'].includes(process.env.HOST ?? '127.0.0.1') && process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEV_ROUTES === 'true' && process.env.ENABLE_SANDBOX_AUTH === 'true',
    enableSandbox: process.env.ENABLE_SANDBOX === 'true',
    devRoutes: process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEV_ROUTES === 'true',
    adminKey: process.env.ADMIN_API_KEY?.trim() || undefined,
    webhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || undefined,
    publicWebUrl: process.env.PUBLIC_WEB_URL ?? 'http://localhost:3000',
    smtpUrl: process.env.SMTP_URL?.trim() || undefined,
    smtpFrom: process.env.SMTP_FROM ?? 'Hasp Events <no-reply@hasp.local>',
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN?.trim() || undefined,
    telegramBotUsername: process.env.TELEGRAM_BOT_USERNAME?.trim() || undefined,
    telegramApiBaseUrl: process.env.TELEGRAM_API_BASE_URL?.trim() || 'https://api.telegram.org',
    opsAlertWebhookUrl: process.env.OPS_ALERT_WEBHOOK_URL?.trim() || undefined,
    ckbTestnetRpcUrl: process.env.CKB_TESTNET_RPC_URL?.trim() || 'https://testnet.ckbapp.dev/',
  };
}
