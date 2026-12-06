import { randomBytes, randomUUID } from 'node:crypto';
import type { DbPool } from '@hasp/db';
import {
  assessChannelLiquidity,
  computeCreditAllocation,
  computeKickbackDistribution,
  computeReliabilityProfile,
  computeSplitDistribution,
  getUdtScriptForAsset,
  hashReliabilitySubject,
  selectShardedChannelPlan,
  type TransitionActor,
} from '@hasp/engine';
import { fromHex, toHex, type FiberClient } from '@hasp/fiber-client';
import type { ApiConfig } from './config.js';
import { sendNotificationEmail, type MailTransporter } from './mailer.js';
import type { CommitmentService } from './commitment-service.js';

export async function isFeatureFlagEnabled(
  pool: DbPool,
  key: string,
  defaultValue = true,
): Promise<boolean> {
  const res = await pool.query<{ enabled: boolean }>(
    'SELECT enabled FROM feature_flags WHERE key = $1',
    [key],
  );
  return res.rows[0]?.enabled ?? defaultValue;
}

export async function listFeatureFlags(pool: DbPool) {
  const res = await pool.query('SELECT * FROM feature_flags ORDER BY key ASC');
  return res.rows;
}

export async function setFeatureFlag(pool: DbPool, key: string, enabled: boolean, description?: string) {
  await pool.query(
    `INSERT INTO feature_flags (key, enabled, description, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (key) DO UPDATE
       SET enabled = $2,
           description = CASE WHEN $3 <> '' THEN $3 ELSE feature_flags.description END,
           updated_at = NOW()`,
    [key, enabled, description?.trim() ?? ''],
  );
  const res = await pool.query('SELECT * FROM feature_flags WHERE key = $1', [key]);
  return res.rows[0];
}

/**
 * Update reliability show/no-show counters atomically when a commitment settles to RELEASED or FORFEITED (`REL-01`).
 */
export async function updateReliabilityForCommitment(
  pool: DbPool,
  commitmentId: string,
  outcome: 'show' | 'noshow',
): Promise<void> {
  const rowRes = await pool.query<{ attendee_email: string | null; telegram_handle: string | null }>(
    `SELECT r.attendee_email, r.telegram_handle
     FROM commitments c
     JOIN registrations r ON r.id = c.registration_id
     WHERE c.id = $1`,
    [commitmentId],
  );
  const row = rowRes.rows[0];
  const ident = row?.attendee_email?.trim() || row?.telegram_handle?.trim();
  if (!ident) return;

  const subjectHash = hashReliabilitySubject(ident);
  const col = outcome === 'show' ? 'shows_count' : 'noshows_count';
  await pool.query(
    `INSERT INTO reliability (subject_hash, shows_count, noshows_count)
     VALUES ($1, $2, $3)
     ON CONFLICT (subject_hash) DO UPDATE
       SET ${col} = reliability.${col} + 1, updated_at = NOW()`,
    [subjectHash, outcome === 'show' ? 1 : 0, outcome === 'noshow' ? 1 : 0],
  );
}

/**
 * Fetch attendee commitment history, privacy-preserving reliability profile, and notification prefs (`ATT-12`, `ATT-13`, `ATT-14`, `REL-01..03`).
 */
