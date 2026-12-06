import { createHash } from 'node:crypto';

export type ReliabilityBand = 'hidden' | 'new' | 'building' | 'reliable' | 'trusted';

export interface ReliabilitySummary {
  band: ReliabilityBand;
  scorePct: number | null;
  showsCount: number;
  noshowsCount: number;
  optedOut: boolean;
}

/**
 * Hash attendee identity for privacy-preserving reliability scoring (`REL-01` / `REL-03`).
 */
export function hashReliabilitySubject(identifier: string, salt = 'hasp-reliability-v1'): string {
  const normalized = identifier.trim().toLowerCase();
  return createHash('sha256').update(`${salt}:${normalized}`).digest('hex');
}

/**
 * Compute private reliability metrics and organiser-visible trust band (`REL-01`, `REL-03`).
 */
export function computeReliabilityProfile(params: {
  showsCount: number;
  noshowsCount: number;
  optedOut: boolean;
}): ReliabilitySummary {
  if (params.optedOut) {
    return {
      band: 'hidden',
      scorePct: null,
      showsCount: 0,
      noshowsCount: 0,
      optedOut: true,
    };
  }
  const total = params.showsCount + params.noshowsCount;
  if (total === 0) {
    return {
      band: 'new',
      scorePct: null,
      showsCount: 0,
      noshowsCount: 0,
      optedOut: false,
    };
  }
  const scorePct = Math.round((params.showsCount / total) * 100);
  let band: ReliabilityBand = 'building';
  if (params.showsCount >= 3 && scorePct >= 90) {
    band = 'trusted';
  } else if (params.showsCount >= 1 && scorePct >= 75) {
    band = 'reliable';
  }
  return {
    band,
    scorePct,
    showsCount: params.showsCount,
    noshowsCount: params.noshowsCount,
    optedOut: false,
  };
}

/**
 * Evaluate whether an event can automatically waive the deposit for a reliable attendee (`REL-02`).
 */
export function isDepositWaivedForAttendee(params: {
  showsCount: number;
  noshowsCount: number;
  optedOut: boolean;
  waiverMinShows: number | null | undefined;
}): { waived: boolean; reason?: string } {
  if (!params.waiverMinShows || params.waiverMinShows <= 0) {
    return { waived: false };
  }
  if (params.optedOut) {
    return { waived: false };
  }
  const profile = computeReliabilityProfile({
    showsCount: params.showsCount,
    noshowsCount: params.noshowsCount,
    optedOut: false,
  });
  if (
    profile.showsCount >= params.waiverMinShows &&
    (profile.scorePct ?? 0) >= 80
  ) {
    return {
      waived: true,
      reason: `Deposit waived automatically (${profile.band} tier: ${profile.showsCount} shows, ${profile.scorePct}%)`,
    };
  }
  return { waived: false };
}
