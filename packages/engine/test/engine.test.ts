import { describe, expect, it } from 'vitest';
import {
  GuardViolationError,
  IllegalTransitionError,
  TESTNET_HUSD_UDT_SCRIPT,
  TESTNET_RUSD_UDT_SCRIPT,
  getUdtScriptForAsset,
  assessChannelLiquidity,
  assignExperimentArm,
  buildCkbAttendanceAttestationPayload,
  computeCreditAllocation,
  computeHoldExpiryDelta,
  computeKickbackDistribution,
  computeOrganiserBalance,
  computeReliabilityProfile,
  computeSplitDistribution,
  decryptPreimage,
  detectCommitmentDrift,
  encryptPreimage,
  formatAssetAmount,
  generatePreimageAndHash,
  hashReliabilitySubject,
  isDepositWaivedForAttendee,
  parseAssetAmount,
  selectShardedChannelPlan,
  transitionCommitment,
  validateEventCommitmentSettings,
  type CommitmentRecord,
  type TransitionActor,
} from '../src/index.js';

const SYSTEM: TransitionActor = { kind: 'system', id: 'scheduler' };
const ATTENDEE: TransitionActor = { kind: 'attendee', id: 'att-1' };
const ORGANISER: TransitionActor = { kind: 'organiser', id: 'org-1' };

const HOUR = 3600 * 1000;
const BASE_TIME = 1_765_000_000_000;

function baseCommitment(overrides: Partial<CommitmentRecord> = {}): CommitmentRecord {
  return {
    id: 'cmt-1',
    state: 'REGISTERED',
    eventStartsAtMs: BASE_TIME + 36 * HOUR,
    eventEndsAtMs: BASE_TIME + 38 * HOUR,
    graceEndsAtMs: BASE_TIME + 38 * HOUR + 30 * 60 * 1000,
    cancelCutoffAtMs: BASE_TIME + 30 * HOUR,
    lockWindowClosesAtMs: BASE_TIME + 35 * HOUR,
    updatedAtMs: BASE_TIME,
    ...overrides,
  };
}