export async function getAttendeeDashboard(pool: DbPool, identifier: string) {
  const normalized = identifier.trim().toLowerCase();
  const subjectHash = hashReliabilitySubject(normalized);

  const [historyRes, relRes, prefsRes] = await Promise.all([
    pool.query(
      `SELECT c.id AS commitment_id, c.state, c.release_latency_ms, c.created_at, c.event_starts_at, c.event_ends_at,
              r.attendee_name, r.attendee_email, r.telegram_handle, r.deposit_waived, r.waiver_reason, r.experiment_arm,
              e.slug AS event_slug, e.title AS event_title, e.deposit_amount_shannons, e.asset, e.location_or_url
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       JOIN events e ON e.id = r.event_id
       WHERE LOWER(COALESCE(r.attendee_email,'')) = $1 OR LOWER(COALESCE(r.telegram_handle,'')) = $1
       ORDER BY c.created_at DESC
       LIMIT 50`,
      [normalized],
    ),
    pool.query<{ shows_count: number; noshows_count: number; opted_out: boolean }>(
      'SELECT shows_count, noshows_count, opted_out FROM reliability WHERE subject_hash = $1',
      [subjectHash],
    ),
    pool.query('SELECT * FROM notification_preferences WHERE subject_key = $1', [normalized]),
  ]);

  const relRow = relRes.rows[0] ?? { shows_count: 0, noshows_count: 0, opted_out: false };
  const prefRow = prefsRes.rows[0] ?? {
    subject_key: normalized,
    email_enabled: true,
    telegram_enabled: true,
    reminders_enabled: true,
    digest_enabled: true,
    reliability_opted_out: relRow.opted_out,
  };

  return {
    identifier: normalized,
    subjectHash,
    reliability: computeReliabilityProfile({
      showsCount: relRow.shows_count,
      noshowsCount: relRow.noshows_count,
      optedOut: Boolean(prefRow.reliability_opted_out || relRow.opted_out),
    }),
    preferences: prefRow,
    commitments: historyRes.rows,
  };
}

export async function updateAttendeePreferences(
  pool: DbPool,
  params: {
    identifier: string;
    emailEnabled?: boolean;
    telegramEnabled?: boolean;
    remindersEnabled?: boolean;
    digestEnabled?: boolean;
    reliabilityOptedOut?: boolean;
  },
) {
  const normalized = params.identifier.trim().toLowerCase();
  const subjectHash = hashReliabilitySubject(normalized);

  await pool.query(
    `INSERT INTO notification_preferences
     (subject_key, email_enabled, telegram_enabled, reminders_enabled, digest_enabled, reliability_opted_out, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())
     ON CONFLICT (subject_key) DO UPDATE
       SET email_enabled = COALESCE($2, notification_preferences.email_enabled),
           telegram_enabled = COALESCE($3, notification_preferences.telegram_enabled),
           reminders_enabled = COALESCE($4, notification_preferences.reminders_enabled),
           digest_enabled = COALESCE($5, notification_preferences.digest_enabled),
           reliability_opted_out = COALESCE($6, notification_preferences.reliability_opted_out),
           updated_at = NOW()`,
    [
      normalized,
      params.emailEnabled ?? true,
      params.telegramEnabled ?? true,
      params.remindersEnabled ?? true,
      params.digestEnabled ?? true,
      params.reliabilityOptedOut ?? false,
    ],
  );

  if (params.reliabilityOptedOut !== undefined) {
    await pool.query(
      `INSERT INTO reliability (subject_hash, opted_out, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (subject_hash) DO UPDATE SET opted_out = $2, updated_at = NOW()`,
      [subjectHash, params.reliabilityOptedOut],
    );
  }

  return getAttendeeDashboard(pool, normalized);
}

/**
 * Compare A/B experiment arms (`deposit` vs `reminder_only`) for an event (`ORG-16` / `ORG-15`).
 */
export async function getExperimentComparison(pool: DbPool, eventId: string) {
  const rows = await pool.query<{ arm: 'deposit' | 'reminder_only'; state: string; release_latency_ms: number | null }>(
    `SELECT COALESCE(r.experiment_arm, ex.arm) AS arm, c.state, c.release_latency_ms
     FROM commitments c
     JOIN registrations r ON r.id = c.registration_id
     LEFT JOIN experiments ex ON ex.registration_id = r.id
     WHERE r.event_id = $1 AND (r.experiment_arm IS NOT NULL OR ex.arm IS NOT NULL)`,
    [eventId],
  );

  const summarize = (arm: 'deposit' | 'reminder_only') => {
    const subset = rows.rows.filter((r) => r.arm === arm);
    const total = subset.length;
    const lockedOrDone = subset.filter((r) =>
      ['LOCKED', 'CHECKED_IN', 'RELEASING', 'RELEASED', 'NO_SHOW', 'SETTLING', 'FORFEITED', 'PAID_OUT'].includes(r.state),
    ).length;
    const showed = subset.filter((r) => ['CHECKED_IN', 'RELEASING', 'RELEASED'].includes(r.state)).length;
    const noShow = subset.filter((r) => ['NO_SHOW', 'SETTLING', 'FORFEITED', 'PAID_OUT'].includes(r.state)).length;
    const showDenom = arm === 'deposit' ? showed + noShow || total : total;
    return {
      arm,
      total,
      lockedCount: lockedOrDone,
      showedCount: showed,
      noShowCount: noShow,
      showUpRatePct: showDenom > 0 ? Math.round((showed / showDenom) * 100) : 0,
    };
  };

  const deposit = summarize('deposit');
  const reminderOnly = summarize('reminder_only');
  return {
    deposit,
    reminderOnly,
    upliftPctPoints: deposit.showUpRatePct - reminderOnly.showUpRatePct,
  };
}

