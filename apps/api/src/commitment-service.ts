import { createHmac, randomUUID } from 'node:crypto';
import type { DbPool } from '@hasp/db';
import {
  computeHoldExpiryDelta,
  decryptPreimage,
  encryptPreimage,
  generatePreimageAndHash,
  transitionCommitment,
  type CommitmentRecord,
  type CommitmentState,
  type TransitionActor,
  type TransitionInput,
} from '@hasp/engine';
import { toHex, type FiberClient, type HexString } from '@hasp/fiber-client';
import type { ApiConfig } from './config.js';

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
  ) {}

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
      const res = await client.query<DbCommitmentRow>(
        'SELECT * FROM commitments WHERE id = $1 FOR UPDATE',
        [commitmentId],
      );
      const row = res.rows[0];
      if (!row) {
        throw new Error(`Commitment ${commitmentId} not found`);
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

      await client.query('COMMIT');
      return { changed: result.changed, commitment: result.commitment };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Create (or return existing idempotent) Fiber hold invoice for a commitment in INVITED_TO_LOCK.
   */
  async createOrGetLockInvoice(commitmentId: string, actor: TransitionActor) {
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

    const nowMs = Date.now();
    const expiry = computeHoldExpiryDelta({
      nowMs,
      eventEndsAtMs: meta.event_ends_at.getTime(),
      graceDurationMs: meta.grace_minutes * 60_000,
      safetyMarginMs: this.config.safetyMarginMs,
      minHoldDeltaMs: this.config.provenMinHoldDeltaMs,
      maxHoldDeltaMs: this.config.provenMaxHoldDeltaMs,
    });

    const { preimageHex, paymentHash } = generatePreimageAndHash();
    const encrypted = encryptPreimage(preimageHex, this.config.preimageMasterKeyHex);

    const amountShannons = BigInt(meta.deposit_amount_shannons);
    const invRes = await this.organiserNode.newInvoice({
      amount: toHex(amountShannons),
      currency: 'Fibt',
      description: `Hasp deposit: ${meta.title.slice(0, 64)}`,
      payment_hash: paymentHash,
      hash_algorithm: 'sha256',
      final_expiry_delta: toHex(expiry.finalExpiryDeltaMs),
      expiry: toHex(Math.max(300, Math.floor(expiry.finalExpiryDeltaMs / 1000))),
      allow_mpp: false,
    });

    if (invRes.invoice.data.payment_hash !== paymentHash) {
      throw new Error('Node returned mismatched payment_hash');
    }

    const invoiceId = randomUUID();
    await this.pool.query(
      `INSERT INTO invoices
       (id, commitment_id, payment_hash, invoice_address, preimage_ciphertext_b64, preimage_iv_b64, preimage_auth_tag_b64, preimage_key_version, amount_raw, asset, fiber_status, final_expiry_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'Open', $11)`,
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
      ],
    );

    await this.applyTransition(commitmentId, {
      action: 'CREATE_LOCK_INVOICE',
      idempotencyKey: `create-invoice:${commitmentId}:${paymentHash}`,
      actor,
      nowMs,
      paymentHash,
      invoiceExpiresAtMs: expiry.expiresAtMs,
    });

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
        return (
          await this.applyTransition(commitmentId, {
            action: 'LOCK_CONFIRMED',
            idempotencyKey: `watch:locked:${commitmentId}:${row.payment_hash}`,
            actor: sys,
            nowMs,
          })
        ).commitment;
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
          idempotencyKey: `watch:released:${commitmentId}:${row.payment_hash}`,
          actor: sys,
          nowMs,
        })
      ).commitment;
    }

    if (row.state === 'SETTLING' && inv.status === 'Paid') {
      return (
        await this.applyTransition(commitmentId, {
          action: 'CONFIRM_FORFEITED',
          idempotencyKey: `watch:forfeited:${commitmentId}:${row.payment_hash}`,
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

  /**
   * Check in attendee (`manual_override`, `venue_qr`, or `staff_scan`) and immediately release hold via cancel_invoice.
   */
  async checkInAndRelease(params: {
    commitmentId: string;
    method: 'venue_qr' | 'staff_scan' | 'manual_override';
    actor: TransitionActor;
    venueToken?: string;
    overrideReason?: string;
  }) {
    const infoRes = await this.pool.query<{
      state: CommitmentState;
      payment_hash: string | null;
      event_id: string;
    }>(
      `SELECT c.state, c.payment_hash, r.event_id
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       WHERE c.id = $1`,
      [params.commitmentId],
    );
    const info = infoRes.rows[0];
    if (!info) throw new Error('Commitment not found');

    // Sync first in case watcher hasn't polled yet
    if (info.state === 'LOCK_PENDING') {
      await this.syncInvoiceState(params.commitmentId);
    }

    if (params.method === 'venue_qr') {
      if (!params.venueToken || !this.verifyVenueQrToken(info.event_id, params.venueToken)) {
        throw new Error('Invalid or expired rotating venue QR token');
      }
    }
    if (params.method === 'manual_override' && !params.overrideReason?.trim()) {
      throw new Error('Manual override requires a mandatory reason');
    }

    const nowMs = Date.now();
    const checkinId = randomUUID();

    // Idempotent checkins insert (UNIQUE on commitment_id)
    const existingCheckin = await this.pool.query<{ id: string }>(
      'SELECT id FROM checkins WHERE commitment_id = $1',
      [params.commitmentId],
    );
    const resolvedCheckinId = existingCheckin.rows[0]?.id ?? checkinId;
    if (!existingCheckin.rows[0]) {
      await this.pool.query(
        `INSERT INTO checkins (id, commitment_id, event_id, method, token_id, override_reason)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (commitment_id) DO NOTHING`,
        [
          resolvedCheckinId,
          params.commitmentId,
          info.event_id,
          params.method,
          params.venueToken ?? null,
          params.overrideReason ?? null,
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

    const release = await this.releaseHoldOnNode(
      params.commitmentId,
      `confirm-release:${params.commitmentId}`,
    );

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
          idempotencyKey: `${idempotencyPrefix}:${paymentHash}`,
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

  /**
   * Early cancel before cutoff -> release hold via cancel_invoice.
   */
  async cancelEarlyAndRelease(commitmentId: string, actor: TransitionActor) {
    const nowMs = Date.now();
    await this.applyTransition(commitmentId, {
      action: 'CANCEL_EARLY',
      idempotencyKey: `cancel-early:${commitmentId}`,
      actor,
      nowMs,
    });

    await this.applyTransition(commitmentId, {
      action: 'BEGIN_RELEASE',
      idempotencyKey: `begin-release-early:${commitmentId}`,
      actor: { kind: 'system', id: 'release-worker' },
      nowMs: Date.now(),
    });

    const release = await this.releaseHoldOnNode(
      commitmentId,
      `confirm-release-early:${commitmentId}`,
    );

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
    }

    return { commitmentId, invoiceStatus: finalStatus };
  }

  /**
   * Periodic background reconciliation & scheduler (`P1-06` + `P1-08`).
   */
  async runSchedulerTick(): Promise<void> {
    const now = new Date();
    const nowMs = now.getTime();
    const sys: TransitionActor = { kind: 'system', id: 'scheduler' };

    // 1. Open lock windows for REGISTERED commitments whose lock window is now open
    const toInvite = await this.pool.query<{ id: string }>(
      `SELECT c.id
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       JOIN events e ON e.id = r.event_id
       WHERE c.state = 'REGISTERED'
         AND e.mode <> 'baseline_off'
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

    // 2. Timeout unpaid INVITED_TO_LOCK / LOCK_PENDING after lock_window_closes_at
    const toTimeout = await this.pool.query<{ id: string }>(
      `SELECT id FROM commitments
       WHERE state IN ('INVITED_TO_LOCK', 'LOCK_PENDING')
         AND NOW() > lock_window_closes_at`,
    );
    for (const row of toTimeout.rows) {
      await this.applyTransition(row.id, {
        action: 'LOCK_EXPIRED_UNPAID',
        idempotencyKey: `sched:lock-timeout:${row.id}`,
        actor: sys,
        nowMs,
      }).catch(() => undefined);
    }

    // 3. Grace end: mark LOCKED commitments without check-in as NO_SHOW once grace_ends_at has passed
    const graceEnded = await this.pool.query<{ id: string }>(
      `SELECT id FROM commitments
       WHERE state = 'LOCKED'
         AND NOW() >= grace_ends_at`,
    );
    for (const row of graceEnded.rows) {
      await this.applyTransition(row.id, {
        action: 'MARK_NO_SHOW',
        idempotencyKey: `sched:noshow:${row.id}`,
        actor: sys,
        nowMs,
        reason: 'Grace period ended without check-in',
      }).catch(() => undefined);
    }

    // 4. Pre-expiry sweep & active Fiber invoice sync (LOCK_PENDING, LOCKED, NO_SHOW, RELEASING, SETTLING)
    const active = await this.pool.query<{ id: string }>(
      `SELECT id FROM commitments
       WHERE state IN ('LOCK_PENDING', 'LOCKED', 'NO_SHOW', 'RELEASING', 'SETTLING')
         AND payment_hash IS NOT NULL`,
    );
    for (const row of active.rows) {
      await this.syncInvoiceState(row.id).catch(() => undefined);
    }
  }
}