describe('commitment state machine', () => {
  it('completes happy path REGISTERED -> LOCKED -> CHECKED_IN -> RELEASED with idempotency', () => {
    let rec = baseCommitment();

    const r1 = transitionCommitment(rec, {
      action: 'INVITE_TO_LOCK',
      idempotencyKey: 'k1',
      actor: SYSTEM,
      nowMs: BASE_TIME + 1000,
    });
    expect(r1.changed).toBe(true);
    expect(r1.commitment.state).toBe('INVITED_TO_LOCK');
    rec = r1.commitment;

    // Idempotent replay
    const r1Dup = transitionCommitment(rec, {
      action: 'INVITE_TO_LOCK',
      idempotencyKey: 'k1',
      actor: SYSTEM,
      nowMs: BASE_TIME + 2000,
    });
    expect(r1Dup.changed).toBe(false);
    expect(r1Dup.auditEntry).toBeNull();

    const r2 = transitionCommitment(rec, {
      action: 'CREATE_LOCK_INVOICE',
      idempotencyKey: 'k2',
      actor: ATTENDEE,
      nowMs: BASE_TIME + 3000,
      paymentHash: '0xhash1',
      invoiceExpiresAtMs: BASE_TIME + 40 * HOUR,
    });
    rec = r2.commitment;
    expect(rec.state).toBe('LOCK_PENDING');

    const r3 = transitionCommitment(rec, {
      action: 'LOCK_CONFIRMED',
      idempotencyKey: 'k3',
      actor: SYSTEM,
      nowMs: BASE_TIME + 4000,
    });
    rec = r3.commitment;
    expect(rec.state).toBe('LOCKED');

    const r4 = transitionCommitment(rec, {
      action: 'CHECK_IN',
      idempotencyKey: 'k4',
      actor: ATTENDEE,
      nowMs: BASE_TIME + 36 * HOUR + 5000,
      checkinId: 'chk-1',
    });
    rec = r4.commitment;
    expect(rec.state).toBe('CHECKED_IN');

    const r5 = transitionCommitment(rec, {
      action: 'BEGIN_RELEASE',
      idempotencyKey: 'k5',
      actor: SYSTEM,
      nowMs: BASE_TIME + 36 * HOUR + 5100,
    });
    rec = r5.commitment;
    expect(rec.state).toBe('RELEASING');

    const r6 = transitionCommitment(rec, {
      action: 'CONFIRM_RELEASED',
      idempotencyKey: 'k6',
      actor: SYSTEM,
      nowMs: BASE_TIME + 36 * HOUR + 5500,
    });
    expect(r6.commitment.state).toBe('RELEASED');

    // Terminal state cannot revert
    expect(() =>
      transitionCommitment(r6.commitment, {
        action: 'MARK_NO_SHOW',
        idempotencyKey: 'k7',
        actor: ORGANISER,
        nowMs: BASE_TIME + 39 * HOUR,
      }),
    ).toThrow(IllegalTransitionError);
  });

  it('rejects settling before grace ends and rejects settling past pre-expiry safety margin', () => {
    const locked = baseCommitment({
      state: 'LOCKED',
      paymentHash: '0xhash2',
      invoiceExpiresAtMs: BASE_TIME + 39 * HOUR,
    });

    // Cannot mark NO_SHOW before graceEndsAtMs
    expect(() =>
      transitionCommitment(locked, {
        action: 'MARK_NO_SHOW',
        idempotencyKey: 'ns-early',
        actor: ORGANISER,
        nowMs: locked.graceEndsAtMs - 1000,
      }),
    ).toThrow(GuardViolationError);

    const noShow = transitionCommitment(locked, {
      action: 'MARK_NO_SHOW',
      idempotencyKey: 'ns-ok',
      actor: SYSTEM,
      nowMs: locked.graceEndsAtMs + 1000,
    }).commitment;

    // Within 5-minute safety margin of invoiceExpiresAtMs -> must reject BEGIN_SETTLE
    expect(() =>
      transitionCommitment(noShow, {
        action: 'BEGIN_SETTLE',
        idempotencyKey: 'settle-late',
        actor: ORGANISER,
        nowMs: locked.invoiceExpiresAtMs! - 60_000,
      }),
    ).toThrow(GuardViolationError);

    // Safe settle well before expiry
    const settling = transitionCommitment(noShow, {
      action: 'BEGIN_SETTLE',
      idempotencyKey: 'settle-ok',
      actor: ORGANISER,
      nowMs: locked.graceEndsAtMs + 5000,
    }).commitment;
    expect(settling.state).toBe('SETTLING');

    // If organiser never settles and hold expires, NO_SHOW transitions safely to EXPIRED
    const expired = transitionCommitment(noShow, {
      action: 'HOLD_EXPIRED',
      idempotencyKey: 'noshow-expired',
      actor: SYSTEM,
      nowMs: locked.invoiceExpiresAtMs! + 1000,
    }).commitment;
    expect(expired.state).toBe('EXPIRED');
  });

  it('supports waitlist promotion and dispute resolution with mandatory reason', () => {
    const waitlisted = baseCommitment({ state: 'WAITLISTED' });
    const promoted = transitionCommitment(waitlisted, {
      action: 'PROMOTE_FROM_WAITLIST',
      idempotencyKey: 'p1',
      actor: SYSTEM,
      nowMs: BASE_TIME + 1000,
    }).commitment;
    expect(promoted.state).toBe('INVITED_TO_LOCK');

    const locked = baseCommitment({
      state: 'LOCKED',
      paymentHash: '0xhash3',
      invoiceExpiresAtMs: BASE_TIME + 45 * HOUR,
    });
    expect(() =>
      transitionCommitment(locked, {
        action: 'OPEN_DISPUTE',
        idempotencyKey: 'd1',
        actor: ORGANISER,
        nowMs: BASE_TIME + 37 * HOUR,
        reason: '   ',
      }),
    ).toThrow(GuardViolationError);

    const disputed = transitionCommitment(locked, {
      action: 'OPEN_DISPUTE',
      idempotencyKey: 'd2',
      actor: ORGANISER,
      nowMs: BASE_TIME + 37 * HOUR,
      reason: 'Scanner failed offline; attendee verified by staff',
    }).commitment;
    expect(disputed.state).toBe('DISPUTED');

    const releasing = transitionCommitment(disputed, {
      action: 'RESOLVE_RELEASE',
      idempotencyKey: 'd3',
      actor: ORGANISER,
      nowMs: BASE_TIME + 37 * HOUR + 5000,
      reason: 'Confirmed present at door',
    }).commitment;
    expect(releasing.state).toBe('RELEASING');
  });
});

