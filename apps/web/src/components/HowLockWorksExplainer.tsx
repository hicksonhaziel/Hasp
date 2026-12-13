'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, CheckCircle, LockSimple, ShieldCheck, Timer } from '@phosphor-icons/react';
import { HaspMarkA } from './HaspMarkA';

const STEPS = [
  {
    id: 'lock',
    step: '01',
    title: 'Confirm your seat',
    summary:
      'Your wallet holds the deposit until the event is resolved. Demo funds come from a Hasp-operated test node.',
    markState: 'locked' as const,
    icon: LockSimple,
  },
  {
    id: 'checkin',
    step: '02',
    title: 'Arrive or pass your seat on',
    summary:
      'Check in at the door or cancel before the cutoff. Hasp asks Fiber to release the hold. An early cancellation opens the seat for someone waiting.',
    markState: 'released' as const,
    icon: CheckCircle,
  },
  {
    id: 'safety',
    step: '03',
    title: 'Know the deadline',
    summary:
      'If you miss check-in, the host can settle after grace under the event policy. During outages, a hold can last beyond the invoice deadline.',
    markState: 'released' as const,
    icon: Timer,
  },
];

export function HowLockWorksExplainer() {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = STEPS[activeIdx];
  const Icon = current.icon;

  return (
    <div
      style={{
        backgroundColor: 'var(--hasp-surface)',
        borderColor: 'var(--hasp-border)',
      }}
      className="overflow-hidden rounded-3xl border p-5 sm:p-7"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--hasp-locked)' }}>
            <ShieldCheck size={15} weight="duotone" />
            Channel-native safety · No escrow pool
          </div>
          <h2 className="mt-1 font-display text-2xl tracking-tight">How a Fiber Hold Lock works</h2>
        </div>

        <button
          type="button"
          onClick={() => setActiveIdx((prev) => (prev + 1) % STEPS.length)}
          style={{
            borderColor: 'var(--hasp-border)',
            backgroundColor: 'var(--hasp-surface-muted)',
          }}
          className="inline-flex items-center gap-3 self-start rounded-2xl border px-4 py-2 text-xs font-semibold"
        >
          <HaspMarkA state={current.markState} size={22} />
          <span>Latch: {current.markState === 'locked' ? 'Locked Hold' : 'Instant Release'}</span>
          <ArrowRight size={14} weight="duotone" />
        </button>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {STEPS.map((s, idx) => {
          const isSelected = idx === activeIdx;
          const StepIcon = s.icon;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveIdx(idx)}
              style={{
                backgroundColor: isSelected ? 'var(--hasp-locked-soft)' : 'var(--hasp-surface-muted)',
                borderColor: isSelected ? 'var(--hasp-locked)' : 'transparent',
              }}
              className="relative rounded-2xl border p-4 text-left transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold" style={{ color: 'var(--hasp-locked)' }}>
                  STEP {s.step}
                </span>
                <StepIcon
                  size={18}
                  weight="duotone"
                  style={{ color: isSelected ? 'var(--hasp-locked)' : 'var(--hasp-text-muted)' }}
                />
              </div>
              <div className="mt-2 font-display text-base leading-snug">{s.title}</div>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={current.id}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.2 }}
          style={{
            backgroundColor: 'var(--hasp-surface-muted)',
            borderColor: 'var(--hasp-border)',
          }}
          className="mt-4 flex items-start gap-3 rounded-2xl border p-4 text-sm leading-relaxed"
        >
          <Icon size={20} weight="duotone" className="mt-0.5 shrink-0" style={{ color: 'var(--hasp-locked)' }} />
          <p style={{ color: 'var(--hasp-text-muted)' }}>{current.summary}</p>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
