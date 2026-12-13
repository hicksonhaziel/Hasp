export type CommitmentState =
  | 'REGISTERED'
  | 'WAITLISTED'
  | 'INVITED_TO_LOCK'
  | 'LOCK_PENDING'
  | 'LOCK_TIMEOUT'
  | 'LOCK_FAILED'
  | 'LOCKED'
  | 'CHECKED_IN'
  | 'CANCELLED_EARLY'
  | 'RELEASING'
  | 'RELEASED'
  | 'NO_SHOW'
  | 'SETTLING'
  | 'FORFEITED'
  | 'PAID_OUT'
  | 'EXPIRED'
  | 'DISPUTED';

export const TERMINAL_STATES: ReadonlySet<CommitmentState> = new Set([
  'LOCK_TIMEOUT',
  'RELEASED',
  'PAID_OUT',
  'EXPIRED',
]);

export type TransitionAction =
  | 'WAITLIST'
  | 'PROMOTE_FROM_WAITLIST'
  | 'PROMOTE_WITHOUT_DEPOSIT'
  | 'INVITE_TO_LOCK'
  | 'CREATE_LOCK_INVOICE'
  | 'LOCK_CONFIRMED'
  | 'LOCK_EXPIRED_UNPAID'
  | 'LOCK_PAYMENT_FAILED'
  | 'RETRY_LOCK'
  | 'CHECK_IN'
  | 'CANCEL_EARLY'
  | 'EVENT_CANCELLED'
  | 'MARK_NO_SHOW'
  | 'BEGIN_RELEASE'
  | 'CONFIRM_RELEASED'
  | 'BEGIN_SETTLE'
  | 'CONFIRM_FORFEITED'
  | 'MARK_PAID_OUT'
  | 'HOLD_EXPIRED'
  | 'OPEN_DISPUTE'
  | 'RESOLVE_RELEASE'
  | 'RESOLVE_FORFEIT';

export interface CommitmentRecord {
  id: string;
  state: CommitmentState;
  lastIdempotencyKey?: string;
  eventStartsAtMs: number;
  eventEndsAtMs: number;
  graceEndsAtMs: number;
  cancelCutoffAtMs: number;
  lockWindowClosesAtMs: number;
  invoiceExpiresAtMs?: number;
  paymentHash?: string;
  checkinId?: string;
  updatedAtMs: number;
}

export interface TransitionActor {
  kind: 'system' | 'attendee' | 'organiser' | 'staff' | 'operator';
  id: string;
}

export interface TransitionInput {
  action: TransitionAction;
  idempotencyKey: string;
  actor: TransitionActor;
  nowMs: number;
  reason?: string;
  paymentHash?: string;
  invoiceExpiresAtMs?: number;
  checkinId?: string;
  safetyMarginMs?: number;
}

export interface AuditEntry {
  commitmentId: string;
  fromState: CommitmentState;
  toState: CommitmentState;
  action: TransitionAction;
  actor: TransitionActor;
  idempotencyKey: string;
  reason?: string;
  occurredAtMs: number;
}

export interface TransitionResult {
  changed: boolean;
  commitment: CommitmentRecord;
  auditEntry: AuditEntry | null;
}

export class IllegalTransitionError extends Error {
  constructor(
    public readonly state: CommitmentState,
    public readonly action: TransitionAction,
    message?: string,
  ) {
    super(message ?? `Illegal transition: cannot perform ${action} from state ${state}`);
    this.name = 'IllegalTransitionError';
  }
}

export class GuardViolationError extends Error {
  constructor(
    public readonly action: TransitionAction,
    message: string,
  ) {
    super(`Guard failed for ${action}: ${message}`);
    this.name = 'GuardViolationError';
  }
}
