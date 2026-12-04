/**
 * Hasp Design Tokens (`P1-11` / Spec Section 7.5).
 * Accent for locked, accent for released, neutral for forfeited.
 */
export const tokens = {
  color: {
    light: {
      bg: '#FAFAF9',
      surface: '#FFFFFF',
      surfaceMuted: '#F4F4F5',
      text: '#18181B',
      textMuted: '#52525B',
      border: '#E4E4E7',
      locked: '#D97706',       // Amber lock accent
      lockedSoft: '#FEF3C7',
      released: '#059669',     // Emerald release accent
      releasedSoft: '#D1FAE5',
      forfeited: '#52525B',    // Neutral slate for forfeited (calm, non-celebratory)
      forfeitedSoft: '#F4F4F5',
      danger: '#DC2626',
      dangerSoft: '#FEE2E2',
      primary: '#18181B',
      primaryText: '#FFFFFF',
    },
    dark: {
      bg: '#09090B',
      surface: '#18181B',
      surfaceMuted: '#27272A',
      text: '#FAFAFA',
      textMuted: '#A1A1AA',
      border: '#27272A',
      locked: '#F59E0B',
      lockedSoft: '#451A03',
      released: '#10B981',
      releasedSoft: '#064E3B',
      forfeited: '#A1A1AA',
      forfeitedSoft: '#27272A',
      danger: '#EF4444',
      dangerSoft: '#450A0A',
      primary: '#FAFAFA',
      primaryText: '#09090B',
    },
  },
  spacing: {
    xs: '0.25rem',
    sm: '0.5rem',
    md: '1rem',
    lg: '1.5rem',
    xl: '2rem',
    '2xl': '3rem',
  },
  radius: {
    sm: '0.375rem',
    md: '0.75rem',
    lg: '1rem',
    full: '9999px',
  },
  typography: {
    fontSans: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    fontMono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  },
} as const;

export type ThemeMode = 'light' | 'dark';