/**
 * Distribute settled forfeits per event policy (`organiser`, `kickback`, `donation`, or `split`),
 * executing real Fiber testnet payments across eligible recipients (`POL-02..04` / `ENG-15`).
 */
export async function executePolicySettlementPayouts(params: {
  pool: DbPool;
  organiserNode: FiberClient;
  attendeeSandboxNode: FiberClient;
  commitmentService: CommitmentService;
  eventId: string;
  donationInvoice?: string;
  actor: TransitionActor;
}) {
  const evRes = await params.pool.query<{
    id: string;
    organisation_id: string;
    asset: string;
    forfeit_policy: 'organiser' | 'kickback' | 'donation' | 'split';
    forfeit_split_json: { organiserPct?: number; kickbackPct?: number; donationPct?: number };
    donation_destination: string;
  }>('SELECT * FROM events WHERE id = $1', [params.eventId]);
  const ev = evRes.rows[0];
  if (!ev) throw new Error('Event not found');

  const forfeitedRows = await params.pool.query<{ id: string; amount_raw: string }>(
    `SELECT c.id, i.amount_raw
     FROM commitments c
     JOIN registrations r ON r.id = c.registration_id
     JOIN invoices i ON i.commitment_id = c.id
     WHERE r.event_id = $1 AND c.state = 'FORFEITED'`,
    [params.eventId],
  );
  if (forfeitedRows.rows.length === 0) {
    throw new Error('No unsettled FORFEITED commitments for policy payout.');
  }

  const totalForfeitedRaw = forfeitedRows.rows.reduce((sum, r) => sum + BigInt(r.amount_raw), 0n);

  const attendeesShowed = await params.pool.query<{ reg_id: string; attendee_name: string }>(
    `SELECT r.id AS reg_id, r.attendee_name
     FROM commitments c
     JOIN registrations r ON r.id = c.registration_id
     WHERE r.event_id = $1 AND c.state IN ('CHECKED_IN', 'RELEASING', 'RELEASED')`,
    [params.eventId],
  );
  const eligibleIds = attendeesShowed.rows.map((r) => r.reg_id);

  let organiserRaw = 0n;
  let donationRaw = 0n;
  let kickbacks: Array<{ recipientId: string; amountRaw: bigint }> = [];

  if (ev.forfeit_policy === 'kickback') {
    kickbacks = computeKickbackDistribution({
      forfeitedTotalRaw: totalForfeitedRaw,
      eligibleRecipientIds: eligibleIds,
    });
    if (kickbacks.length === 0) organiserRaw = totalForfeitedRaw;
  } else if (ev.forfeit_policy === 'donation') {
    donationRaw = totalForfeitedRaw;
  } else if (ev.forfeit_policy === 'split') {
    const split = computeSplitDistribution({
      forfeitedTotalRaw: totalForfeitedRaw,
      organiserPct: Number(ev.forfeit_split_json?.organiserPct ?? 50),
      kickbackPct: Number(ev.forfeit_split_json?.kickbackPct ?? 30),
      donationPct: Number(ev.forfeit_split_json?.donationPct ?? 20),
      eligibleRecipientIds: eligibleIds,
    });
    organiserRaw = split.organiserRaw;
    donationRaw = split.donationRaw;
    kickbacks = split.kickbacks;
  } else {
    organiserRaw = totalForfeitedRaw;
  }

  const udtScript = getUdtScriptForAsset(ev.asset);

  const sendFiberPayment = async (amountRaw: bigint, desc: string, explicitInvoice?: string) => {
    let invoice = explicitInvoice?.trim();
    if (!invoice) {
      const inv = await params.attendeeSandboxNode.newInvoice({
        amount: toHex(amountRaw),
        currency: 'Fibt',
        description: desc,
        payment_preimage: `0x${randomBytes(32).toString('hex')}`,
        hash_algorithm: 'sha256',
        ...(udtScript ? { udt_type_script: udtScript } : {}),
        allow_mpp: false,
      });
      invoice = inv.invoice_address;
    }
    const pay = await params.organiserNode.sendPayment({ invoice });
    const deadline = Date.now() + 20_000;
    let status = pay;
    while (Date.now() < deadline && (status.status === 'Created' || status.status === 'Inflight')) {
      await new Promise((r) => setTimeout(r, 150));
      status = await params.organiserNode.getPayment(pay.payment_hash);
    }
    if (status.status !== 'Success') {
      throw new Error(`Policy payout failed: ${status.failed_error ?? status.status}`);
    }
    return status.payment_hash;
  };

  const payoutsCreated = [];

  for (const k of kickbacks) {
    if (k.amountRaw <= 0n) continue;
    const hash = await sendFiberPayment(k.amountRaw, `Hasp kickback share for event ${ev.id.slice(0, 8)}`);
    const id = randomUUID();
    await params.pool.query(
      `INSERT INTO payouts (id, organisation_id, event_id, kind, recipient_registration_id, destination, amount_raw, asset, status, fiber_payment_hash, note)
       VALUES ($1, $2, $3, 'kickback', $4, 'attendee-kickback (Fiber)', $5, $6, 'SETTLED', $7, 'POL-02 automatic attendee kickback share')`,
      [id, ev.organisation_id, ev.id, k.recipientId, k.amountRaw.toString(), ev.asset, hash],
    );
    payoutsCreated.push({ id, kind: 'kickback', amountRaw: k.amountRaw.toString(), fiberPaymentHash: hash });
  }

  if (donationRaw > 0n) {
    const hash = await sendFiberPayment(
      donationRaw,
      `Hasp donation pot for ${ev.donation_destination || 'Community Pool'}`,
      params.donationInvoice,
    );
    const id = randomUUID();
    await params.pool.query(
      `INSERT INTO payouts (id, organisation_id, event_id, kind, destination, amount_raw, asset, status, fiber_payment_hash, note)
       VALUES ($1, $2, $3, 'donation', $4, $5, $6, 'SETTLED', $7, 'POL-03 donation/prize pool payout')`,
      [
        id,
        ev.organisation_id,
        ev.id,
        ev.donation_destination || 'community-donation-pool (Fiber)',
        donationRaw.toString(),
        ev.asset,
        hash,
      ],
    );
    payoutsCreated.push({ id, kind: 'donation', amountRaw: donationRaw.toString(), fiberPaymentHash: hash });
  }

  if (organiserRaw > 0n) {
    const hash = await sendFiberPayment(organiserRaw, `Hasp organiser settlement share`);
    const id = randomUUID();
    await params.pool.query(
      `INSERT INTO payouts (id, organisation_id, event_id, kind, destination, amount_raw, asset, status, fiber_payment_hash, note)
       VALUES ($1, $2, $3, 'organiser_payout', 'organiser-settlement (Fiber)', $4, $5, 'SETTLED', $6, 'Policy settlement share')`,
      [id, ev.organisation_id, ev.id, organiserRaw.toString(), ev.asset, hash],
    );
    payoutsCreated.push({ id, kind: 'organiser_payout', amountRaw: organiserRaw.toString(), fiberPaymentHash: hash });
  }

  for (const row of forfeitedRows.rows) {
    await params.commitmentService
      .applyTransition(row.id, {
        action: 'MARK_PAID_OUT',
        idempotencyKey: `policy-payout:${ev.id}:${row.id}`,
        actor: params.actor,
        nowMs: Date.now(),
      })
      .catch(() => undefined);
  }

  return {
    policy: ev.forfeit_policy,
    totalForfeitedRaw: totalForfeitedRaw.toString(),
    payoutsCreated,
  };
}

