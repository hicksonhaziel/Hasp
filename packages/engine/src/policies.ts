import { createHash } from 'node:crypto';

export type ExperimentArm = 'deposit' | 'reminder_only';

/**
 * Deterministic 50/50 (or custom ratio) experiment assignment (`ORG-16`).
 * Using SHA-256 on the registration key guarantees idempotency on duplicate requests.
 */
export function assignExperimentArm(params: {
  seedKey: string;
  depositRatio?: number;
}): ExperimentArm {
  const ratio = Math.max(0, Math.min(1, params.depositRatio ?? 0.5));
  if (ratio <= 0) return 'reminder_only';
  if (ratio >= 1) return 'deposit';
  const digest = createHash('sha256').update(params.seedKey).digest();
  const bucket = digest.readUInt32BE(0) / 0x1_0000_0000;
  return bucket < ratio ? 'deposit' : 'reminder_only';
}

export interface KickbackShare {
  recipientId: string;
  amountRaw: bigint;
}

/**
 * Evenly divide settled forfeit pool across attendees who checked in (`POL-02`),
 * distributing remainder shannons deterministically so zero value is stranded.
 */
export function computeKickbackDistribution(params: {
  forfeitedTotalRaw: bigint;
  eligibleRecipientIds: string[];
}): KickbackShare[] {
  if (params.forfeitedTotalRaw <= 0n || params.eligibleRecipientIds.length === 0) {
    return [];
  }
  const count = BigInt(params.eligibleRecipientIds.length);
  const baseShare = params.forfeitedTotalRaw / count;
  let remainder = params.forfeitedTotalRaw % count;

  return params.eligibleRecipientIds.map((recipientId) => {
    const extra = remainder > 0n ? 1n : 0n;
    if (remainder > 0n) remainder -= 1n;
    return { recipientId, amountRaw: baseShare + extra };
  });
}

export interface SplitPolicyResult {
  organiserRaw: bigint;
  donationRaw: bigint;
  kickbackPoolRaw: bigint;
  kickbacks: KickbackShare[];
}

/**
 * Split settled forfeit funds by integer percentage weights summing to 100 (`POL-04`).
 */
export function computeSplitDistribution(params: {
  forfeitedTotalRaw: bigint;
  organiserPct: number;
  kickbackPct: number;
  donationPct: number;
  eligibleRecipientIds: string[];
}): SplitPolicyResult {
  const totalPct = params.organiserPct + params.kickbackPct + params.donationPct;
  if (totalPct !== 100 || params.organiserPct < 0 || params.kickbackPct < 0 || params.donationPct < 0) {
    throw new RangeError('Split percentages must be non-negative integers summing to 100');
  }
  if (params.forfeitedTotalRaw <= 0n) {
    return { organiserRaw: 0n, donationRaw: 0n, kickbackPoolRaw: 0n, kickbacks: [] };
  }

  let kickbackPoolRaw = (params.forfeitedTotalRaw * BigInt(params.kickbackPct)) / 100n;
  const donationRaw = (params.forfeitedTotalRaw * BigInt(params.donationPct)) / 100n;
  let organiserRaw = params.forfeitedTotalRaw - kickbackPoolRaw - donationRaw;

  // If no attendees showed up to receive kickback, roll unclaimed pool to organiser
  const kickbacks = computeKickbackDistribution({
    forfeitedTotalRaw: kickbackPoolRaw,
    eligibleRecipientIds: params.eligibleRecipientIds,
  });
  if (kickbackPoolRaw > 0n && kickbacks.length === 0) {
    organiserRaw += kickbackPoolRaw;
    kickbackPoolRaw = 0n;
  }

  return { organiserRaw, donationRaw, kickbackPoolRaw, kickbacks };
}

/**
 * Appointment mode (`POL-05`): apply a held deposit toward the final bill or ticket total.
 */
export function computeCreditAllocation(params: {
  depositRaw: bigint;
  billTotalRaw: bigint;
}): {
  creditAppliedRaw: bigint;
  remainingDueRaw: bigint;
  excessRefundRaw: bigint;
} {
  if (params.depositRaw < 0n || params.billTotalRaw < 0n) {
    throw new RangeError('Amounts must be non-negative');
  }
  const creditAppliedRaw = params.depositRaw < params.billTotalRaw ? params.depositRaw : params.billTotalRaw;
  const remainingDueRaw = params.billTotalRaw - creditAppliedRaw;
  const excessRefundRaw = params.depositRaw - creditAppliedRaw;
  return { creditAppliedRaw, remainingDueRaw, excessRefundRaw };
}
