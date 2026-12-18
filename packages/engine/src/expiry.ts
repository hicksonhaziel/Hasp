// Give the host time to act after grace, before the pre-expiry guard closes.
export const SETTLEMENT_WINDOW_MS = 5 * 60_000;

export interface HoldExpiryParams {
  nowMs: number;
  eventEndsAtMs: number;
  graceDurationMs: number;
  safetyMarginMs: number;
  minHoldDeltaMs: number;
  maxHoldDeltaMs: number;
}

export interface HoldExpiryResult {
  finalExpiryDeltaMs: number;
  expiresAtMs: number;
  clampedToMin: boolean;
  clampedToMax: boolean;
}

/**
 * Compute Fiber hold invoice `final_expiry_delta` clamped to proven network bounds (`ENG-03`).
 */
export function computeHoldExpiryDelta(params: HoldExpiryParams): HoldExpiryResult {
  const desiredExpiresAtMs = params.eventEndsAtMs + params.graceDurationMs + SETTLEMENT_WINDOW_MS + params.safetyMarginMs;
  const desiredDeltaMs = desiredExpiresAtMs - params.nowMs;

  let clampedToMin = false;
  let clampedToMax = false;
  let finalExpiryDeltaMs = desiredDeltaMs;

  if (finalExpiryDeltaMs < params.minHoldDeltaMs) {
    finalExpiryDeltaMs = params.minHoldDeltaMs;
    clampedToMin = true;
  } else if (finalExpiryDeltaMs > params.maxHoldDeltaMs) {
    finalExpiryDeltaMs = params.maxHoldDeltaMs;
    clampedToMax = true;
  }

  return {
    finalExpiryDeltaMs,
    expiresAtMs: params.nowMs + finalExpiryDeltaMs,
    clampedToMin,
    clampedToMax,
  };
}
