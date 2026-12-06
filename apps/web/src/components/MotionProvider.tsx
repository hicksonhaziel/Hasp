'use client';

import { MotionConfig } from 'framer-motion';

/**
 * Global Framer Motion configuration respecting OS `prefers-reduced-motion` (`Agents.md` Rule 11 / UX polish).
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
