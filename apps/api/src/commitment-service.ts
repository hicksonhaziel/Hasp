import { reconcilePayouts } from './payout-batch.js';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { DbPool } from '@hasp/db';
import {
  computeHoldExpiryDelta,
  decryptPreimage,
  encryptPreimage,
  generatePreimageAndHash,
  getUdtScriptForAsset,
  selectShardedChannelPlan,
  transitionCommitment,
  type CommitmentRecord,
  type CommitmentState,
  type TransitionActor,
  type TransitionInput,
} from '@hasp/engine';
import { fromHex, toHex, type FiberClient, type HexString } from '@hasp/fiber-client';
import type { ApiConfig } from './config.js';
import { createOrGetCkbAttestation } from './ckb-attestation.js';
import { generateIcsEvent, sendNotificationEmail, type MailTransporter } from './mailer.js';
import { getKillSwitch, runReconciliation } from './operations-service.js';
import { isFeatureFlagEnabled, updateReliabilityForCommitment } from './phase3-service.js';

interface DbCommitmentRow {
  id: string;
  registration_id: string;
  session_id: string | null;
  state: CommitmentState;
  last_idempotency_key: string | null;
  event_starts_at: Date;
  event_ends_at: Date;
  grace_ends_at: Date;
  cancel_cutoff_at: Date;
  lock_window_closes_at: Date;
  invoice_expires_at: Date | null;
  payment_hash: string | null;
  checkin_id: string | null;
  release_latency_ms: number | null;
  updated_at: Date;
}

function rowToRecord(row: DbCommitmentRow): CommitmentRecord {
  return {
    id: row.id,
    state: row.state,
    lastIdempotencyKey: row.last_idempotency_key ?? undefined,
    eventStartsAtMs: row.event_starts_at.getTime(),
    eventEndsAtMs: row.event_ends_at.getTime(),
    graceEndsAtMs: row.grace_ends_at.getTime(),
    cancelCutoffAtMs: row.cancel_cutoff_at.getTime(),
    lockWindowClosesAtMs: row.lock_window_closes_at.getTime(),
    invoiceExpiresAtMs: row.invoice_expires_at?.getTime(),
    paymentHash: row.payment_hash ?? undefined,
    checkinId: row.checkin_id ?? undefined,
    updatedAtMs: row.updated_at.getTime(),
  };
}

export class CommitmentService {
  constructor(
    private readonly pool: DbPool,
    private readonly organiserNode: FiberClient,
    private readonly attendeeSandboxNode: FiberClient,
    private readonly config: ApiConfig,
    private readonly mailer: MailTransporter = null,
    private readonly hubNode?: FiberClient,
  ) {}

  /** Reconnect sandbox attendee <-> hub <-> organiser P2P peers after crashes/restarts. */
  async ensureSandboxMeshConnected(): Promise<void> {
    if (!this.hubNode) return;
    const [hubInfo, orgInfo, attPeers, hubPeers] = await Promise.all([
      this.hubNode.nodeInfo(),
      this.organiserNode.nodeInfo(),
      this.attendeeSandboxNode.listPeers(),
      this.hubNode.listPeers(),
    ]);
    let reconnected = false;
    if (!attPeers.peers.some((p) => p.pubkey === hubInfo.pubkey)) {
      await this.attendeeSandboxNode
        .connectPeer({ address: this.config.hubP2pAddr, save: true })
        .catch(() => undefined);
      reconnected = true;
    }
    if (!hubPeers.peers.some((p) => p.pubkey === orgInfo.pubkey)) {
      await this.hubNode
        .connectPeer({ address: this.config.organiserP2pAddr, save: true })
        .catch(() => undefined);
      reconnected = true;
    }
    if (reconnected) {
      await new Promise((r) => setTimeout(r, 800));
    }
  }

  /**
   * Execute a commitment state transition strictly via @hasp/engine inside a row-locked transaction,
   * writing the updated state and append-only audit_log row atomically.
   */
  async applyTransition(
    commitmentId: string,
    input: TransitionInput,
    extra?: { releaseLatencyMs?: number },
  ): Promise<{ changed: boolean; commitment: CommitmentRecord }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await this.transitionInTransaction(client, commitmentId, input, extra);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  private async transitionInTransaction(
    client: Pick<DbPool, 'query'>,
    commitmentId: string,
    input: TransitionInput,
    extra?: { releaseLatencyMs?: number },
  ) {
    const res = await client.query<DbCommitmentRow>(
      'SELECT * FROM commitments WHERE id = $1 FOR UPDATE',
      [commitmentId],
    );
    const row = res.rows[0];
    if (!row) {
      throw new Error(`Commitment ${commitmentId} not found`);
    }
    if (input.action === 'LOCK_EXPIRED_UNPAID' && row.state === 'LOCK_PENDING') {
      const closed = await client.query(
        "SELECT 1 FROM invoices WHERE payment_hash=$1 AND fiber_status IN ('Expired','Cancelled')",
        [row.payment_hash],
      );
      if (!closed.rowCount) throw new Error('Waiting for the payment status before freeing this seat.');
    }
    const current = rowToRecord(row);
    const result = transitionCommitment(current, input);
    if (result.changed && result.auditEntry) {
      await client.query(
        `UPDATE commitments
         SET state = $2,
             last_idempotency_key = $3,
             payment_hash = $4,
             invoice_expires_at = $5,
             checkin_id = $6,
             release_latency_ms = COALESCE($7, release_latency_ms),
             updated_at = to_timestamp($8 / 1000.0)
         WHERE id = $1`,
        [
          commitmentId,
          result.commitment.state,
          result.commitment.lastIdempotencyKey ?? null,
          result.commitment.paymentHash ?? null,
          result.commitment.invoiceExpiresAtMs
            ? new Date(result.commitment.invoiceExpiresAtMs)
            : null,
          result.commitment.checkinId ?? null,
          extra?.releaseLatencyMs ?? null,
          result.commitment.updatedAtMs,
        ],
      );
      await client.query(
        `INSERT INTO audit_log
         (commitment_id, from_state, to_state, action, actor_kind, actor_id, idempotency_key, reason, occurred_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, to_timestamp($9 / 1000.0))`,
        [
          result.auditEntry.commitmentId,
          result.auditEntry.fromState,
          result.auditEntry.toState,
          result.auditEntry.action,
          result.auditEntry.actor.kind,
          result.auditEntry.actor.id,
          result.auditEntry.idempotencyKey,
          result.auditEntry.reason ?? null,
          result.auditEntry.occurredAtMs,
        ],
      );
    }
    if (result.changed && input.action === 'CONFIRM_RELEASED') {
      await client.query(
        `UPDATE registrations SET status='CANCELLED', updated_at=NOW()
         WHERE id=(SELECT registration_id FROM commitments WHERE id=$1)
         AND EXISTS (SELECT 1 FROM audit_log WHERE commitment_id=$1 AND action IN ('CANCEL_EARLY','EVENT_CANCELLED'))`,
        [commitmentId],
      );
    }
    if (result.changed && input.action === 'LOCK_EXPIRED_UNPAID') {
      await client.query(
        `UPDATE registrations SET status='CANCELLED', updated_at=NOW()
         WHERE id=(SELECT registration_id FROM commitments WHERE id=$1)`, [commitmentId],
      );
    }
    return { changed: result.changed, commitment: result.commitment };
  }