/** Apply deposit as credit toward appointment bill (`POL-05`). */
export async function applyAppointmentCredit(
  pool: DbPool,
  commitmentId: string,
  billTotalRaw: string,
) {
  const rowRes = await pool.query<{ registration_id: string; deposit_amount_shannons: string; state: string }>(
    `SELECT r.id AS registration_id, e.deposit_amount_shannons, c.state
     FROM commitments c
     JOIN registrations r ON r.id = c.registration_id
     JOIN events e ON e.id = r.event_id
     WHERE c.id = $1`,
    [commitmentId],
  );
  const row = rowRes.rows[0];
  if (!row) throw new Error('Commitment not found');
  if (!['CHECKED_IN', 'RELEASING', 'RELEASED', 'LOCKED'].includes(row.state)) {
    throw new Error('Credit can only be applied on active locked or checked-in bookings');
  }
  const alloc = computeCreditAllocation({
    depositRaw: BigInt(row.deposit_amount_shannons),
    billTotalRaw: BigInt(billTotalRaw),
  });
  await pool.query(
    'UPDATE registrations SET credit_applied_shannons = $2, updated_at = NOW() WHERE id = $1',
    [row.registration_id, alloc.creditAppliedRaw.toString()],
  );
  return {
    commitmentId,
    creditAppliedRaw: alloc.creditAppliedRaw.toString(),
    remainingDueRaw: alloc.remainingDueRaw.toString(),
    excessRefundRaw: alloc.excessRefundRaw.toString(),
  };
}

