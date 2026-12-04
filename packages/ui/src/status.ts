import type { ThemeMode } from './tokens.js';

export type CommitmentBadgeKind =
  | 'registered'
  | 'waitlisted'
  | 'invited'
  | 'pending'
  | 'locked'
  | 'released'
  | 'forfeited'
  | 'noshow'
  | 'expired'
  | 'disputed';

export interface StatusMeta {
  kind: CommitmentBadgeKind;
  label: string;
  headline: string;
}

const STATE_MAP: Record<string, StatusMeta> = {
  REGISTERED: { kind: 'registered', label: 'Registered', headline: 'Seat reserved' },
  WAITLISTED: { kind: 'waitlisted', label: 'Waitlisted', headline: 'On the waitlist' },
  INVITED_TO_LOCK: { kind: 'invited', label: 'Confirm seat', headline: 'Ready to lock deposit' },
  LOCK_PENDING: { kind: 'pending', label: 'Locking', headline: 'Locking deposit...' },
  LOCK_FAILED: { kind: 'pending', label: 'Retry lock', headline: 'Lock payment failed' },
  LOCK_TIMEOUT: { kind: 'expired', label: 'Seat released', headline: 'Lock window expired' },
  LOCKED: { kind: 'locked', label: 'Locked', headline: 'Deposit locked' },
  CHECKED_IN: { kind: 'released', label: 'Checked in', headline: 'Releasing deposit...' },
  CANCELLED_EARLY: { kind: 'released', label: 'Cancelled', headline: 'Releasing deposit...' },
  RELEASING: { kind: 'released', label: 'Releasing', headline: 'Opening latch...' },
  RELEASED: { kind: 'released', label: 'Released', headline: 'Deposit returned' },
  NO_SHOW: { kind: 'noshow', label: 'No-show', headline: 'Grace period ended' },
  SETTLING: { kind: 'forfeited', label: 'Settling', headline: 'Settling forfeit...' },
  FORFEITED: { kind: 'forfeited', label: 'Forfeited', headline: 'Deposit forfeited' },
  PAID_OUT: { kind: 'forfeited', label: 'Paid out', headline: 'Forfeit settled' },
  EXPIRED: { kind: 'expired', label: 'Auto-returned', headline: 'Hold expired automatically' },
  DISPUTED: { kind: 'disputed', label: 'In review', headline: 'Manual review open' },
};

export function getStatusMeta(state: string): StatusMeta {
  return STATE_MAP[state] ?? { kind: 'registered', label: state, headline: state };
}

export function getThemeStyleVars(mode: ThemeMode): Record<string, string> {
  if (mode === 'dark') {
    return {
      '--hasp-bg': '#09090B',
      '--hasp-surface': '#18181B',
      '--hasp-surface-muted': '#27272A',
      '--hasp-text': '#FAFAFA',
      '--hasp-text-muted': '#A1A1AA',
      '--hasp-border': '#27272A',
    };
  }
  return {
    '--hasp-bg': '#FAFAF9',
    '--hasp-surface': '#FFFFFF',
    '--hasp-surface-muted': '#F4F4F5',
    '--hasp-text': '#18181B',
    '--hasp-text-muted': '#52525B',
    '--hasp-border': '#E4E4E7',
  };
}
