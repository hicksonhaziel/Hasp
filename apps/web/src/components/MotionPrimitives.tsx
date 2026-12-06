'use client';

import { motion, type HTMLMotionProps } from 'framer-motion';
import { getStatusMeta } from '@hasp/ui';

export const HASP_EASE = [0.22, 1, 0.36, 1] as const;

export function FadeInView({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, delay, ease: HASP_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerContainer({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: 0.06, delayChildren: 0.04 },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 14, scale: 0.985 },
        visible: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: { duration: 0.38, ease: HASP_EASE },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function MotionSurface({
  children,
  interactive = false,
  className = '',
  style,
  ...rest
}: HTMLMotionProps<'div'> & { interactive?: boolean }) {
  return (
    <motion.div
      whileHover={
        interactive
          ? { y: -3, transition: { type: 'spring', stiffness: 420, damping: 28 } }
          : undefined
      }
      whileTap={interactive ? { scale: 0.992 } : undefined}
      style={{
        backgroundColor: 'var(--hasp-surface)',
        borderColor: 'var(--hasp-border)',
        ...style,
      }}
      className={`rounded-3xl border shadow-sm transition-shadow ${interactive ? 'hover:shadow-md' : ''} ${className}`}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function StatusPill({ state, className = '' }: { state: string; className?: string }) {
  const meta = getStatusMeta(state);

  let bg = 'var(--hasp-surface-muted)';
  let fg = 'var(--hasp-text-muted)';
  let dotColor = 'var(--hasp-accent-periwinkle)';
  let pulse = false;

  if (meta.kind === 'locked' || meta.kind === 'invited' || meta.kind === 'pending') {
    bg = 'var(--hasp-locked-soft)';
    fg = 'var(--hasp-locked)';
    dotColor = 'var(--hasp-locked)';
    pulse = state === 'LOCKED' || state === 'LOCK_PENDING' || state === 'INVITED_TO_LOCK';
  } else if (meta.kind === 'released') {
    bg = 'var(--hasp-released-soft)';
    fg = 'var(--hasp-released)';
    dotColor = 'var(--hasp-released)';
    pulse = state === 'RELEASING' || state === 'CHECKED_IN';
  } else if (meta.kind === 'noshow' || meta.kind === 'disputed') {
    bg = 'var(--hasp-danger-soft)';
    fg = 'var(--hasp-danger)';
    dotColor = 'var(--hasp-danger)';
  } else if (meta.kind === 'forfeited') {
    bg = 'var(--hasp-forfeited-soft)';
    fg = 'var(--hasp-forfeited)';
    dotColor = 'var(--hasp-forfeited)';
  }

  return (
    <span
      style={{ backgroundColor: bg, color: fg }}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-sans text-xs font-semibold ${className}`}
    >
      <span className="relative flex h-2 w-2">
        {pulse && (
          <span
            style={{ backgroundColor: dotColor }}
            className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60"
          />
        )}
        <span style={{ backgroundColor: dotColor }} className="relative inline-flex h-2 w-2 rounded-full" />
      </span>
      {meta.label}
    </span>
  );
}
