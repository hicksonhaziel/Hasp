import { randomBytes, randomUUID } from 'node:crypto';
import type { DbPool } from '@hasp/db';
import {
  computeOrganiserBalance,
  detectCommitmentDrift,
  getUdtScriptForAsset,
  type CommitmentState,
  type NodeInvoiceStatus,
  type ReconciliationDrift,
  type TransitionActor,
} from '@hasp/engine';
import { ckbToShannons, fromHex, toHex, type FiberClient, type HexString } from '@hasp/fiber-client';
import type { CommitmentService } from './commitment-service.js';

export interface KillSwitchState {
  enabled: boolean;
  reason: string;
  updatedAt?: string;
}

export async function getKillSwitch(pool: DbPool): Promise<KillSwitchState> {
  const res = await pool.query<{ value: KillSwitchState; updated_at: Date }>(
    `SELECT value, updated_at FROM ops_settings WHERE key = 'kill_switch'`,
  );
  if (!res.rows[0]) {
    return { enabled: false, reason: '' };
  }
  return {
    enabled: Boolean(res.rows[0].value.enabled),
    reason: res.rows[0].value.reason ?? '',
    updatedAt: res.rows[0].updated_at.toISOString(),
  };
}

export async function setKillSwitch(
  pool: DbPool,
  enabled: boolean,
  reason: string,
): Promise<KillSwitchState> {
  const payload = { enabled, reason: reason.trim() };
  await pool.query(
    `INSERT INTO ops_settings (key, value, updated_at)
     VALUES ('kill_switch', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = NOW()`,
    [JSON.stringify(payload)],
  );
  return getKillSwitch(pool);
}