  /**
   * Create (or return existing idempotent) Fiber hold invoice for a commitment in INVITED_TO_LOCK.
   */
  async createOrGetLockInvoice(commitmentId: string, actor: TransitionActor) {
    const eligible = await this.pool.query(
      `SELECT 1 FROM commitments c JOIN registrations r ON r.id=c.registration_id
       JOIN events e ON e.id=r.event_id WHERE c.id=$1 AND e.status='published'
       AND c.state IN ('INVITED_TO_LOCK','LOCK_PENDING','LOCKED')
       AND c.lock_window_closes_at > NOW()
       AND (r.claim_expires_at IS NULL OR r.claim_expires_at > NOW() OR c.state='LOCKED')`,
      [commitmentId],
    );
    if (!eligible.rowCount) throw new Error('This seat is no longer open for payment.');
    const existingInv = await this.pool.query<{
      payment_hash: string;
      invoice_address: string;
      amount_raw: string;
      asset: string;
      fiber_status: string;
      final_expiry_at: Date;
    }>('SELECT payment_hash, invoice_address, amount_raw, asset, fiber_status, final_expiry_at FROM invoices WHERE commitment_id = $1', [
      commitmentId,
    ]);
    if (existingInv.rows[0]) {
      return existingInv.rows[0];
    }

    const metaRes = await this.pool.query<{
      commitment_id: string;
      state: CommitmentState;
      deposit_amount_shannons: string;
      asset: string;
      title: string;
      event_ends_at: Date;
      grace_minutes: number;
    }>(
      `SELECT c.id AS commitment_id, c.state, e.deposit_amount_shannons, e.asset, e.title, e.ends_at AS event_ends_at, e.grace_minutes
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       JOIN events e ON e.id = r.event_id
       WHERE c.id = $1`,
      [commitmentId],
    );
    const meta = metaRes.rows[0];
    if (!meta) throw new Error('Commitment not found');
    if (meta.state !== 'INVITED_TO_LOCK') {
      throw new Error(`Cannot create lock invoice when state is ${meta.state}`);
    }

    const killSwitch = await getKillSwitch(this.pool);
    if (killSwitch.enabled) {
      throw new Error(
        `Deposits are temporarily paused (${killSwitch.reason || 'maintenance'}); existing locked funds remain safe.`,
      );
    }

    const nowMs = Date.now();
    const expiry = computeHoldExpiryDelta({
      nowMs,
      eventEndsAtMs: meta.event_ends_at.getTime(),
      graceDurationMs: meta.grace_minutes * 60_000,
      safetyMarginMs: this.config.safetyMarginMs,
      minHoldDeltaMs: this.config.provenMinHoldDeltaMs,
      maxHoldDeltaMs: this.config.provenMaxHoldDeltaMs,
    });

    if (expiry.clampedToMax) throw new Error('The hold would expire too soon. Try closer to the event.');

    const { preimageHex, paymentHash } = generatePreimageAndHash();
    const encrypted = encryptPreimage(preimageHex, this.config.preimageMasterKeyHex);

    const amountShannons = BigInt(meta.deposit_amount_shannons);
    const udtScript = getUdtScriptForAsset(meta.asset);

    let selectedChannelRef: string | null = null;
    try {
      const chRes = await this.organiserNode.listChannels({});
      const matchingChannels = chRes.channels.filter((c) =>
        udtScript
          ? c.funding_udt_type_script?.args?.toLowerCase() === udtScript.args.toLowerCase()
          : !c.funding_udt_type_script,
      );
      const plan = selectShardedChannelPlan({
        channels: matchingChannels.map((c) => ({
          channelId: c.channel_id,
          nodeId: 'organiser',
          peerPubkey: c.pubkey ?? c.peer_id ?? '',
          enabled: c.enabled,
          localBalanceRaw: fromHex(c.local_balance),
          remoteBalanceRaw: fromHex(c.remote_balance),
          pendingTlcCount: Array.isArray(c.pending_tlcs) ? c.pending_tlcs.length : 0,
        })),
        requiredAmountRaw: amountShannons,
      });
      selectedChannelRef = plan.selectedChannelId;
    } catch {
      selectedChannelRef = null;
    }

    const invRes = await this.organiserNode.newInvoice({
      amount: toHex(amountShannons),
      currency: 'Fibt',
      description: `Hasp deposit: ${meta.title.slice(0, 64)}`,
      payment_hash: paymentHash,
      hash_algorithm: 'sha256',
      final_expiry_delta: toHex(expiry.finalExpiryDeltaMs),
      expiry: toHex(Math.max(300, Math.floor(expiry.finalExpiryDeltaMs / 1000))),
      ...(udtScript ? { udt_type_script: udtScript } : {}),
      allow_mpp: false,
      allow_trampoline_routing:true,
    });

    if (invRes.invoice.data.payment_hash !== paymentHash) {
      throw new Error('Node returned mismatched payment_hash');
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const valid = await client.query(
        `SELECT 1 FROM events e JOIN registrations r ON r.event_id=e.id
         JOIN commitments c ON c.registration_id=r.id
         WHERE c.id=$1 AND e.status='published' AND c.state='INVITED_TO_LOCK'
         AND c.lock_window_closes_at > NOW() AND (r.claim_expires_at IS NULL OR r.claim_expires_at > NOW())
         FOR SHARE OF e`, [commitmentId],
      );
      if (!valid.rowCount) throw new Error('This seat is no longer open for payment.');
      const invoiceId = randomUUID();
      await client.query(
        `INSERT INTO invoices
         (id, commitment_id, payment_hash, invoice_address, preimage_ciphertext_b64, preimage_iv_b64, preimage_auth_tag_b64, preimage_key_version, amount_raw, asset, fiber_status, final_expiry_at, channel_ref, udt_type_script)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Open', $11, $12, $13::jsonb)`,
        [
          invoiceId,
          commitmentId,
          paymentHash,
          invRes.invoice_address,
          encrypted.ciphertextB64,
          encrypted.ivB64,
          encrypted.authTagB64,
          encrypted.keyVersion,
          amountShannons.toString(),
          meta.asset,
          new Date(expiry.expiresAtMs),
          selectedChannelRef,
          udtScript ? JSON.stringify(udtScript) : null,
        ],
      );

      await this.transitionInTransaction(client, commitmentId, {
        action: 'CREATE_LOCK_INVOICE',
        idempotencyKey: `create-invoice:${commitmentId}:${paymentHash}`,
        actor,
        nowMs,
        paymentHash,
        invoiceExpiresAtMs: expiry.expiresAtMs,
      });

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      await this.organiserNode.cancelInvoice({ payment_hash: paymentHash }).catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    return {
      payment_hash: paymentHash,
      invoice_address: invRes.invoice_address,
      amount_raw: amountShannons.toString(),
      asset: meta.asset,
      fiber_status: 'Open',
      final_expiry_at: new Date(expiry.expiresAtMs),
    };
  }

  /**
   * Path C (Judge Sandbox): pay a real hold invoice on testnet from the funded attendee sandbox node.
   */
  async sandboxPayHoldInvoice(commitmentId: string) {
    const inv = await this.createOrGetLockInvoice(commitmentId, {
      kind: 'attendee',
      id: 'judge-sandbox',
    });

    const current = await this.organiserNode.getInvoice({
      payment_hash: inv.payment_hash as HexString,
    });

    if (current.status === 'Open') {
      await this.ensureSandboxMeshConnected().catch(() => undefined);
      await this.attendeeSandboxNode.sendPayment({ invoice: inv.invoice_address });
    }

    // Poll organiser node up to 15s for Received status
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      const check = await this.organiserNode.getInvoice({
        payment_hash: inv.payment_hash as HexString,
      });
      if (check.status === 'Received') {
        await this.syncInvoiceState(commitmentId);
        return { status: 'Received', paymentHash: inv.payment_hash };
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error('Timed out waiting for hold invoice to reach Received on Fiber testnet');
  }

  /**
   * Poll Fiber node for current invoice status and drive state machine accordingly.
   */
  async syncInvoiceState(commitmentId: string): Promise<CommitmentRecord | null> {
    const res = await this.pool.query<{
      state: CommitmentState;
      payment_hash: string | null;
    }>('SELECT state, payment_hash FROM commitments WHERE id = $1', [commitmentId]);
    const row = res.rows[0];
    if (!row || !row.payment_hash) return null;

    const inv = await this.organiserNode.getInvoice({
      payment_hash: row.payment_hash as HexString,
    });

    await this.pool.query(
      'UPDATE invoices SET fiber_status = $2, updated_at = NOW() WHERE payment_hash = $1',
      [row.payment_hash, inv.status],
    );

    const nowMs = Date.now();
    const sys: TransitionActor = { kind: 'system', id: 'invoice-watcher' };

    if (row.state === 'LOCK_PENDING') {
      if (inv.status === 'Received') {
        const resLocked = await this.applyTransition(commitmentId, {
          action: 'LOCK_CONFIRMED',
          idempotencyKey: `watch:locked:${commitmentId}:${row.payment_hash}`,
          actor: sys,
          nowMs,
        });
        if (resLocked.changed) {
          await this.notifyCommitmentLifecycle(commitmentId, 'lock_receipt').catch(() => undefined);
        }
        return resLocked.commitment;
      }
      if (inv.status === 'Expired' || inv.status === 'Cancelled') {
        return (
          await this.applyTransition(commitmentId, {
            action: 'LOCK_EXPIRED_UNPAID',
            idempotencyKey: `watch:timeout:${commitmentId}:${row.payment_hash}`,
            actor: sys,
            nowMs,
          })
        ).commitment;
      }
    }

    if ((row.state === 'LOCKED' || row.state === 'NO_SHOW') && inv.status === 'Expired') {
      return (
        await this.applyTransition(commitmentId, {
          action: 'HOLD_EXPIRED',
          idempotencyKey: `watch:expired:${commitmentId}:${row.payment_hash}`,
          actor: sys,
          nowMs,
        })
      ).commitment;
    }

    if (row.state === 'RELEASING' && inv.status === 'Cancelled') {
      return (
        await this.applyTransition(commitmentId, {
          action: 'CONFIRM_RELEASED',
          idempotencyKey: `confirm-release:${commitmentId}:${row.payment_hash}`,
          actor: sys,
          nowMs,
        })
      ).commitment;
    }

    if (row.state === 'SETTLING' && inv.status === 'Paid') {
      return (
        await this.applyTransition(commitmentId, {
          action: 'CONFIRM_FORFEITED',
          idempotencyKey: `confirm-forfeit:${commitmentId}:${row.payment_hash}`,
          actor: sys,
          nowMs,
        })
      ).commitment;
    }

    return null;
  }

  /** Generate a 30s rotating HMAC venue QR token (`CHK-01`). */
  generateVenueQrToken(eventId: string, nowMs = Date.now()): { token: string; expiresAtMs: number } {
    const bucket = Math.floor(nowMs / 30_000);
    const sig = createHmac('sha256', this.config.checkinHmacSecret)
      .update(`venue:${eventId}:${bucket}`)
      .digest('hex')
      .slice(0, 24);
    return {
      token: `${bucket}.${sig}`,
      expiresAtMs: (bucket + 1) * 30_000,
    };
  }

  verifyVenueQrToken(eventId: string, token: string, nowMs = Date.now()): boolean {
    const [bucketStr, sig] = token.split('.');
    const bucket = Number(bucketStr);
    if (!Number.isInteger(bucket) || !sig) return false;
    const currentBucket = Math.floor(nowMs / 30_000);
    // Allow current or immediately previous 30s window for clock/scan grace
    if (bucket < currentBucket - 1 || bucket > currentBucket) return false;
    const expected = createHmac('sha256', this.config.checkinHmacSecret)
      .update(`venue:${eventId}:${bucket}`)
      .digest('hex')
      .slice(0, 24);
    return sig === expected;
  }

  /** Generate signed personal attendee QR token bound to registration secret nonce (`CHK-02`). */
  generatePersonalQrToken(commitmentId: string, eventId: string, secretNonce: string): string {
    const sig = createHmac('sha256', this.config.checkinHmacSecret)
      .update(`ticket:${commitmentId}:${eventId}:${secretNonce}`)
      .digest('hex')
      .slice(0, 20);
    return `hasp1.${commitmentId}.${sig}`;
  }

  verifyPersonalQrToken(
    token: string,
    commitmentId: string,
    eventId: string,
    secretNonce: string,
  ): boolean {
    return token.trim() === this.generatePersonalQrToken(commitmentId, eventId, secretNonce);
  }

  /**
   * Check in attendee (`manual_override`, `venue_qr`, or `staff_scan`) and immediately release hold via cancel_invoice.
   * Enforces single-use nonces against forwarded/replayed QRs (`CHK-01`/`CHK-02`).
   */
  async checkInAndRelease(params: {
    commitmentId: string;
    method: 'venue_qr' | 'staff_scan' | 'manual_override' | 'online_code';
    actor: TransitionActor;
    venueToken?: string;
    personalToken?: string;
    onlineCode?: string;
    overrideReason?: string;
    softSignals?: Record<string, unknown>;
  }) {
    const infoRes = await this.pool.query<{
      state: CommitmentState;
      payment_hash: string | null;
      event_id: string;
      checkin_secret_nonce: string;
      event_ends_at: Date;
      grace_ends_at: Date;
      online_checkin_code: string | null;
      no_deposit: boolean;
    }>(
      `SELECT c.state, c.payment_hash, r.event_id, r.checkin_secret_nonce, c.event_ends_at, c.grace_ends_at, e.online_checkin_code,
              (e.mode='baseline_off' OR r.deposit_waived OR r.experiment_arm='reminder_only') IS TRUE AS no_deposit
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       JOIN events e ON e.id = r.event_id
       WHERE c.id = $1`,
      [params.commitmentId],
    );
    const info = infoRes.rows[0];
    if (!info) throw new Error('Commitment not found');

    if (info.state === 'CHECKED_IN' || info.state === 'RELEASING' || info.state === 'RELEASED') {
      throw new Error('Already checked in. Open the ticket for the latest status.');
    }

    // REGISTERED also covers guests waiting for a future deposit window.
    // Reject before consuming the venue code or recording attendance.
    const state = info.state === 'LOCK_PENDING'
      ? (await this.syncInvoiceState(params.commitmentId))?.state
      : info.state;
    if (state !== 'LOCKED' && !(state === 'REGISTERED' && info.no_deposit)) {
      throw new Error('This ticket is not ready for check-in. Check your reservation status.');
    }
    if (Date.now() > info.grace_ends_at.getTime()) throw new Error('Check-in has ended.');

    let tokenRef: string | null = null;
    if (params.method === 'venue_qr') {
      if (!params.venueToken || !this.verifyVenueQrToken(info.event_id, params.venueToken)) {
        throw new Error('Invalid or expired rotating venue QR token');
      }
      tokenRef = params.venueToken;
    } else if (params.method === 'staff_scan') {
      if (
        !params.personalToken ||
        !this.verifyPersonalQrToken(
          params.personalToken,
          params.commitmentId,
          info.event_id,
          info.checkin_secret_nonce,
        )
      ) {
        throw new Error('Invalid or forged personal ticket QR token');
      }
      tokenRef = params.personalToken;
    } else if (params.method === 'online_code') {
      const expected = info.online_checkin_code?.trim().toUpperCase();
      const submitted = params.onlineCode?.trim().toUpperCase();
      if (!expected) {
        throw new Error('Organiser has not revealed the live session check-in code yet');
      }
      if (!submitted || submitted !== expected) {
        throw new Error('Incorrect online session check-in code');
      }
      tokenRef = submitted;
    }

    if (params.method === 'manual_override' && !params.overrideReason?.trim()) {
      throw new Error('Manual override requires a mandatory reason');
    }

    if (tokenRef) {
      const nonceInput =
        params.method === 'venue_qr'
          ? `venue:${params.commitmentId}:${tokenRef}`
          : `ticket:${params.commitmentId}:${tokenRef}`;
      const nonceHash = createHash('sha256').update(nonceInput).digest('hex');
      const nonceInsert = await this.pool.query<{ nonce_hash: string }>(
        `INSERT INTO used_checkin_nonces (nonce_hash, event_id, expires_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (nonce_hash) DO NOTHING
         RETURNING nonce_hash`,
        [nonceHash, info.event_id, new Date(info.grace_ends_at.getTime() + 24 * 3600_000)],
      );
      if (nonceInsert.rowCount === 0) {
        throw new Error('Check-in token replay rejected');
      }
    }

    const nowMs = Date.now();
    const checkinId = randomUUID();

    const existingCheckin = await this.pool.query<{ id: string }>(
      'SELECT id FROM checkins WHERE commitment_id = $1',
      [params.commitmentId],
    );
    const resolvedCheckinId = existingCheckin.rows[0]?.id ?? checkinId;
    if (!existingCheckin.rows[0]) {
      await this.pool.query(
        `INSERT INTO checkins (id, commitment_id, event_id, method, token_id, override_reason, soft_signals)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
         ON CONFLICT (commitment_id) DO NOTHING`,
        [
          resolvedCheckinId,
          params.commitmentId,
          info.event_id,
          params.method,
          tokenRef,
          params.overrideReason ?? null,
          JSON.stringify(params.softSignals ?? {}),
        ],
      );
    }

    await this.applyTransition(params.commitmentId, {
      action: 'CHECK_IN',
      idempotencyKey: `checkin:${params.commitmentId}`,
      actor: params.actor,
      nowMs,
      checkinId: resolvedCheckinId,
      reason: params.overrideReason,
    });

    await this.applyTransition(params.commitmentId, {
      action: 'BEGIN_RELEASE',
      idempotencyKey: `begin-release:${params.commitmentId}`,
      actor: { kind: 'system', id: 'release-worker' },
      nowMs: Date.now(),
    });

    let release: { invoiceStatus: string; releaseLatencyMs: number; refundFallbackUsed: boolean };
    if (info.payment_hash) {
      release = await this.releaseHoldOnNode(
        params.commitmentId,
        `confirm-release:${params.commitmentId}`,
      );
    } else {
      await this.applyTransition(params.commitmentId, {
        action: 'CONFIRM_RELEASED',
        idempotencyKey: `confirm-release-nodep:${params.commitmentId}`,
        actor: { kind: 'system', id: 'release-worker' },
        nowMs: Date.now(),
        reason: 'Attendance confirmed (deposit waived / control arm)',
      });
      release = { invoiceStatus: 'NoDeposit', releaseLatencyMs: 0, refundFallbackUsed: false };
    }

    await updateReliabilityForCommitment(this.pool, params.commitmentId, 'show').catch(() => undefined);

    if (await isFeatureFlagEnabled(this.pool, 'ckb_attestation', true).catch(() => false)) {
      await createOrGetCkbAttestation({
        pool: this.pool,
        config: this.config,
        commitmentId: params.commitmentId,
      }).catch(() => undefined);
    }

    await this.notifyCommitmentLifecycle(params.commitmentId, 'release_receipt', {
      releaseLatencyMs: release.releaseLatencyMs,
    }).catch(() => undefined);

    return {
      commitmentId: params.commitmentId,
      ...release,
    };
  }

  /** Shared helper to cancel a Fiber hold invoice (with ENG-07 fallback if enabled) and transition to RELEASED. */
  private async releaseHoldOnNode(
    commitmentId: string,
    idempotencyPrefix: string,
  ): Promise<{ invoiceStatus: string; releaseLatencyMs: number; refundFallbackUsed: boolean }> {
    const latest = await this.pool.query<{ payment_hash: string }>(
      'SELECT payment_hash FROM commitments WHERE id = $1',
      [commitmentId],
    );
    const paymentHash = latest.rows[0]?.payment_hash as HexString | undefined;
    if (!paymentHash) throw new Error('Missing payment_hash on release');

    const t0 = performance.now();
    let invoiceStatus: string;
    let refundFallbackUsed = false;

    try {
      const cancelRes = await this.organiserNode.cancelInvoice({ payment_hash: paymentHash });
      invoiceStatus = cancelRes.status;
    } catch (cancelErr) {
      if (!this.config.enableRefundFallback) {
        throw cancelErr;
      }
      const fallback = await this.refundByPaymentFallback(commitmentId, paymentHash);
      invoiceStatus = fallback.invoiceStatus;
      refundFallbackUsed = true;
    }

    const releaseLatencyMs = Math.max(1, Math.round(performance.now() - t0));

    await this.pool.query(
      'UPDATE invoices SET fiber_status = $2, updated_at = NOW() WHERE payment_hash = $1',
      [paymentHash, invoiceStatus],
    );

    if (invoiceStatus === 'Cancelled' || refundFallbackUsed) {
      await this.applyTransition(
        commitmentId,
        {
          action: 'CONFIRM_RELEASED',
          idempotencyKey: `confirm-release:${commitmentId}:${paymentHash}`,
          actor: { kind: 'system', id: 'release-worker' },
          nowMs: Date.now(),
        },
        { releaseLatencyMs },
      );
    }

    return { invoiceStatus, releaseLatencyMs, refundFallbackUsed };
  }

  /**
   * ENG-07 (feature-flagged): settle hold invoice and refund attendee via normal Fiber payment.
   */
  async refundByPaymentFallback(
    commitmentId: string,
    paymentHash: HexString,
    refundInvoiceAddress?: string,
  ): Promise<{ invoiceStatus: string; payoutId: string }> {
    const invRow = await this.pool.query<{
      preimage_ciphertext_b64: string;
      preimage_iv_b64: string;
      preimage_auth_tag_b64: string;
      preimage_key_version: string;
      amount_raw: string;
      asset: string;
      organisation_id: string;
      event_id: string;
    }>(
      `SELECT i.preimage_ciphertext_b64, i.preimage_iv_b64, i.preimage_auth_tag_b64, i.preimage_key_version,
              i.amount_raw, i.asset, e.organisation_id, e.id AS event_id
       FROM invoices i
       JOIN commitments c ON c.id = i.commitment_id
       JOIN registrations r ON r.id = c.registration_id
       JOIN events e ON e.id = r.event_id
       WHERE i.commitment_id = $1`,
      [commitmentId],
    );
    const inv = invRow.rows[0];
    if (!inv) throw new Error('Invoice missing for ENG-07 refund fallback');

    const preimageHex = decryptPreimage(
      {
        paymentHash,
        ciphertextB64: inv.preimage_ciphertext_b64,
        ivB64: inv.preimage_iv_b64,
        authTagB64: inv.preimage_auth_tag_b64,
        keyVersion: inv.preimage_key_version,
      },
      this.config.preimageMasterKeyHex,
    );

    await this.organiserNode.settleInvoice({
      payment_hash: paymentHash,
      payment_preimage: preimageHex,
    });

    const payoutId = randomUUID();
    let payoutStatus: 'PENDING' | 'SUBMITTED' = 'PENDING';
    let refundHash: string | null = null;

    if (refundInvoiceAddress) {
      const pay = await this.organiserNode.sendPayment({ invoice: refundInvoiceAddress });
      refundHash = pay.payment_hash;
      payoutStatus = 'SUBMITTED';
    }

    await this.pool.query(
      `INSERT INTO payouts (id, organisation_id, event_id, commitment_id, kind, destination, amount_raw, asset, status, fiber_payment_hash)
       VALUES ($1, $2, $3, $4, 'refund_fallback', $5, $6, $7, $8, $9)`,
      [
        payoutId,
        inv.organisation_id,
        inv.event_id,
        commitmentId,
        refundInvoiceAddress ?? 'pending-attendee-invoice',
        inv.amount_raw,
        inv.asset,
        payoutStatus,
        refundHash,
      ],
    );
    await this.pool.query(
      'UPDATE commitments SET refund_fallback_used = TRUE, updated_at = NOW() WHERE id = $1',
      [commitmentId],
    );

    return { invoiceStatus: 'Paid', payoutId };
  }

  // Never reassign a seat until the node has resolved its outstanding request.
  private async closePendingInvoice(id: string) {
    const result = await this.pool.query<{payment_hash: HexString}>(
      "SELECT payment_hash FROM commitments WHERE id=$1 AND state='LOCK_PENDING'", [id],
    );
    const hash = result.rows[0]?.payment_hash;
    if (!hash) return;
    const invoice = await this.organiserNode.getInvoice({ payment_hash: hash });
    if (invoice.status === 'Open') await this.organiserNode.cancelInvoice({ payment_hash: hash });
    await this.syncInvoiceState(id);
  }

  /**
   * Early cancel before cutoff -> release hold via cancel_invoice, free registration seat & promote waitlist.
   */
  async cancelEarlyAndRelease(commitmentId: string, actor: TransitionActor) {
    const prior = (await this.pool.query(
      `SELECT c.state, c.release_latency_ms, r.event_id, i.fiber_status,
              EXISTS(SELECT 1 FROM audit_log WHERE commitment_id=c.id AND action='CANCEL_EARLY') AS early
       FROM commitments c JOIN registrations r ON r.id=c.registration_id
       LEFT JOIN invoices i ON i.payment_hash=c.payment_hash WHERE c.id=$1`, [commitmentId],
    )).rows[0];
    if (!prior) throw new Error('Commitment not found');
    if (prior.early && prior.state === 'RELEASED') {
      return {commitmentId, invoiceStatus:prior.fiber_status, releaseLatencyMs:prior.release_latency_ms};
    }
    if (!prior.early) {
      await this.applyTransition(commitmentId, {
        action:'CANCEL_EARLY', idempotencyKey:'cancel-early:'+commitmentId, actor, nowMs:Date.now(),
      });
    }
    if (!prior.early || prior.state !== 'RELEASING') {
      await this.applyTransition(commitmentId, {
        action:'BEGIN_RELEASE', idempotencyKey:'begin-release-early:'+commitmentId,
        actor:{kind:'system',id:'release-worker'}, nowMs:Date.now(),
      });
    }
    const release = await this.releaseHoldOnNode(commitmentId, 'confirm-release-early:'+commitmentId);
    if (release.invoiceStatus !== 'Cancelled' && !release.refundFallbackUsed) {
      throw new Error('Waiting for the deposit release.');
    }
    await this.promoteNextWaitlisted(prior.event_id).catch(() => undefined);

    await this.notifyCommitmentLifecycle(commitmentId, 'release_receipt', {
      releaseLatencyMs: release.releaseLatencyMs,
    }).catch(() => undefined);

    return { commitmentId, ...release };
  }

  /**
   * Drop an unpaid RSVP seat (`REGISTERED`, `INVITED_TO_LOCK`, or `LOCK_FAILED`), freeing inventory and promoting waitlist (`P2-04`).
   */
  async dropSeatAndPromote(commitmentId: string, actor: TransitionActor) {
    const meta = await this.pool.query<{
      state: CommitmentState;
      registration_id: string;
      event_id: string;
    }>(
      `SELECT c.state, r.id AS registration_id, r.event_id
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       WHERE c.id = $1`,
      [commitmentId],
    );
    const row = meta.rows[0];
    if (!row) throw new Error('Commitment not found');
    if (row.state === 'LOCK_PENDING') {
      await this.closePendingInvoice(commitmentId);
      const status = await this.pool.query('SELECT state FROM commitments WHERE id=$1',[commitmentId]);
      row.state = status.rows[0].state;
      if (row.state === 'LOCK_TIMEOUT') await this.promoteNextWaitlisted(row.event_id);
    }
    if (row.state === 'LOCK_TIMEOUT') return { commitmentId, dropped: true };
    if (row.state === 'LOCKED') {
      return this.cancelEarlyAndRelease(commitmentId, actor);
    }

    await this.applyTransition(commitmentId, {
      action: 'LOCK_EXPIRED_UNPAID',
      idempotencyKey: `drop-seat:${commitmentId}`,
      actor,
      nowMs: Date.now(),
      reason: 'Attendee released seat before locking deposit',
    });

    const promoted = await this.promoteNextWaitlisted(row.event_id);
    return { commitmentId, dropped: true, promoted };
  }

  /**
   * Atomically promote the earliest WAITLISTED attendee under the event lock so concurrent drops cannot double-promote (`P2-04`).
   */
  async promoteNextWaitlisted(eventId: string): Promise<{ promotedCommitmentId: string | null }> {
    const client = await this.pool.connect();
    let promotedCommitmentId: string | null = null;
    try {
      await client.query('BEGIN');
      const evRes = await client.query<{
        ends_at: Date;
        id: string;
        capacity: number|null;
        status: string;
        mode: string;
      }>('SELECT id, capacity, status, mode, ends_at FROM events WHERE id = $1 FOR UPDATE', [eventId]);
      const ev = evRes.rows[0];
      if (!ev || ev.status !== 'published' || ev.ends_at.getTime() <= Date.now()) {
        await client.query('COMMIT');
        return { promotedCommitmentId: null };
      }

      const activeRes = await client.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM registrations
         WHERE event_id = $1 AND status IN ('REGISTERED', 'PROMOTED')`,
        [eventId],
      );
      if (ev.capacity===null || activeRes.rows[0]!.cnt >= ev.capacity) {
        await client.query('COMMIT');
        return { promotedCommitmentId: null };
      }

      const nextRes = await client.query<{ reg_id: string; cmt_id: string; waived: boolean }>(
        `SELECT r.id AS reg_id, c.id AS cmt_id,
                (r.deposit_waived OR r.experiment_arm='reminder_only') AS waived
         FROM registrations r
         JOIN commitments c ON c.registration_id = r.id
         WHERE r.event_id = $1 AND r.status = 'WAITLISTED' AND c.state = 'WAITLISTED'
         ORDER BY r.waitlist_position ASC NULLS LAST, r.created_at ASC, r.id ASC
         FOR UPDATE OF c, r
         LIMIT 1`,
        [eventId],
      );
      const next = nextRes.rows[0];
      if (!next) {
        await client.query('COMMIT');
        return { promotedCommitmentId: null };
      }

      const waived = ev.mode === 'baseline_off' || next.waived;
      const claimExpiresAt = waived ? null : new Date(Math.min(ev.ends_at.getTime(), Date.now() + 2 * 3600_000));
      await client.query(
        `UPDATE registrations
         SET status = 'PROMOTED', waitlist_position = NULL, claim_expires_at = $2, updated_at = NOW()
         WHERE id = $1`,
        [next.reg_id, claimExpiresAt],
      );
      promotedCommitmentId = next.cmt_id;
      await this.transitionInTransaction(client, promotedCommitmentId, {
        action: waived ? 'PROMOTE_WITHOUT_DEPOSIT' : 'PROMOTE_FROM_WAITLIST',
        idempotencyKey: `promote:${promotedCommitmentId}`,
        actor: { kind: 'system', id: 'waitlist-promoter' },
        nowMs: Date.now(),
        reason: 'Promoted from waitlist as a seat opened',
      });
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    if (promotedCommitmentId) {
      await this.notifyCommitmentLifecycle(promotedCommitmentId, 'waitlist_promoted').catch(
        () => undefined,
      );
    }

    return { promotedCommitmentId };
  }

  /**
   * Forgive a LOCKED or NO_SHOW commitment via DISPUTED -> RELEASING -> RELEASED (`P2-07` / `ORG-12`).
   */
  async forgiveNoShow(commitmentId: string, actor: TransitionActor, reason: string) {
    if (!reason?.trim()) {
      throw new Error('Mandatory reason required to forgive/override a commitment.');
    }
    const nowMs = Date.now();
    await this.applyTransition(commitmentId, {
      action: 'OPEN_DISPUTE',
      idempotencyKey: `forgive-dispute:${commitmentId}`,
      actor,
      nowMs,
      reason,
    });
    await this.applyTransition(commitmentId, {
      action: 'RESOLVE_RELEASE',
      idempotencyKey: `forgive-resolve:${commitmentId}`,
      actor,
      nowMs: Date.now(),
      reason,
    });

    const release = await this.releaseHoldOnNode(
      commitmentId,
      `confirm-forgive-release:${commitmentId}`,
    );
    await this.notifyCommitmentLifecycle(commitmentId, 'release_receipt', {
      releaseLatencyMs: release.releaseLatencyMs,
    }).catch(() => undefined);

    return { commitmentId, ...release };
  }

  /**
   * Forfeit a no-show commitment (`settle_invoice`) enforcing grace-period & pre-expiry guards in @hasp/engine.
   */
  async forfeitNoShow(commitmentId: string, actor: TransitionActor, reason?: string) {
    const nowMs = Date.now();
    const currentRes = await this.pool.query<{ state: CommitmentState }>(
      'SELECT state FROM commitments WHERE id = $1',
      [commitmentId],
    );
    if (currentRes.rows[0]?.state === 'FORFEITED' || currentRes.rows[0]?.state === 'PAID_OUT') {
      return { commitmentId, invoiceStatus: 'Paid' };
    }
    if (currentRes.rows[0]?.state === 'LOCKED') {
      await this.applyTransition(commitmentId, {
        action: 'MARK_NO_SHOW',
        idempotencyKey: `noshow:${commitmentId}`,
        actor,
        nowMs,
        reason,
      });
    }

    await this.applyTransition(commitmentId, {
      action: 'BEGIN_SETTLE',
      idempotencyKey: `begin-settle:${commitmentId}`,
      actor,
      nowMs: Date.now(),
      safetyMarginMs: this.config.safetyMarginMs,
    });

    const invRow = await this.pool.query<{
      payment_hash: string;
      preimage_ciphertext_b64: string;
      preimage_iv_b64: string;
      preimage_auth_tag_b64: string;
      preimage_key_version: string;
    }>(
      `SELECT payment_hash, preimage_ciphertext_b64, preimage_iv_b64, preimage_auth_tag_b64, preimage_key_version
       FROM invoices WHERE commitment_id = $1`,
      [commitmentId],
    );
    const inv = invRow.rows[0];
    if (!inv) throw new Error('Invoice missing for commitment');

    const preimageHex = decryptPreimage(
      {
        paymentHash: inv.payment_hash as HexString,
        ciphertextB64: inv.preimage_ciphertext_b64,
        ivB64: inv.preimage_iv_b64,
        authTagB64: inv.preimage_auth_tag_b64,
        keyVersion: inv.preimage_key_version,
      },
      this.config.preimageMasterKeyHex,
    );

    await this.organiserNode.settleInvoice({
      payment_hash: inv.payment_hash as HexString,
      payment_preimage: preimageHex,
    });

    // Remember Spike S7: get_invoice flips Received -> Paid asynchronously (~100ms-1s)
    const deadline = Date.now() + 10_000;
    let finalStatus = 'Received';
    while (Date.now() < deadline) {
      const check = await this.organiserNode.getInvoice({
        payment_hash: inv.payment_hash as HexString,
      });
      finalStatus = check.status;
      if (check.status === 'Paid') break;
      await new Promise((r) => setTimeout(r, 150));
    }

    await this.pool.query(
      'UPDATE invoices SET fiber_status = $2, updated_at = NOW() WHERE payment_hash = $1',
      [inv.payment_hash, finalStatus],
    );

    if (finalStatus === 'Paid') {
      await this.applyTransition(commitmentId, {
        action: 'CONFIRM_FORFEITED',
        idempotencyKey: `confirm-forfeit:${commitmentId}:${inv.payment_hash}`,
        actor: { kind: 'system', id: 'settlement-worker' },
        nowMs: Date.now(),
      });
      await updateReliabilityForCommitment(this.pool, commitmentId, 'noshow').catch(() => undefined);
      await this.notifyCommitmentLifecycle(commitmentId, 'forfeit_notice').catch(() => undefined);
    }

    return { commitmentId, invoiceStatus: finalStatus };
  }

  /** Batch-settle eligible NO_SHOW commitments for an event (`P2-07`). */
  async batchSettleNoShows(eventId: string, actor: TransitionActor, reason?: string) {
    const rows = await this.pool.query<{ id: string }>(
      `SELECT c.id
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       WHERE r.event_id = $1 AND c.state IN ('LOCKED', 'NO_SHOW') AND NOW() >= c.grace_ends_at`,
      [eventId],
    );
    let settledCount = 0;
    let skippedCount = 0;
    const errors: Array<{ commitmentId: string; error: string }> = [];
    for (const row of rows.rows) {
      try {
        const res = await this.forfeitNoShow(
          row.id,
          actor,
          reason ?? 'Batch resolution after grace period',
        );
        if (res.invoiceStatus === 'Paid') settledCount += 1;
        else skippedCount += 1;
      } catch (err) {
        skippedCount += 1;
        errors.push({
          commitmentId: row.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return { total: rows.rows.length, settledCount, skippedCount, errors };
  }

  /**
   * Cancel entire event & release every active Fiber hold cleanly (`P2-08` / `ORG-13`).
   */
  async cancelEventAndReleaseAll(eventId: string, actor: TransitionActor, reason?: string) {
    await this.pool.query(
      `UPDATE events SET status = 'cancelled', updated_at = NOW() WHERE id = $1`,
      [eventId],
    );

    const pending = await this.pool.query<{id:string}>(
      `SELECT c.id FROM commitments c JOIN registrations r ON c.registration_id=r.id
       WHERE r.event_id=$1 AND c.state='LOCK_PENDING'`, [eventId],
    );
    let failedCount = 0;
    for (const row of pending.rows) {
      try { await this.closePendingInvoice(row.id); } catch { failedCount++; }
    }
    const lockedRows = await this.pool.query<{ id: string }>(
      `SELECT c.id
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       WHERE r.event_id = $1 AND c.state IN ('LOCKED', 'NO_SHOW', 'RELEASING')`,
      [eventId],
    );

    let releasedCount = 0;

    for (const row of lockedRows.rows) {
      try {
        await this.applyTransition(row.id, {
          action: 'EVENT_CANCELLED',
          idempotencyKey: `event-cancel:${eventId}:${row.id}`,
          actor,
          nowMs: Date.now(),
          reason: reason ?? 'Event cancelled by organiser',
        }).catch(() => undefined);

        await this.applyTransition(row.id, {
          action: 'BEGIN_RELEASE',
          idempotencyKey: `event-cancel-begin-release:${row.id}`,
          actor: { kind: 'system', id: 'event-cancel-worker' },
          nowMs: Date.now(),
        }).catch(() => undefined);

        const release = await this.releaseHoldOnNode(row.id, `event-cancel-release:${row.id}`);
        if (release.invoiceStatus === 'Cancelled' || release.refundFallbackUsed) {
          releasedCount += 1;
        }
        await this.notifyCommitmentLifecycle(row.id, 'event_cancelled', {
          releaseLatencyMs: release.releaseLatencyMs,
        }).catch(() => undefined);
      } catch {
        failedCount += 1;
      }
    }

    const unpaidRows = await this.pool.query<{ id: string }>(
      `SELECT c.id FROM commitments c JOIN registrations r ON r.id=c.registration_id
       WHERE r.event_id=$1 AND c.state IN ('REGISTERED','WAITLISTED','INVITED_TO_LOCK','LOCK_FAILED')`,
      [eventId],
    );
    let cancelledUnpaidCount = 0;
    for (const row of unpaidRows.rows) {
      try {
        const result = await this.applyTransition(row.id, {
          action: 'LOCK_EXPIRED_UNPAID', idempotencyKey: 'event-cancel-unpaid:'+row.id,
          actor, nowMs: Date.now(), reason: 'Event cancelled by organiser',
        });
        if (result.changed) cancelledUnpaidCount++;
      } catch { failedCount++; }
    }

    return {
      eventId,
      totalLockedOrHeld: lockedRows.rows.length,
      releasedCount,
      failedCount,
      cancelledUnpaidCount,
    };
  }

  /** Send transactional email / calendar notification for a commitment lifecycle step (`P2-12`). */
  async notifyCommitmentLifecycle(
    commitmentId: string,
    template:
      | 'rsvp_confirmation'
      | 'waitlist_joined'
      | 'waitlist_promoted'
      | 'lock_reminder_24h'
      | 'lock_reminder_3h'
      | 'lock_reminder_manual'
      | 'lock_receipt'
      | 'release_receipt'
      | 'forfeit_notice'
      | 'event_cancelled',
    extra?: { releaseLatencyMs?: number },
  ) {
    const res = await this.pool.query<{
      registration_id: string;
      attendee_name: string;
      attendee_email: string | null;
      claim_expires_at: Date | null;
      asset: string;
      no_deposit: boolean;
      event_title: string;
      event_description: string;
      location_or_url: string;
      starts_at: Date;
      ends_at: Date;
      deposit_amount_shannons: string;
      invoice_expires_at: Date | null;
      slug: string;
    }>(
      `SELECT r.id AS registration_id, r.attendee_name, r.attendee_email, r.claim_expires_at,
              e.title AS event_title, e.description AS event_description, e.location_or_url,
              e.starts_at, e.ends_at, e.deposit_amount_shannons, e.slug, c.invoice_expires_at, e.asset,
              (r.deposit_waived OR COALESCE(r.experiment_arm,'deposit')='reminder_only' OR e.mode='baseline_off' OR e.deposit_amount_shannons=0) AS no_deposit
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       JOIN events e ON e.id = r.event_id
       WHERE c.id = $1`,
      [commitmentId],
    );
    const row = res.rows[0];
    if (!row?.attendee_email) return null;

    const ticketUrl = `${this.config.publicWebUrl}/commitments/${commitmentId}`;
    const ckb = (Number(row.deposit_amount_shannons) / 1e8).toString();
    const ics =
      template === 'rsvp_confirmation' || template === 'lock_receipt'
        ? generateIcsEvent({
            uid: commitmentId,
            title: row.event_title,
            description: `${row.event_description}\nTicket: ${ticketUrl}`,
            location: row.location_or_url || 'Online',
            startsAt: row.starts_at,
            endsAt: row.ends_at,
            url: ticketUrl,
          })
        : undefined;

    const subjects: Record<typeof template, string> = {
      rsvp_confirmation: `Spot reserved: ${row.event_title}`,
      waitlist_joined: `Waitlist confirmation: ${row.event_title}`,
      waitlist_promoted: `Spot opened! Confirm your seat: ${row.event_title}`,
      lock_reminder_24h: `24h reminder — Lock ${ckb} ${row.asset} for ${row.event_title}`,
      lock_reminder_3h: `Final reminder (3h left) — Lock seat for ${row.event_title}`,
      lock_reminder_manual: `Confirm your seat for ${row.event_title}`,
      lock_receipt: `Deposit locked (${ckb} ${row.asset}): ${row.event_title}`,
      release_receipt: `Release update (${ckb} ${row.asset}): ${row.event_title}`,
      forfeit_notice: `No-show forfeit settled: ${row.event_title}`,
      event_cancelled: `Event cancelled: ${row.event_title}`,
    };

    const texts: Record<typeof template, string> = {
      rsvp_confirmation: `Hi ${row.attendee_name}, your seat for ${row.event_title} is reserved. Manage or confirm your seat: ${ticketUrl}`,
      waitlist_joined: `Hi ${row.attendee_name}, ${row.event_title} is currently full. You're on the waitlist — we'll notify you right away if a seat opens: ${ticketUrl}`,
      waitlist_promoted: `Hi ${row.attendee_name}, a seat opened for ${row.event_title}! Confirm your ${ckb} ${row.asset} refundable deposit before ${row.claim_expires_at?.toISOString() ?? 'window closes'}: ${ticketUrl}`,
      lock_reminder_24h: `Hi ${row.attendee_name}, ${row.event_title} starts in ~24 hours. Lock your ${ckb} ${row.asset} refundable deposit to keep your spot: ${ticketUrl}`,
      lock_reminder_3h: `Hi ${row.attendee_name}, ${row.event_title} starts in ~3 hours. Confirm your ${ckb} ${row.asset} refundable deposit now: ${ticketUrl}`,
      lock_reminder_manual: `Hi ${row.attendee_name}, reminder from the organiser: confirm your seat for ${row.event_title}: ${ticketUrl}`,
      lock_receipt: `Hi ${row.attendee_name}, your ${ckb} ${row.asset} deposit is locked on Fiber testnet. Check your ticket for the cancellation deadline and status. ${ticketUrl}`,
      release_receipt: `Hi ${row.attendee_name}, Hasp processed your deposit release for ${row.event_title}. Check the paying wallet for balance availability. ${ticketUrl}`,
      forfeit_notice: `Hi ${row.attendee_name}, check-in grace ended for ${row.event_title} without check-in, so your ${ckb} ${row.asset} deposit was settled per event policy.`,
      event_cancelled: `Hi ${row.attendee_name}, ${row.event_title} was cancelled by the organiser. See your ticket for the current deposit status. ${ticketUrl}`,
    };

    if (row.no_deposit && (template.startsWith('lock_reminder') || template === 'waitlist_promoted' || template === 'release_receipt')) {
      subjects[template] = `Your ticket for ${row.event_title}`;
      texts[template] = `Hi ${row.attendee_name}, no deposit is needed for ${row.event_title}. View your ticket here. ${ticketUrl}`;
    }

    return sendNotificationEmail(this.pool, this.mailer, this.config, {
      registrationId: row.registration_id,
      channel: 'email',
      template,
      recipient: row.attendee_email,
      subject: subjects[template],
      text: texts[template],
      icsContent: ics,
      payload: { commitmentId, eventSlug: row.slug },
    });
  }

  /** Bulk remind unlocked attendees for an event (`P2-05`). */
  async sendBulkReminders(eventId: string): Promise<{ sentCount: number }> {
    const rows = await this.pool.query<{ id: string }>(
      `SELECT c.id
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       WHERE r.event_id = $1 AND c.state IN ('REGISTERED', 'INVITED_TO_LOCK', 'LOCK_PENDING', 'LOCK_FAILED')`,
      [eventId],
    );
    let sentCount = 0;
    for (const row of rows.rows) {
      const sent = await this.notifyCommitmentLifecycle(row.id, 'lock_reminder_manual').catch(
        () => null,
      );
      if (sent) sentCount += 1;
    }
    return { sentCount };
  }

  /**
   * Periodic background reconciliation & scheduler (`P1-06`, `P1-08`, `P2-04`, `P2-12`, `P2-13`).
   */
  async expireOffersAndFillSeats() {
    const due = await this.pool.query<{id:string; state:string}>(
      `SELECT c.id, c.state FROM commitments c
       JOIN registrations r ON r.id=c.registration_id JOIN events e ON e.id=r.event_id
       WHERE e.status='published' AND c.state IN ('INVITED_TO_LOCK','LOCK_FAILED','LOCK_PENDING')
       AND (c.lock_window_closes_at<=NOW() OR (r.status='PROMOTED' AND r.claim_expires_at<=NOW()))`,
    );
    for (const row of due.rows) {
      try {
        if (row.state === 'LOCK_PENDING') {
          await this.closePendingInvoice(row.id);
        } else {
          await this.applyTransition(row.id, {
            action:'LOCK_EXPIRED_UNPAID', idempotencyKey:'deadline:'+row.id,
            actor:{kind:'system',id:'scheduler'}, nowMs:Date.now(), reason:'Reservation window closed',
          });
        }
      } catch {
        // Concurrent changes are re-evaluated on the next tick, never free a seat on error.
        continue;
      }
    }
    // Repair vacancies after interrupted cancellations, including invoice watcher timeouts.
    const vacancies = await this.pool.query<{id:string}>(
      `SELECT e.id FROM events e JOIN registrations r ON r.event_id=e.id
       WHERE e.status='published' AND e.ends_at>NOW()
       GROUP BY e.id HAVING BOOL_OR(r.status='WAITLISTED')
       AND COUNT(*) FILTER (WHERE r.status IN ('REGISTERED','PROMOTED'))<e.capacity`,
    );
    for (const row of vacancies.rows) await this.promoteNextWaitlisted(row.id);
  }

  async runQueuedJobs() {
    // Claim one at a time. Never replay a payment or an ambiguous mail delivery.
    for (let n=0;n<30;n++) {
      const {rows:[job]}=await this.pool.query<{
        id:string;job_type:'reconcile'|'lock_reminder_24h'|'lock_reminder_3h';idempotency_key:string
      }>(`UPDATE jobs SET status='RUNNING',attempts=attempts+1,updated_at=NOW()
          WHERE id=(SELECT id FROM jobs WHERE status='PENDING' AND run_at<=NOW()
            AND job_type IN ('reconcile','lock_reminder_24h','lock_reminder_3h')
            ORDER BY run_at,id FOR UPDATE SKIP LOCKED LIMIT 1)
          RETURNING id,job_type,idempotency_key`);
      if(!job)break;
      try {
        if(job.job_type==='reconcile'){
          await reconcilePayouts(this.pool,this.organiserNode,this);
          await runReconciliation(this.pool,this.organiserNode);
        }else{
          const id=job.idempotency_key.split(':')[1];
          if(!id)throw new Error('Missing reservation');
          const eligible=await this.pool.query(
            `SELECT 1 FROM commitments c JOIN registrations r ON r.id=c.registration_id
             JOIN events e ON e.id=r.event_id
             LEFT JOIN notification_preferences p ON p.subject_key=LOWER(r.attendee_email)
             WHERE c.id=$1 AND e.status='published' AND e.mode<>'baseline_off'
               AND c.state IN ('REGISTERED','INVITED_TO_LOCK') AND NOW()<e.starts_at
               AND ($2='lock_reminder_3h' OR NOW()<e.starts_at-interval '3 hours')
               AND COALESCE(p.reminders_enabled,true) AND COALESCE(p.email_enabled,true)
               AND NOT COALESCE(r.deposit_waived,false)
               AND COALESCE(r.experiment_arm,'deposit')<>'reminder_only'
               AND NOT EXISTS (SELECT 1 FROM notifications WHERE registration_id=r.id
                 AND template=$2 AND status IN ('SENT','SIMULATED'))`,[id,job.job_type]);
          if(eligible.rowCount){
            const result=await this.notifyCommitmentLifecycle(id,job.job_type);
            if(result?.status==='FAILED')throw new Error('Reminder delivery failed');
          }
        }
        await this.pool.query("UPDATE jobs SET status='DONE',updated_at=NOW(),last_error=NULL WHERE id=$1",[job.id]);
      } catch {
        await this.pool.query("UPDATE jobs SET status='FAILED',updated_at=NOW(),last_error='Review delivery or reconciliation before retrying' WHERE id=$1",[job.id]);
      }
    }
  }

  private nextMeshCheck = 0;

  async runSchedulerTick(): Promise<void> {
    const now = new Date();
    const nowMs = now.getTime();
    const sys: TransitionActor = { kind: 'system', id: 'scheduler' };

    // Peer probes generate four full evidence records. Keep deposit deadlines
    // on the normal tick and check idle connectivity separately.
    if (nowMs >= this.nextMeshCheck) {
      this.nextMeshCheck = nowMs + 60000;
      await this.ensureSandboxMeshConnected().catch(() => { this.nextMeshCheck = 0; });
    }

    // 1. Open lock windows for REGISTERED commitments whose lock window is now open
    const toInvite = await this.pool.query<{ id: string }>(
      `SELECT c.id
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       JOIN events e ON e.id = r.event_id
       WHERE c.state = 'REGISTERED'
         AND e.status = 'published'
         AND e.mode <> 'baseline_off'
         AND COALESCE(r.experiment_arm, 'deposit') <> 'reminder_only'
         AND COALESCE(r.deposit_waived, FALSE) = FALSE
         AND NOW() >= (c.event_starts_at - (e.lock_window_hours || ' hours')::interval)
         AND NOW() < c.lock_window_closes_at`,
    );
    for (const row of toInvite.rows) {
      await this.applyTransition(row.id, {
        action: 'INVITE_TO_LOCK',
        idempotencyKey: `sched:invite:${row.id}`,
        actor: sys,
        nowMs,
      }).catch(() => undefined);
    }

    await this.expireOffersAndFillSeats();

    // 4. Grace end: mark LOCKED commitments without check-in as NO_SHOW once grace_ends_at has passed
    const graceEnded = await this.pool.query<{ id: string }>(
      `SELECT id FROM commitments
       WHERE state = 'LOCKED'
         AND NOW() >= grace_ends_at`,
    );
    for (const row of graceEnded.rows) {
      await this.applyTransition(row.id, {
        action: 'MARK_NO_SHOW',
        idempotencyKey: `noshow:${row.id}`,
        actor: sys,
        nowMs,
        reason: 'Grace period ended without check-in',
      }).catch(() => undefined);
    }

    // 5. Idempotent T-24h and T-3h lock reminder jobs (`COM-01`)
    for (const win of [
      { hours: 24, template: 'lock_reminder_24h' as const },
      { hours: 3, template: 'lock_reminder_3h' as const },
    ]) {
      const due = await this.pool.query<{ id: string }>(
        `SELECT c.id
         FROM commitments c
         JOIN registrations r ON r.id = c.registration_id
         JOIN events e ON e.id = r.event_id
         WHERE c.state IN ('REGISTERED', 'INVITED_TO_LOCK')
           AND e.status = 'published'
           AND NOW() >= (c.event_starts_at - ($1 || ' hours')::interval)
           AND NOW() < c.event_starts_at`,
        [win.hours],
      );
      for (const row of due.rows) {
        const key = `${win.template}:${row.id}`;
        await this.pool.query(
          `INSERT INTO jobs (id, job_type, run_at, idempotency_key, status)
           VALUES ($1,$2,NOW(),$3,'PENDING') ON CONFLICT (idempotency_key) DO NOTHING`,
          [randomUUID(),win.template,key],
        );
      }
    }

    // 6. Active Fiber invoice sync (LOCK_PENDING, LOCKED, NO_SHOW, RELEASING, SETTLING)
    const active = await this.pool.query<{ id: string }>(
      `SELECT id FROM commitments
       WHERE state IN ('LOCK_PENDING', 'LOCKED', 'NO_SHOW', 'RELEASING', 'SETTLING')
         AND payment_hash IS NOT NULL`,
    );
    for (const row of active.rows) {
      await this.syncInvoiceState(row.id).catch(() => undefined);
    }

    // 7. Periodic reconciliation drift audit (every 60s deduplicated via minute bucket)
    const minuteBucket = Math.floor(nowMs / 60_000);
    await this.pool.query(
      `INSERT INTO jobs (id,job_type,run_at,idempotency_key,status)
       VALUES ($1,'reconcile',NOW(),$2,'PENDING') ON CONFLICT (idempotency_key) DO NOTHING`,
      [randomUUID(),`reconcile:${minuteBucket}`],
    );
    await this.runQueuedJobs();
  }
}
