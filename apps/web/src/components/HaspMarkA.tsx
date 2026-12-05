'use client';

import { tokens } from '@hasp/ui';

type HaspMarkProps = {
  state?: 'locked' | 'released';
  size?: number;
  monochrome?: boolean;
  className?: string;
};

/**
 * Interactive Hasp latch mark — hinged arm snaps shut on lock and swings open on release.
 * Respects prefers-reduced-motion cleanly via CSS transition utilities.
 */
export function HaspMarkA({
  state = 'locked',
  size = 40,
  monochrome = false,
  className = '',
}: HaspMarkProps) {
  const isReleased = state === 'released';
  const { mark } = tokens.brand;

  return (
    <svg
      width={size}
      height={Math.round(size * 1.12)}
      viewBox="0 0 100 112"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={`Hasp logo — ${state}`}
      className={className}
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

      {/* Hinged latch arm — swings open on release, snaps shut on lock */}
      <g
        style={{
          transformOrigin: '41px 32px',
          transform: isReleased ? 'rotate(-22deg) translate(2px, -2px)' : 'rotate(0deg)',
          transition: 'transform 420ms cubic-bezier(0.34, 1.56, 0.64, 1)',
        }}
        className="motion-reduce:transition-none"
      >
        <path
          d="M 41 32 H 54 A 34 34 0 0 1 88 66 V 79 L 64 67 V 66 A 10 10 0 0 0 54 56 H 41 Z"
          fill={monochrome ? 'currentColor' : mark.latch}
        />
      </g>

      {/* Lower catch block */}
      <path
        d="M 64 72 L 88 84 V 96 A 8 8 0 0 1 80 104 H 72 A 8 8 0 0 1 64 96 Z"
        fill={monochrome ? 'currentColor' : mark.catch}
      />
    </svg>
  );
}