describe('computeHoldExpiryDelta', () => {
  it('leaves a settlement window after grace without relaxing the expiry guard', () => {
    const end = BASE_TIME + 24 * HOUR;
    const grace = end + HOUR;
    const { expiresAtMs } = computeHoldExpiryDelta({
      nowMs: BASE_TIME, eventEndsAtMs: end, graceDurationMs: HOUR,
      safetyMarginMs: 300_000, minHoldDeltaMs: 9_600_000, maxHoldDeltaMs: 168 * HOUR,
    });
    const missed = baseCommitment({state:'NO_SHOW', graceEndsAtMs:grace, invoiceExpiresAtMs:expiresAtMs});
    const settle = (nowMs:number) => transitionCommitment(missed, {
      action:'BEGIN_SETTLE', actor:ORGANISER, nowMs, idempotencyKey:'review',
    });
    expect(settle(grace + 1000).commitment.state).toBe('SETTLING');
    expect(() => settle(grace + 300_000)).toThrow(GuardViolationError);
  });

  it('clamps below min and above max', () => {
    const min16h = 16 * HOUR;
    const max48h = 48 * HOUR;

    const tooShort = computeHoldExpiryDelta({
      nowMs: BASE_TIME,
      eventEndsAtMs: BASE_TIME + 2 * HOUR,
      graceDurationMs: 30 * 60 * 1000,
      safetyMarginMs: 30 * 60 * 1000,
      minHoldDeltaMs: min16h,
      maxHoldDeltaMs: max48h,
    });
    expect(tooShort.clampedToMin).toBe(true);
    expect(tooShort.finalExpiryDeltaMs).toBe(min16h);

    const tooLong = computeHoldExpiryDelta({
      nowMs: BASE_TIME,
      eventEndsAtMs: BASE_TIME + 100 * HOUR,
      graceDurationMs: 30 * 60 * 1000,
      safetyMarginMs: 30 * 60 * 1000,
      minHoldDeltaMs: min16h,
      maxHoldDeltaMs: max48h,
    });
    expect(tooLong.clampedToMax).toBe(true);
    expect(tooLong.finalExpiryDeltaMs).toBe(max48h);
  });
});

describe('preimage generation and envelope encryption', () => {
  it('round-trips encrypted preimage and detects AAD tampering', () => {
    const masterKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const { preimageHex, paymentHash } = generatePreimageAndHash();
    const encrypted = encryptPreimage(preimageHex, masterKey);
    expect(encrypted.paymentHash).toBe(paymentHash);
    expect(encrypted.ciphertextB64).not.toContain(preimageHex.slice(2));

    const decrypted = decryptPreimage(encrypted, masterKey);
    expect(decrypted).toBe(preimageHex);

    expect(() =>
      decryptPreimage(
        { ...encrypted, paymentHash: '0x0000000000000000000000000000000000000000000000000000000000000000' },
        masterKey,
      ),
    ).toThrow();
  });
});

