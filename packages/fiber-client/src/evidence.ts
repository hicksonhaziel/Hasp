import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const SENSITIVE_KEY_PATTERN =
  /pre[_-]?image|priv(?:ate)?[_-]?key|secret|token|biscuit|authorization|password|passphrase|mnemonic|seed|cookie|api[_-]?key/i;

/** Recursively clone and redact sensitive cryptographic material before logging to disk. */
export function sanitizeForEvidence(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForEvidence(item));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeForEvidence(v);
      }
    }
    return out;
  }
  return value;
}

export interface RpcEvidenceEntry {
  timestamp: string;
  nodeLabel: string;
  nodeVersion?: string;
  method: string;
  durationMs: number;
  ok: boolean;
  request: unknown;
  response?: unknown;
  error?: { code?: number; message: string; data?: unknown };
}

export interface EvidenceSink {
  write(entry: RpcEvidenceEntry): Promise<void>;
}

/** Appends sanitized JSONL RPC records to an evidence file. */
export class JsonlEvidenceSink implements EvidenceSink {
  private dirReady = false;

  constructor(private readonly filePath: string) {}

  async write(entry: RpcEvidenceEntry): Promise<void> {
    if (!this.dirReady) {
      await mkdir(dirname(this.filePath), { recursive: true });
      this.dirReady = true;
    }
    const line = JSON.stringify(entry) + '\n';
    await appendFile(this.filePath, line, 'utf8');
  }
}

/** No-op sink for unit tests that do not need disk output. */
export class MemoryEvidenceSink implements EvidenceSink {
  public readonly entries: RpcEvidenceEntry[] = [];

  async write(entry: RpcEvidenceEntry): Promise<void> {
    this.entries.push(entry);
  }
}
