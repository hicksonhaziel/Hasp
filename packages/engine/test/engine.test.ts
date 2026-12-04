import { describe, expect, it } from 'vitest';
import {
  GuardViolationError,
  IllegalTransitionError,
  computeHoldExpiryDelta,
  decryptPreimage,
  encryptPreimage,
  generatePreimageAndHash,
  transitionCommitment,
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
