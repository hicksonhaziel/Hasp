import {
  GuardViolationError,
  IllegalTransitionError,
  TERMINAL_STATES,
  type CommitmentRecord,
  type CommitmentState,
  type TransitionAction,
  type TransitionInput,
  type TransitionResult,
} from './types.js';

const DEFAULT_PRE_EXPIRY_SAFETY_MARGIN_MS = 5 * 60 * 1000; // 5 minutes before Fiber hold expiry

const TRANSITION_TABLE: Record<CommitmentState, Partial<Record<TransitionAction, CommitmentState>>> = {
  REGISTERED: {
    WAITLIST: 'WAITLISTED',
    INVITE_TO_LOCK: 'INVITED_TO_LOCK',
    CHECK_IN: 'CHECKED_IN',
    MARK_NO_SHOW: 'NO_SHOW',
    EVENT_CANCELLED: 'CANCELLED_EARLY',
    LOCK_EXPIRED_UNPAID: 'LOCK_TIMEOUT',
  },
  WAITLISTED: {
    PROMOTE_FROM_WAITLIST: 'INVITED_TO_LOCK',
    PROMOTE_WITHOUT_DEPOSIT: 'REGISTERED',
    LOCK_EXPIRED_UNPAID: 'LOCK_TIMEOUT',
  },
  INVITED_TO_LOCK: {
    CREATE_LOCK_INVOICE: 'LOCK_PENDING',
    LOCK_EXPIRED_UNPAID: 'LOCK_TIMEOUT',
  },
  LOCK_PENDING: {
    LOCK_CONFIRMED: 'LOCKED',
    LOCK_PAYMENT_FAILED: 'LOCK_FAILED',
    LOCK_EXPIRED_UNPAID: 'LOCK_TIMEOUT',
  },
  LOCK_FAILED: {
    RETRY_LOCK: 'LOCK_PENDING',
    LOCK_EXPIRED_UNPAID: 'LOCK_TIMEOUT',
  },
  LOCK_TIMEOUT: {},
  LOCKED: {
    CHECK_IN: 'CHECKED_IN',
    CANCEL_EARLY: 'CANCELLED_EARLY',
    EVENT_CANCELLED: 'CANCELLED_EARLY',
    MARK_NO_SHOW: 'NO_SHOW',
    HOLD_EXPIRED: 'EXPIRED',
    OPEN_DISPUTE: 'DISPUTED',
  },
  CHECKED_IN: {
    BEGIN_RELEASE: 'RELEASING',
    OPEN_DISPUTE: 'DISPUTED',
  },
  CANCELLED_EARLY: {
    BEGIN_RELEASE: 'RELEASING',
  },
  RELEASING: {
    CONFIRM_RELEASED: 'RELEASED',
    HOLD_EXPIRED: 'EXPIRED',
  },
  RELEASED: {},
  NO_SHOW: {
    BEGIN_SETTLE: 'SETTLING',
    EVENT_CANCELLED: 'CANCELLED_EARLY',
    HOLD_EXPIRED: 'EXPIRED',
    OPEN_DISPUTE: 'DISPUTED',
  },
  SETTLING: {
    CONFIRM_FORFEITED: 'FORFEITED',
    HOLD_EXPIRED: 'EXPIRED',
  },
  FORFEITED: {
    MARK_PAID_OUT: 'PAID_OUT',
    OPEN_DISPUTE: 'DISPUTED',
  },
  PAID_OUT: {},
  EXPIRED: {},
  DISPUTED: {
    RESOLVE_RELEASE: 'RELEASING',
    RESOLVE_FORFEIT: 'SETTLING',
  },
};

function runGuards(current: CommitmentRecord, input: TransitionInput): void {
  const { action, nowMs } = input;

  if (action === 'CREATE_LOCK_INVOICE' || action === 'RETRY_LOCK') {
    if (nowMs > current.lockWindowClosesAtMs) {
      throw new GuardViolationError(action, 'lock window has already closed');
    }
    if (!input.paymentHash && !current.paymentHash) {
      throw new GuardViolationError(action, 'paymentHash is required to create or retry lock invoice');
    }
  }

  if (action === 'CANCEL_EARLY' && nowMs > current.cancelCutoffAtMs) {
    throw new GuardViolationError(action, 'early cancel cutoff has passed');
  }

  if (action === 'CHECK_IN') {
    if (nowMs > current.graceEndsAtMs) {
      throw new GuardViolationError(action, 'check-in attempted after grace period ended');
    }
    if (!input.checkinId) {
      throw new GuardViolationError(action, 'checkinId proof reference is required');
    }
  }

  if (action === 'MARK_NO_SHOW' && nowMs < current.graceEndsAtMs) {
    throw new GuardViolationError(action, 'cannot mark NO_SHOW before grace period ends');
  }

  if (action === 'BEGIN_SETTLE' || action === 'RESOLVE_FORFEIT') {
    if (nowMs < current.graceEndsAtMs) {
      throw new GuardViolationError(action, 'cannot settle before grace period ends');
    }
    if (current.invoiceExpiresAtMs !== undefined) {
      const margin = input.safetyMarginMs ?? DEFAULT_PRE_EXPIRY_SAFETY_MARGIN_MS;
      if (nowMs >= current.invoiceExpiresAtMs - margin) {
        throw new GuardViolationError(
          action,
          'hold invoice is within pre-expiry safety margin; must default to automatic refund',
        );
      }
    }
  }

  if ((action === 'OPEN_DISPUTE' || action === 'RESOLVE_RELEASE' || action === 'RESOLVE_FORFEIT') && !input.reason?.trim()) {
    throw new GuardViolationError(action, 'mandatory reason required for manual dispute/resolution');
  }
}

/**
 * Pure, idempotent commitment state transition function.
 * All commitment state changes in Hasp must flow through this function.
 */
export function transitionCommitment(
  current: CommitmentRecord,
  input: TransitionInput,
): TransitionResult {
  if (!input.idempotencyKey.trim()) {
    throw new GuardViolationError(input.action, 'idempotencyKey must be non-empty');
  }

  // Exact idempotent replay returns a no-op without duplicating audit events.
  if (current.lastIdempotencyKey === input.idempotencyKey) {
    return {
      changed: false,
      commitment: current,
      auditEntry: null,
    };
  }

  if (TERMINAL_STATES.has(current.state)) {
    throw new IllegalTransitionError(
      current.state,
      input.action,
      `Terminal state ${current.state} cannot transition via ${input.action}`,
    );
  }

  const nextState = TRANSITION_TABLE[current.state]?.[input.action];
  if (!nextState) {
    throw new IllegalTransitionError(current.state, input.action);
  }

  runGuards(current, input);

  const nextRecord: CommitmentRecord = {
    ...current,
    state: nextState,
    lastIdempotencyKey: input.idempotencyKey,
    paymentHash: input.paymentHash ?? current.paymentHash,
    invoiceExpiresAtMs: input.invoiceExpiresAtMs ?? current.invoiceExpiresAtMs,
    checkinId: input.checkinId ?? current.checkinId,
    updatedAtMs: input.nowMs,
  };

  return {
    changed: true,
    commitment: nextRecord,
    auditEntry: {
      commitmentId: current.id,
      fromState: current.state,
      toState: nextState,
      action: input.action,
      actor: input.actor,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      occurredAtMs: input.nowMs,
    },
  };
}
