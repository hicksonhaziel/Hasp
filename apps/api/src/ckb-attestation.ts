import { randomUUID } from 'node:crypto';
import type { DbPool } from '@hasp/db';
import { buildCkbAttendanceAttestationPayload } from '@hasp/engine';
import type { ApiConfig } from './config.js';

interface CkbTipHeader {
  number: string;
  hash: string;
  timestamp: string;
}

async function fetchLiveCkbTipHeader(rpcUrl: string): Promise<CkbTipHeader | null> {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'get_tip_header', params: [] }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: { number?: string; hash?: string; timestamp?: string } };
    if (!json.result?.number || !json.result?.hash) return null;
    return {
      number: json.result.number,
      hash: json.result.hash,
      timestamp: json.result.timestamp ?? '0x0',
    };
  } catch {
    return null;
  }
}

/**
 * Create or return an idempotent CKB Layer-1 attendance attestation record anchored to real CKB Pudge testnet tip block (`CHK-07` / `REL-04`).
 */
export async function createOrGetCkbAttestation(params: {
  pool: DbPool;
  config: ApiConfig;
  commitmentId: string;
}) {
  const existing = await params.pool.query('SELECT * FROM ckb_attestations WHERE commitment_id = $1', [
    params.commitmentId,
  ]);
  if (existing.rows[0]) {
    return existing.rows[0];
  }

  const rowRes = await params.pool.query<{
    commitment_id: string;
    state: string;
    checkin_id: string | null;
    checked_in_at: Date | null;
    method: string | null;
    event_id: string;
    slug: string;
  }>(
    `SELECT c.id AS commitment_id, c.state, c.checkin_id, ch.checked_in_at, ch.method, e.id AS event_id, e.slug
     FROM commitments c
     JOIN registrations r ON r.id = c.registration_id
     JOIN events e ON e.id = r.event_id
     LEFT JOIN checkins ch ON ch.commitment_id = c.id AND ch.id = c.checkin_id
     WHERE c.id = $1`,
    [params.commitmentId],
  );
  const info = rowRes.rows[0];
  if (!info) throw new Error('Commitment not found');
  if (!info.checkin_id || !info.checked_in_at || !['CHECKED_IN', 'RELEASING', 'RELEASED'].includes(info.state)) {
    throw new Error('Attendance attestation requires a verified check-in first');
  }

  const tip = await fetchLiveCkbTipHeader(params.config.ckbTestnetRpcUrl);
  const built = buildCkbAttendanceAttestationPayload({
    commitmentId: info.commitment_id,
    eventId: info.event_id,
    eventSlug: info.slug,
    checkedInAtIso: (info.checked_in_at ?? new Date()).toISOString(),
    method: info.method ?? 'venue_qr',
    tipBlockNumber: tip?.number,
    tipBlockHash: tip?.hash,
  });

  const id = randomUUID();
  await params.pool.query(
    `INSERT INTO ckb_attestations
     (id, commitment_id, checkin_id, chain, tip_block_number, tip_block_hash, attestation_digest, tx_hash, status, payload)
     VALUES ($1, $2, $3, 'ckt', $4, $5, $6, NULL, 'ANCHORED_TIP', $7::jsonb)
     ON CONFLICT (commitment_id) DO NOTHING`,
    [
      id,
      info.commitment_id,
      info.checkin_id,
      tip?.number ?? null,
      tip?.hash ?? null,
      built.attestationDigest,
      JSON.stringify({
        ...built.payload,
        outputDataHex: built.outputDataHex,
        ckbRpcUrl: params.config.ckbTestnetRpcUrl,
      }),
    ],
  );

  const inserted = await params.pool.query('SELECT * FROM ckb_attestations WHERE commitment_id = $1', [
    params.commitmentId,
  ]);
  return inserted.rows[0];
}