describe('Phase 2 validation, organiser balance, and drift detection', () => {
  it('validates event commitment bounds against proven S3 limits', () => {
    const ok = validateEventCommitmentSettings({
      startsAtMs: BASE_TIME + 4 * HOUR,
      endsAtMs: BASE_TIME + 6 * HOUR,
      nowMs: BASE_TIME,
      mode: 'confirm_to_lock',
      depositShannons: 200_000_000n,
      lockWindowHours: 36,
      graceMinutes: 30,
      cancelCutoffHours: 1,
      maxProvenHoldMs: 7 * 24 * HOUR,
      safetyMarginMs: 300_000,
    });
    expect(ok.valid).toBe(true);
    expect(ok.errors).toEqual([]);

    const badLockAtRsvp = validateEventCommitmentSettings({
      startsAtMs: BASE_TIME + 9 * 24 * HOUR,
      endsAtMs: BASE_TIME + 9 * 24 * HOUR + 2 * HOUR,
      nowMs: BASE_TIME,
      mode: 'lock_at_rsvp',
      depositShannons: 200_000_000n,
      lockWindowHours: 36,
      graceMinutes: 30,
      cancelCutoffHours: 1,
      maxProvenHoldMs: 7 * 24 * HOUR,
      safetyMarginMs: 300_000,
    });
    expect(badLockAtRsvp.valid).toBe(false);
    expect(badLockAtRsvp.errors[0]).toContain('7 days');
  });

  it('computes organiser payout balance using exact bigint arithmetic', () => {
    const bal = computeOrganiserBalance({
      settledForfeitAmountsRaw: ['200000000', '350000000'],
      paidOutAmountsRaw: ['100000000'],
    });
    expect(bal.settledTotalRaw).toBe('550000000');
    expect(bal.paidOutTotalRaw).toBe('100000000');
    expect(bal.availableBalanceRaw).toBe('450000000');
  });

  it('detects DB-vs-Fiber drift for locked, released, and settled commitments', () => {
    const lockedMismatch = detectCommitmentDrift({
      commitmentId: 'c1',
      dbState: 'LOCKED',
      paymentHash: '0xabc',
      nodeInvoiceStatus: 'Cancelled',
      nowMs: BASE_TIME,
    });
    expect(lockedMismatch?.severity).toBe('WARN');

    const releasedMismatch = detectCommitmentDrift({
      commitmentId: 'c2',
      dbState: 'RELEASED',
      paymentHash: '0xdef',
      nodeInvoiceStatus: 'Received',
      nowMs: BASE_TIME,
    });
    expect(releasedMismatch?.severity).toBe('CRITICAL');

    const healthy = detectCommitmentDrift({
      commitmentId: 'c3',
      dbState: 'LOCKED',
      paymentHash: '0x123',
      nodeInvoiceStatus: 'Received',
      nowMs: BASE_TIME,
    });
    expect(healthy).toBeNull();
  });

  it('allows unpaid REGISTERED commitments to drop cleanly via LOCK_EXPIRED_UNPAID', () => {
    const reg = baseCommitment({ state: 'REGISTERED' });
    const dropped = transitionCommitment(reg, {
      action: 'LOCK_EXPIRED_UNPAID',
      idempotencyKey: 'drop-1',
      actor: ATTENDEE,
      nowMs: BASE_TIME + 1000,
    });
    expect(dropped.commitment.state).toBe('LOCK_TIMEOUT');
  });
});

