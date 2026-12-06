import { createHash } from 'node:crypto';

export interface CkbAttestationPayload {
  schema: 'hasp-attendance-v1';
  commitmentId: string;
  eventId: string;
  eventSlug: string;
  checkedInAtIso: string;
  method: string;
  chain: 'ckt';
  tipBlockNumber?: string;
  tipBlockHash?: string;
}

/**
 * Build deterministic Layer-1 CKB attendance cell payload & digest (`CHK-07` / `REL-04`).
 */
export function buildCkbAttendanceAttestationPayload(params: {
  commitmentId: string;
  eventId: string;
  eventSlug: string;
  checkedInAtIso: string;
  method: string;
  tipBlockNumber?: string;
  tipBlockHash?: string;
}): {
  payload: CkbAttestationPayload;
  attestationDigest: `0x${string}`;
  outputDataHex: `0x${string}`;
} {
  const payload: CkbAttestationPayload = {
    schema: 'hasp-attendance-v1',
    commitmentId: params.commitmentId,
    eventId: params.eventId,
    eventSlug: params.eventSlug,
    checkedInAtIso: params.checkedInAtIso,
    method: params.method,
    chain: 'ckt',
    ...(params.tipBlockNumber ? { tipBlockNumber: params.tipBlockNumber } : {}),
    ...(params.tipBlockHash ? { tipBlockHash: params.tipBlockHash } : {}),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8');
  const attestationDigest = `0x${createHash('sha256').update(encoded).digest('hex')}` as const;
  const outputDataHex = `0x${encoded.toString('hex')}` as const;
  return { payload, attestationDigest, outputDataHex };
}