/**
 * Multi-hop liquidity & S6 TLC routing capacity assessment across all live nodes (`ENG-10` / `ENG-11` / `ENG-12`).
 */
export async function getLiquidityReport(
  nodes: Array<{ id: string; label: string; client: FiberClient }>,
  requiredAmountRaw = 200_000_000n,
) {
  const assessments = [];
  const rawChannels = [];

  for (const n of nodes) {
    try {
      const chRes = await n.client.listChannels({});
      for (const ch of chRes.channels) {
        const input = {
          channelId: ch.channel_id,
          nodeId: n.id,
          peerPubkey: ch.pubkey ?? ch.peer_id ?? '',
          enabled: ch.enabled,
          localBalanceRaw: fromHex(ch.local_balance),
          remoteBalanceRaw: fromHex(ch.remote_balance),
          pendingTlcCount: Array.isArray(ch.pending_tlcs) ? ch.pending_tlcs.length : 0,
        };
        rawChannels.push(input);
        assessments.push({
          nodeLabel: n.label,
          asset: ch.funding_udt_type_script ? 'HUSD/UDT' : 'CKB',
          localBalanceRaw: input.localBalanceRaw.toString(),
          remoteBalanceRaw: input.remoteBalanceRaw.toString(),
          pendingTlcCount: input.pendingTlcCount,
          ...assessChannelLiquidity(input, requiredAmountRaw),
        });
      }
    } catch {
      // ignore offline node here; surfaced in node health
    }
  }

  const organiserChannels = rawChannels.filter((c) => c.nodeId === 'organiser');
  const shardPlan = selectShardedChannelPlan({
    channels: organiserChannels,
    requiredAmountRaw,
  });

  return {
    assessments,
    shardPlan,
  };
}

/**
 * Duplicate an event or spawn next recurring instance cleanly (`ORG-18`).
 */