export async function snapshotNodesAndChannels(
  pool: DbPool,
  nodes: Array<{ id: string; label: string; rpcUrl: string; client: FiberClient }>,
) {
  const nodeSnapshots = [];
  const channelSnapshots = [];

  for (const n of nodes) {
    try {
      const [info, chRes] = await Promise.all([n.client.nodeInfo(), n.client.listChannels({})]);
      await pool.query(
        `INSERT INTO nodes (id, label, rpc_url, pubkey, version, last_seen_at, healthy)
         VALUES ($1, $2, $3, $4, $5, NOW(), TRUE)
         ON CONFLICT (id) DO UPDATE
           SET pubkey = $4, version = $5, last_seen_at = NOW(), healthy = TRUE`,
        [n.id, n.label, n.rpcUrl, info.pubkey, info.version],
      );
      nodeSnapshots.push({
        id: n.id,
        label: n.label,
        pubkey: info.pubkey,
        version: info.version,
        healthy: true,
        channelCount: chRes.channels.length,
      });

      for (const ch of chRes.channels) {
        const stateName =
          typeof ch.state === 'string' ? ch.state : ch.state?.state_name ?? 'Unknown';
        const localRaw = fromHex(ch.local_balance).toString();
        const remoteRaw = fromHex(ch.remote_balance).toString();
        const offeredRaw = fromHex(ch.offered_tlc_balance).toString();
        const receivedRaw = fromHex(ch.received_tlc_balance).toString();
        const pendingCount = Array.isArray(ch.pending_tlcs) ? ch.pending_tlcs.length : 0;

        await pool.query(
          `INSERT INTO channels
           (channel_id, node_id, peer_pubkey, state_name, local_balance_raw, remote_balance_raw, offered_tlc_balance_raw, received_tlc_balance_raw, pending_tlc_count, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
           ON CONFLICT (channel_id) DO UPDATE
             SET node_id = $2, state_name = $4, local_balance_raw = $5, remote_balance_raw = $6,
                 offered_tlc_balance_raw = $7, received_tlc_balance_raw = $8, pending_tlc_count = $9, updated_at = NOW()`,
          [
            ch.channel_id,
            n.id,
            ch.pubkey ?? ch.peer_id ?? '',
            stateName,
            localRaw,
            remoteRaw,
            offeredRaw,
            receivedRaw,
            pendingCount,
          ],
        );

        channelSnapshots.push({
          nodeId: n.id,
          nodeLabel: n.label,
          channelId: ch.channel_id,
          peerPubkey: ch.pubkey ?? ch.peer_id ?? '',
          stateName,
          localRaw,
          remoteRaw,
          offeredRaw,
          receivedRaw,
          pendingTlcCount: pendingCount,
          tlcLimit: 125,
          softRouteCap: 30,
        });
      }
    } catch (err) {
      await pool.query(
        `INSERT INTO nodes (id, label, rpc_url, last_seen_at, healthy)
         VALUES ($1, $2, $3, NOW(), FALSE)
         ON CONFLICT (id) DO UPDATE SET last_seen_at = NOW(), healthy = FALSE`,
        [n.id, n.label, n.rpcUrl],
      );
      nodeSnapshots.push({
        id: n.id,
        label: n.label,
        healthy: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { nodes: nodeSnapshots, channels: channelSnapshots };
}

/**
 * Reconcile DB commitment & invoice truth against live organiser Fiber node (`P2-13` / `ENG-09`).
 */
export async function runReconciliation(
  pool: DbPool,
  organiserNode: FiberClient,
  nowMs = Date.now(),
) {
  const rows = await pool.query<{
    id: string;
    state: CommitmentState;
    payment_hash: string | null;
    invoice_expires_at: Date | null;
  }>(
    `SELECT id, state, payment_hash, invoice_expires_at
     FROM commitments
     WHERE state IN ('LOCK_PENDING', 'LOCKED', 'RELEASING', 'NO_SHOW', 'SETTLING', 'FORFEITED', 'PAID_OUT')
        OR (state = 'RELEASED' AND payment_hash IS NOT NULL AND updated_at > NOW() - INTERVAL '24 hours')`,
  );

  const drifts: ReconciliationDrift[] = [];
  for (const row of rows.rows) {
    let nodeStatus: NodeInvoiceStatus = 'MISSING';
    if (row.payment_hash) {
      try {
        const inv = await organiserNode.getInvoice({
          payment_hash: row.payment_hash as HexString,
        });
        nodeStatus = inv.status;
      } catch {
        nodeStatus = 'MISSING';
      }
    }
    const drift = detectCommitmentDrift({
      commitmentId: row.id,
      dbState: row.state,
      paymentHash: row.payment_hash,
      nodeInvoiceStatus: nodeStatus,
      invoiceExpiresAtMs: row.invoice_expires_at?.getTime(),
      nowMs,
    });
    if (drift) drifts.push(drift);
  }

  const runId = randomUUID();
  const summary = {
    criticalCount: drifts.filter((d) => d.severity === 'CRITICAL').length,
    warnCount: drifts.filter((d) => d.severity === 'WARN').length,
  };
  await pool.query(
    `INSERT INTO reconciliation_runs (id, checked_commitments, drift_count, drifts, summary)
     VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)`,
    [runId, rows.rows.length, drifts.length, JSON.stringify(drifts), JSON.stringify(summary)],
  );

  return {
    id: runId,
    ranAt: new Date(nowMs).toISOString(),
    checkedCommitments: rows.rows.length,
    driftCount: drifts.length,
    drifts,
    summary,
  };
}

export async function getEventAnalytics(pool: DbPool, eventId: string) {
  const rows = await pool.query<{
    capacity: number;
    attended: boolean;
    cancelled: boolean;
    promoted: boolean;
    confirmed_free: boolean;
    closed_waitlist: boolean;
    ever_locked: boolean;
    reg_status: string;
    state: CommitmentState;
    deposit_amount_shannons: string;
    release_latency_ms: number | null;
    invoice_amount_raw: string | null;
    fiber_status: string | null;
  }>(
    `SELECT e.capacity, r.status AS reg_status, c.state, e.deposit_amount_shannons, c.release_latency_ms,
            EXISTS (SELECT 1 FROM checkins ch WHERE ch.id=c.checkin_id AND ch.commitment_id=c.id) AS attended,
            EXISTS (SELECT 1 FROM audit_log l WHERE l.commitment_id=c.id AND l.from_state='WAITLISTED' AND l.to_state='LOCK_TIMEOUT') AS closed_waitlist,
            EXISTS (SELECT 1 FROM audit_log l WHERE l.commitment_id=c.id AND l.action='CANCEL_EARLY') AS cancelled,
            EXISTS (SELECT 1 FROM audit_log l WHERE l.commitment_id=c.id AND l.action IN ('PROMOTE_FROM_WAITLIST','PROMOTE_WITHOUT_DEPOSIT')) AS promoted,
            EXISTS (SELECT 1 FROM audit_log l WHERE l.commitment_id=c.id AND l.action='PROMOTE_WITHOUT_DEPOSIT') AS confirmed_free,
            EXISTS (SELECT 1 FROM audit_log l WHERE l.commitment_id=c.id AND l.to_state='LOCKED') AS ever_locked,
            i.amount_raw AS invoice_amount_raw, i.fiber_status
     FROM commitments c
     JOIN registrations r ON r.id = c.registration_id
     JOIN events e ON e.id = r.event_id
     LEFT JOIN invoices i ON i.commitment_id = c.id AND i.payment_hash = c.payment_hash
     WHERE e.id = $1`,
    [eventId],
  );

  const byState: Record<string, number> = {};
  let totalRegistered = 0;
  let waitlisted = 0;
  let promoted = 0;
  let lockedCount = 0;
  let checkedInReleasedCount = 0;
  let forfeitCount = 0;
  let paidOutCount = 0;
  let lockedShannons = 0n;
  let releasedShannons = 0n;
  let forfeitedShannons = 0n;
  const latencies: number[] = [];

  for (const row of rows.rows) {
    byState[row.state] = (byState[row.state] ?? 0) + 1;
    if (row.reg_status === 'WAITLISTED') waitlisted += 1;
    if (row.promoted) promoted += 1;
    if (row.reg_status !== 'WAITLISTED' && !row.closed_waitlist) totalRegistered += 1;
    const amt = BigInt(row.invoice_amount_raw ?? '0');
    if (row.state === 'LOCKED') {
      lockedCount += 1;
      lockedShannons += amt;
    }
    if (row.attended) checkedInReleasedCount += 1;
    if (row.state === 'RELEASED' && row.fiber_status === 'Cancelled') {
      releasedShannons += amt;
      if (row.release_latency_ms !== null) latencies.push(row.release_latency_ms);
    }
    if (row.state === 'FORFEITED' || row.state === 'PAID_OUT') {
      forfeitCount += 1;
      forfeitedShannons += amt;
      if (row.state === 'PAID_OUT') paidOutCount += 1;
    }
  }

  const completedLockCohort = rows.rows.filter(row => row.ever_locked).length;
  const lockConversionPct = totalRegistered ? Math.round(100 * completedLockCohort / totalRegistered) : 0;
  const showUpRatePct = totalRegistered ? Math.round(100 * checkedInReleasedCount / totalRegistered) : 0;
  const avgReleaseMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : null;

  return {
    totalCommitments: rows.rows.length,
    capacity: rows.rows[0]?.capacity ?? null,
    completedLockCohort,
    pendingSeats: rows.rows.filter(row => ['REGISTERED','PROMOTED'].includes(row.reg_status)
      && ['REGISTERED','INVITED_TO_LOCK','LOCK_PENDING','LOCK_FAILED'].includes(row.state)).length,
    earlyCancellations: rows.rows.filter(row => row.cancelled).length,
    confirmedReplacements: rows.rows.filter(row => row.promoted && (row.ever_locked || row.confirmed_free)).length,
    recoveredAttendees: rows.rows.filter(row => row.promoted && row.attended).length,
    totalRegistered,
    waitlisted,
    promoted,
    currentlyLocked: lockedCount,
    checkedInReleasedCount,
    forfeitCount,
    paidOutCount,
    lockConversionPct,
    showUpRatePct,
    avgReleaseMs,
    lockedShannons: lockedShannons.toString(),
    releasedShannons: releasedShannons.toString(),
    forfeitedShannons: forfeitedShannons.toString(),
    byState,
  };
}

export async function getOrganisationPayoutSummary(pool: DbPool, orgId: string) {
  const forfeitedRes = await pool.query<{ id: string; amount_raw: string; asset: string; state: CommitmentState }>(
    `SELECT c.id, i.amount_raw, i.asset, c.state
     FROM commitments c
     JOIN registrations r ON r.id = c.registration_id
     JOIN events e ON e.id = r.event_id
     JOIN invoices i ON i.commitment_id = c.id
     WHERE e.organisation_id = $1 AND c.state IN ('FORFEITED', 'PAID_OUT')`,
    [orgId],
  );

  const payoutsRes = await pool.query<{
    id: string;
    kind: string;
    destination: string;
    amount_raw: string;
    asset: string;
    status: string;
    fiber_payment_hash: string | null;
    created_at: Date;
  }>(
    `SELECT id, kind, destination, amount_raw, asset, status, fiber_payment_hash, created_at
     FROM payouts
     WHERE organisation_id = $1 AND kind = 'organiser_payout'
     ORDER BY created_at DESC`,
    [orgId],
  );

  const balance = computeOrganiserBalance({
    settledForfeitAmountsRaw: forfeitedRes.rows.map((r) => r.amount_raw),
    paidOutAmountsRaw: payoutsRes.rows
      .filter((p) => p.status === 'SETTLED' || p.status === 'SUBMITTED')
      .map((p) => p.amount_raw),
  });

  return {
    ...balance,
    mixedAssets: new Set([...forfeitedRes.rows, ...payoutsRes.rows].map(row=>row.asset)).size > 1,
    primaryAsset: forfeitedRes.rows[0]?.asset ?? payoutsRes.rows[0]?.asset ?? 'CKB',
    forfeitedUnpaidIds: forfeitedRes.rows.filter((r) => r.state === 'FORFEITED').map((r) => r.id),
    payouts: payoutsRes.rows,
  };
}

/**
 * Execute an organiser settlement payout on real Fiber testnet (`P2-09` / `ADR-4` / Spike `S8`).
 */
export async function executeOrganiserPayout(params: {
  pool: DbPool;
  organiserNode: FiberClient;
  attendeeSandboxNode: FiberClient;
  commitmentService: CommitmentService;
  orgId: string;
  eventId?: string;
  destinationInvoice?: string;
  sandboxPayout?: boolean;
  amountCkb?: string;
  actor: TransitionActor;
}) {
  const killSwitch = await getKillSwitch(params.pool);
  if (killSwitch.enabled) {
    throw new Error(`Payouts paused by kill switch: ${killSwitch.reason || 'maintenance'}`);
  }

  const summary = await getOrganisationPayoutSummary(params.pool, params.orgId);
  if (summary.mixedAssets) throw new Error('Separate balances by asset before paying out.');
  const payoutAsset = summary.primaryAsset ?? 'CKB';
  const udtScript = getUdtScriptForAsset(payoutAsset);
  const available = BigInt(summary.availableBalanceRaw);
  const requested = params.amountCkb ? ckbToShannons(params.amountCkb) : available;
  if (requested <= 0n || available <= 0n) {
    throw new Error('No settled forfeit balance available for payout yet.');
  }
  if (requested > available) {
    throw new Error('Requested payout exceeds settled available balance.');
  }

  let targetInvoice = params.destinationInvoice?.trim();
  let destinationLabel = targetInvoice ?? 'sandbox-payout';

  if (!targetInvoice) {
    if (!params.sandboxPayout) {
      throw new Error('Provide a Fiber destination invoice or select Sandbox Testnet Payout.');
    }
    const inv = await params.attendeeSandboxNode.newInvoice({
      amount: toHex(requested),
      currency: 'Fibt',
      description: `Hasp organiser settlement payout (${payoutAsset})`,
      payment_preimage: `0x${randomBytes(32).toString('hex')}`,
      hash_algorithm: 'sha256',
      ...(udtScript ? { udt_type_script: udtScript } : {}),
      allow_mpp: false,
    });
    targetInvoice = inv.invoice_address;
    destinationLabel = `sandbox-treasury-node (2-hop Fiber ${payoutAsset})`;
  }

  const payRes = await params.organiserNode.sendPayment({ invoice: targetInvoice });
  // Poll until terminal Success/Failed
  const deadline = Date.now() + 20_000;
  let terminal = payRes;
  while (Date.now() < deadline && (terminal.status === 'Created' || terminal.status === 'Inflight')) {
    await new Promise((r) => setTimeout(r, 150));
    terminal = await params.organiserNode.getPayment(payRes.payment_hash);
  }
  if (terminal.status !== 'Success') {
    throw new Error(`Payout failed on Fiber: ${terminal.failed_error ?? terminal.status}`);
  }

  const payoutId = randomUUID();
  await params.pool.query(
    `INSERT INTO payouts (id, organisation_id, event_id, kind, destination, amount_raw, asset, status, fiber_payment_hash)
     VALUES ($1, $2, $3, 'organiser_payout', $4, $5, $6, 'SETTLED', $7)`,
    [
      payoutId,
      params.orgId,
      params.eventId ?? null,
      destinationLabel,
      requested.toString(),
      payoutAsset,
      terminal.payment_hash,
    ],
  );

  // Advance FORFEITED commitments -> PAID_OUT via @hasp/engine
  for (const cmtId of summary.forfeitedUnpaidIds) {
    await params.commitmentService
      .applyTransition(cmtId, {
        action: 'MARK_PAID_OUT',
        idempotencyKey: `payout:${payoutId}:${cmtId}`,
        actor: params.actor,
        nowMs: Date.now(),
      })
      .catch(() => undefined);
  }

  return {
    payoutId,
    amountRaw: requested.toString(),
    fiberPaymentHash: terminal.payment_hash,
    feeHex: terminal.fee,
    status: 'SETTLED',
  };
}