describe('Phase 3 policies, reliability, liquidity/sharding, UDT & attestations', () => {
  it('assigns deterministic 50/50 experiment arms and exact kickback/split/credit math', () => {
    const armA = assignExperimentArm({ seedKey: 'ev1:alice@example.com', depositRatio: 0.5 });
    const armARepeat = assignExperimentArm({ seedKey: 'ev1:alice@example.com', depositRatio: 0.5 });
    expect(armA).toBe(armARepeat);

    const kickbacks = computeKickbackDistribution({
      forfeitedTotalRaw: 100n,
      eligibleRecipientIds: ['u1', 'u2', 'u3'],
    });
    expect(kickbacks.map((k) => k.amountRaw)).toEqual([34n, 33n, 33n]);
    expect(kickbacks.reduce((s, k) => s + k.amountRaw, 0n)).toBe(100n);

    const split = computeSplitDistribution({
      forfeitedTotalRaw: 1000n,
      organiserPct: 50,
      kickbackPct: 30,
      donationPct: 20,
      eligibleRecipientIds: ['u1', 'u2'],
    });
    expect(split.organiserRaw).toBe(500n);
    expect(split.donationRaw).toBe(200n);
    expect(split.kickbacks.map((k) => k.amountRaw)).toEqual([150n, 150n]);

    const credit = computeCreditAllocation({ depositRaw: 200_000_000n, billTotalRaw: 500_000_000n });
    expect(credit).toEqual({
      creditAppliedRaw: 200_000_000n,
      remainingDueRaw: 300_000_000n,
      excessRefundRaw: 0n,
    });
  });

  it('computes private reliability profiles, opt-out hiding, and automatic waivers', () => {
    const hash1 = hashReliabilitySubject('Alice@Example.com ');
    const hash2 = hashReliabilitySubject('alice@example.com');
    expect(hash1).toBe(hash2);

    const trusted = computeReliabilityProfile({ showsCount: 4, noshowsCount: 0, optedOut: false });
    expect(trusted.band).toBe('trusted');
    expect(trusted.scorePct).toBe(100);

    const waived = isDepositWaivedForAttendee({
      showsCount: 4,
      noshowsCount: 0,
      optedOut: false,
      waiverMinShows: 3,
    });
    expect(waived.waived).toBe(true);

    const hidden = isDepositWaivedForAttendee({
      showsCount: 10,
      noshowsCount: 0,
      optedOut: true,
      waiverMinShows: 2,
    });
    expect(hidden.waived).toBe(false);
  });

  it('evaluates S6 TLC probability bounds and selects least-loaded channel shard', () => {
    const nearCap = assessChannelLiquidity({
      channelId: '0xch1',
      nodeId: 'organiser',
      peerPubkey: '0xhub',
      enabled: true,
      localBalanceRaw: 500_000_000n,
      remoteBalanceRaw: 500_000_000n,
      pendingTlcCount: 25,
    });
    expect(nearCap.status).toBe('NEAR_ROUTE_CAP');
    expect(nearCap.canAcceptHold).toBe(true);

    const plan = selectShardedChannelPlan({
      requiredAmountRaw: 200_000_000n,
      channels: [
        {
          channelId: '0xbusy',
          nodeId: 'organiser',
          peerPubkey: '0xhub',
          enabled: true,
          localBalanceRaw: 500_000_000n,
          remoteBalanceRaw: 500_000_000n,
          pendingTlcCount: 26,
        },
        {
          channelId: '0xfresh',
          nodeId: 'organiser',
          peerPubkey: '0xhub',
          enabled: true,
          localBalanceRaw: 500_000_000n,
          remoteBalanceRaw: 500_000_000n,
          pendingTlcCount: 2,
        },
      ],
    });
    expect(plan.selectedChannelId).toBe('0xfresh');
    expect(plan.shardRequired).toBe(true);
  });

  it('handles HUSD/RUSD/CKB formatting and CKB L1 attestation digest generation', () => {
    expect(TESTNET_HUSD_UDT_SCRIPT.hash_type).toBe('type');
    expect(getUdtScriptForAsset('HUSD')?.args).toBe(TESTNET_HUSD_UDT_SCRIPT.args);
    expect(getUdtScriptForAsset('CKB')).toBeUndefined();
    expect(parseAssetAmount('5', 'HUSD')).toBe(500_000_000n);
    expect(formatAssetAmount('500000000', 'HUSD')).toBe('$5 HUSD');

    expect(TESTNET_RUSD_UDT_SCRIPT.hash_type).toBe('type');
    expect(parseAssetAmount('2.5', 'RUSD')).toBe(250_000_000n);
    expect(formatAssetAmount('250000000', 'RUSD')).toBe('$2.5 RUSD');

    const att = buildCkbAttendanceAttestationPayload({
      commitmentId: 'cmt-99',
      eventId: 'ev-99',
      eventSlug: 'demo',
      checkedInAtIso: '2026-12-06T07:00:00.000Z',
      method: 'venue_qr',
      tipBlockNumber: '0x1637547',
    });
    expect(att.attestationDigest.startsWith('0x')).toBe(true);
    expect(att.outputDataHex.startsWith('0x')).toBe(true);
  });
});

it.each([
  ['PROMOTE_FROM_WAITLIST','INVITED_TO_LOCK'],
  ['PROMOTE_WITHOUT_DEPOSIT','REGISTERED'],
  ['LOCK_EXPIRED_UNPAID','LOCK_TIMEOUT'],
] as const)('handles %s on a waiting ticket exactly once', (action, state) => {
  const input = {action, actor:SYSTEM, nowMs:BASE_TIME, idempotencyKey:'queue:'+action};
  const result = transitionCommitment(baseCommitment({state:'WAITLISTED'}),input);
  expect(result.commitment.state).toBe(state);
  expect(transitionCommitment(result.commitment,input).changed).toBe(false);
});

it('rejects schedules that would truncate grace or settlement at the seven-day cap', () => {
  const settings = {
    mode: 'lock_at_rsvp' as const, nowMs: BASE_TIME, startsAtMs: BASE_TIME + 165 * HOUR,
    endsAtMs: BASE_TIME + 168 * HOUR - 40 * 60_000, graceMinutes: 30,
    lockWindowHours: 24, cancelCutoffHours: 1, depositShannons: 200_000_000n,
    maxProvenHoldMs: 168 * HOUR, safetyMarginMs: 300_000,
  };
  expect(validateEventCommitmentSettings(settings).valid).toBe(true);
  const late = {...settings, graceMinutes: 31};
  expect(validateEventCommitmentSettings(late).valid).toBe(false);
  expect(validateEventCommitmentSettings({...late, mode:'confirm_to_lock'}).valid).toBe(true);
  expect(validateEventCommitmentSettings({...late, mode:'baseline_off'}).valid).toBe(true);
});
