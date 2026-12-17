import { SETTLEMENT_WINDOW_MS } from './expiry.js';

export interface EventValidationInput {
  startsAtMs: number;
  endsAtMs: number;
  nowMs: number;
  mode: 'confirm_to_lock' | 'lock_at_rsvp' | 'per_session' | 'soft_gating' | 'baseline_off';
  depositShannons: bigint;
  lockWindowHours: number;
  graceMinutes: number;
  cancelCutoffHours: number;
  maxProvenHoldMs: number;
  safetyMarginMs: number;
}

export interface EventValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validate organiser commitment settings against proven Fiber bounds (`P2-02` / Spike S3).
 */
export function validateEventCommitmentSettings(
  input: EventValidationInput,
): EventValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (input.endsAtMs <= input.startsAtMs) {
    errors.push('Event end time must be after start time.');
  }

  const eventDurationMs = input.endsAtMs - input.startsAtMs;
  if (eventDurationMs > 24 * 3600_000) {
    warnings.push('Single events longer than 24h are best split into per-session holds.');
  }

  if (input.mode !== 'baseline_off' && input.depositShannons <= 0n) {
    errors.push('Deposit amount must be greater than 0 CKB unless mode is Baseline (Off).');
  }

  if (input.lockWindowHours < 1 || input.lockWindowHours > 168) {
    errors.push('Lock window must be between 1h and 168h (7 days, S3 multi-hop cap).');
  }

  if (input.graceMinutes < 0 || input.graceMinutes > 240) {
    errors.push('Grace period must be between 0 and 240 minutes.');
  }

  const firstLockMs = input.mode === 'lock_at_rsvp'
    ? input.nowMs
    : Math.max(input.nowMs, input.startsAtMs - input.lockWindowHours * 3600_000);
  const holdEndMs = input.endsAtMs + input.graceMinutes * 60_000 + SETTLEMENT_WINDOW_MS + input.safetyMarginMs;
  if (input.mode !== 'baseline_off' && holdEndMs - firstLockMs > input.maxProvenHoldMs) {
    errors.push('Allow 7 days at most from first lock through grace and settlement. Open confirmation later or shorten the event.');
  }

  if (input.cancelCutoffHours < 0 || input.cancelCutoffHours > 168) {
    errors.push('Early-cancel cutoff must be between 0 and 168 hours.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Compute settled, paid-out, and available organiser balance purely with bigint arithmetic (`ORG-14`).
 */
export function computeOrganiserBalance(params: {
  settledForfeitAmountsRaw: string[];
  paidOutAmountsRaw: string[];
}): {
  settledTotalRaw: string;
  paidOutTotalRaw: string;
  availableBalanceRaw: string;
} {
  let settled = 0n;
  for (const amt of params.settledForfeitAmountsRaw) {
    settled += BigInt(amt);
  }
  let paidOut = 0n;
  for (const amt of params.paidOutAmountsRaw) {
    paidOut += BigInt(amt);
  }
  const available = settled > paidOut ? settled - paidOut : 0n;
  return {
    settledTotalRaw: settled.toString(),
    paidOutTotalRaw: paidOut.toString(),
    availableBalanceRaw: available.toString(),
  };
}