export async function cloneOrRecurEvent(params: {
  pool: DbPool;
  sourceSlug: string;
  shiftDays?: number;
  titleOverride?: string;
  asTemplate?: boolean;
}) {
  const srcRes = await params.pool.query('SELECT * FROM events WHERE slug = $1', [params.sourceSlug]);
  const src = srcRes.rows[0] as Record<string, unknown> | undefined;
  if (!src) throw new Error('Source event not found');

  const newId = randomUUID();
  const baseTitle = params.titleOverride?.trim() || `${String(src.title)} (Series)`;
  const shiftMs = (params.shiftDays ?? 7) * 24 * 3600_000;
  const newStart = new Date((src.starts_at as Date).getTime() + shiftMs);
  const newEnd = new Date((src.ends_at as Date).getTime() + shiftMs);
  const newSlug = `${baseTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${newId.slice(0, 6)}`;

  await params.pool.query(
    `INSERT INTO events
     (id, organisation_id, slug, title, description, event_type, location_or_url, timezone, starts_at, ends_at,
      capacity, mode, deposit_amount_shannons, asset, lock_window_hours, grace_minutes, cancel_cutoff_hours,
      forfeit_policy, forfeit_split_json, donation_destination, waiver_min_shows, experiment_enabled,
      is_template, template_name, recurrence_rule, parent_event_id, shard_channel_count, credit_toward_bill)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)`,
    [
      newId,
      src.organisation_id,
      newSlug,
      baseTitle,
      src.description,
      src.event_type,
      src.location_or_url,
      src.timezone,
      newStart,
      newEnd,
      src.capacity,
      src.mode,
      src.deposit_amount_shannons,
      src.asset,
      src.lock_window_hours,
      src.grace_minutes,
      src.cancel_cutoff_hours,
      src.forfeit_policy,
      JSON.stringify(src.forfeit_split_json ?? {}),
      src.donation_destination ?? '',
      src.waiver_min_shows ?? null,
      Boolean(src.experiment_enabled),
      Boolean(params.asTemplate),
      params.asTemplate ? baseTitle : null,
      src.recurrence_rule ?? 'weekly',
      src.id,
      src.shard_channel_count ?? 1,
      Boolean(src.credit_toward_bill),
    ],
  );

  const created = await params.pool.query('SELECT * FROM events WHERE id = $1', [newId]);
  return created.rows[0];
}

/**
 * Generate CSV export string for event attendees (`ORG-19`).
 */
export async function exportEventAttendeesCsv(pool: DbPool, eventId: string): Promise<string> {
  const rows = await pool.query<{
    attendee_name: string;
    attendee_email: string | null;
    telegram_handle: string | null;
    reg_status: string;
    commitment_state: string;
    experiment_arm: string | null;
    deposit_waived: boolean;
    release_latency_ms: number | null;
    payment_hash: string | null;
  }>(
    `SELECT r.attendee_name, r.attendee_email, r.telegram_handle, r.status AS reg_status,
            c.state AS commitment_state, r.experiment_arm, r.deposit_waived, c.release_latency_ms, c.payment_hash
     FROM registrations r
     JOIN commitments c ON c.registration_id = r.id
     WHERE r.event_id = $1
     ORDER BY r.created_at ASC`,
    [eventId],
  );

  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = 'Name,Email,Telegram,RegistrationStatus,CommitmentState,ExperimentArm,DepositWaived,ReleaseLatencyMs,PaymentHash';
  const lines = rows.rows.map((r) =>
    [
      r.attendee_name,
      r.attendee_email,
      r.telegram_handle,
      r.reg_status,
      r.commitment_state,
      r.experiment_arm,
      r.deposit_waived,
      r.release_latency_ms,
      r.payment_hash,
    ]
      .map(esc)
      .join(','),
  );
  return [header, ...lines].join('\n');
}

/**
 * Send & record a post-event organiser digest (`COM-05`).
 */
export async function sendPostEventDigest(params: {
  pool: DbPool;
  mailer: MailTransporter;
  config: ApiConfig;
  eventId: string;
  recipientEmail: string;
  summary: Record<string, unknown>;
}) {
  const ev = await params.pool.query<{ title: string; slug: string }>(
    'SELECT title, slug FROM events WHERE id = $1',
    [params.eventId],
  );
  const title = ev.rows[0]?.title ?? 'Hasp Event';

  const id = randomUUID();
  await params.pool.query(
    `INSERT INTO event_digests (id, event_id, recipient, summary) VALUES ($1, $2, $3, $4::jsonb)`,
    [id, params.eventId, params.recipientEmail, JSON.stringify(params.summary)],
  );

  await sendNotificationEmail(params.pool, params.mailer, params.config, {
    channel: 'email',
    template: 'organiser_event_digest',
    recipient: params.recipientEmail,
    subject: `Post-event digest: ${title}`,
    text: `Summary for ${title}: show-up rate ${summaryVal(params.summary.showUpRatePct)}%, released ${summaryVal(params.summary.checkedInReleasedCount)}, forfeited ${summaryVal(params.summary.forfeitCount)}, avg release ${summaryVal(params.summary.avgReleaseMs)} ms.`,
    payload: params.summary,
  });

  return { id, eventId: params.eventId, recipient: params.recipientEmail, summary: params.summary };
}

function summaryVal(v: unknown): string {
  return v === null || v === undefined ? '0' : String(v);
}
