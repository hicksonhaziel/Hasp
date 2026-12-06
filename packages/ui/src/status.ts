import { tokens, type ThemeMode } from './tokens.js';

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
  const palette = tokens.color[mode];
  return {
    '--hasp-bg': palette.bg,
    '--hasp-surface': palette.surface,
    '--hasp-surface-muted': palette.surfaceMuted,
    '--hasp-text': palette.text,
    '--hasp-text-muted': palette.textMuted,
    '--hasp-border': palette.border,
    '--hasp-accent-blue': palette.accentBlue,
    '--hasp-accent-periwinkle': palette.accentPeriwinkle,
    '--hasp-accent-orchid': palette.accentOrchid,
    '--hasp-locked': palette.locked,
    '--hasp-locked-soft': palette.lockedSoft,
    '--hasp-released': palette.released,
    '--hasp-released-soft': palette.releasedSoft,
    '--hasp-forfeited': palette.forfeited,
    '--hasp-forfeited-soft': palette.forfeitedSoft,
    '--hasp-danger': palette.danger,
    '--hasp-danger-soft': palette.dangerSoft,
    '--hasp-primary': palette.primary,
    '--hasp-primary-text': palette.primaryText,
  };
}
