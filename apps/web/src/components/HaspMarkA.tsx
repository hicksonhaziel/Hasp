'use client';

import { motion } from 'framer-motion';
import { tokens } from '@hasp/ui';

type HaspMarkProps = {
  state?: 'locked' | 'released';
  size?: number;
  monochrome?: boolean;
  framed?: boolean;
  className?: string;
};

/**
 * Interactive Hasp latch mark — spring-animated hinged arm snaps shut on lock and swings open on release.
 * Use `framed` on light surfaces so `#D4ECFF / #9EB3F7 / #D99BFF` keeps crisp dark-mode contrast.
 */
export function HaspMarkA({
  state = 'locked',
  size = 40,
  monochrome = false,
  framed = false,
  className = '',
}: HaspMarkProps) {
  const isReleased = state === 'released';
  const { mark } = tokens.brand;

  const svg = (
    <svg
      width={framed ? Math.round(size * 0.62) : size}
      height={Math.round((framed ? size * 0.62 : size) * 1.12)}
      viewBox="0 0 100 112"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={`Hasp logo — ${state}`}
      className={framed ? '' : className}
    >
      {/* Left anchor stem */}
      <rect
        x="12"
        y="8"
        width="24"
        height="96"
        rx="8"
        fill={monochrome ? 'currentColor' : mark.stem}
      />

      {/* Spring-hinged latch arm — swings open smoothly on release, snaps shut on lock */}
      <motion.g
        initial={false}
        animate={
          isReleased
            ? { rotate: -24, x: 2, y: -2 }
            : { rotate: 0, x: 0, y: 0 }
        }
        transition={{
          type: 'spring',
          stiffness: 360,
          damping: 22,
          mass: 0.75,
        }}
        style={{ transformOrigin: '41px 32px' }}
      >
        <path
          d="M 41 32 H 54 A 34 34 0 0 1 88 66 V 79 L 64 67 V 66 A 10 10 0 0 0 54 56 H 41 Z"
          fill={monochrome ? 'currentColor' : mark.latch}
        />
      </motion.g>

      {/* Lower catch block */}
      <path
        d="M 64 72 L 88 84 V 96 A 8 8 0 0 1 80 104 H 72 A 8 8 0 0 1 64 96 Z"
        fill={monochrome ? 'currentColor' : mark.catch}
      />
    </svg>
  );

  if (!framed) return svg;

  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center rounded-xl border border-[#252A38] bg-[#11131A] shadow-sm ${className}`}
    >
      {svg}
    </span>
  );
}
