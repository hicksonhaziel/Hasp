'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle,
  MoonStars,
  QrCode,
  ShieldCheck,
  SunDim,
  WarningCircle,
  WifiSlash,
} from '@phosphor-icons/react';
import { apiFetch, getSavedStaffToken, saveStaffToken } from '@/lib/api';
import { HaspMarkA } from '@/components/HaspMarkA';
import { MotionSurface } from '@/components/MotionPrimitives';
import { QrScanner } from '@/components/QrScanner';
import { useTheme } from '@/components/ThemeProvider';

interface StaffSessionInfo {
  label: string;
  eventId: string;
  eventSlug: string;
  eventTitle: string;
}

function StaffScannerInner() {
  const params = useSearchParams();
  const { mode, toggle } = useTheme();
  const [tokenInput, setTokenInput] = useState('');
  const [staffInfo, setStaffInfo] = useState<StaffSessionInfo | null>(null);
  const [passToken, setPassToken] = useState('');
  const [queued, setQueued] = useState<Array<{ personalToken: string; queuedAt: string }>>([]);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resolveStaffToken = useCallback(async (tok: string) => {
    try {
      saveStaffToken(tok);
      const info = await apiFetch<StaffSessionInfo>(`/api/staff/resolve?token=${encodeURIComponent(tok)}`);
      setStaffInfo(info);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    const queryTok = params.get('token') ?? getSavedStaffToken();
    if (queryTok) {
      setTokenInput(queryTok);
      void resolveStaffToken(queryTok);
    }
  }, [params, resolveStaffToken]);

  async function processPersonalPass(raw: string) {
    const cleaned = raw.trim();
    if (!cleaned.startsWith('hasp1.')) {
      setError('Invalid attendee QR code (must begin with hasp1.)');
      return;
    }
    const cmtId = cleaned.split('.')[1];
    setError(null);
    setResultMsg(null);
    try {
      const res = await apiFetch<{ releaseLatencyMs?: number }>(`/api/commitments/${cmtId}/checkin`, {
        method: 'POST',
        body: JSON.stringify({
          method: 'staff_scan',
          personalToken: cleaned,
          staffId: staffInfo?.label ?? 'door-staff',
        }),
      });
      setResultMsg(`Checked in & deposit unlocked in ${res.releaseLatencyMs ?? '—'} ms!`);
      setPassToken('');
    } catch (err) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setQueued((q) => [...q, { personalToken: cleaned, queuedAt: new Date().toISOString() }]);
        setResultMsg('Offline mode: check-in cached safely for sync.');
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
  }

  async function syncOfflineQueue() {
    if (!staffInfo || queued.length === 0) return;
    try {
      const res = await apiFetch<{ processed: number }>(
        `/api/events/${staffInfo.eventSlug}/checkin-batch`,
        { method: 'POST', body: JSON.stringify({ items: queued }) },
      );
      setQueued([]);
      setResultMsg(`Synced ${res.processed} queued passes!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="min-h-screen hasp-gradient-mesh">
      {/* Focused Staff App Bar ONLY — strictly no website navbar or footer */}
      <header
        style={{
          backgroundColor: 'var(--hasp-surface)',
          borderColor: 'var(--hasp-border)',
        }}
        className="border-b px-4 py-3"
      >
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <HaspMarkA framed state="released" size={32} />
            <div>
              <div className="font-display text-base leading-none">Hasp Door Staff</div>
              <div className="mt-0.5 text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                {staffInfo ? `${staffInfo.eventTitle} · ${staffInfo.label}` : 'Check-in-only mode'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggle}
              aria-label="Toggle theme"
              style={{
                borderColor: 'var(--hasp-border)',
                backgroundColor: 'var(--hasp-surface-muted)',
              }}
              className="flex h-8 w-8 items-center justify-center rounded-xl border"
            >
              {mode === 'light' ? <MoonStars size={15} weight="duotone" /> : <SunDim size={15} weight="duotone" />}
            </button>
            <Link
              href="/organiser"
              style={{
                borderColor: 'var(--hasp-border)',
                backgroundColor: 'var(--hasp-surface-muted)',
              }}
              className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold"
            >
              <ArrowLeft size={13} weight="duotone" /> Exit
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
        {!staffInfo ? (
          <MotionSurface className="p-6">
            <div className="font-display text-xl">Activate Door Scanner</div>
            <p className="mt-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
              Open the staff link generated in your event workbench or paste the scoped staff token below.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void resolveStaffToken(tokenInput.trim());
              }}
              className="mt-4 space-y-3"
            >
              <input
                type="text"
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste staff link token..."
                style={{
                  backgroundColor: 'var(--hasp-surface-muted)',
                  borderColor: 'var(--hasp-border)',
                }}
                className="w-full rounded-2xl border px-3.5 py-2.5 font-mono text-xs outline-none"
              />
              <button
                type="submit"
                style={{
                  backgroundColor: 'var(--hasp-primary)',
                  color: 'var(--hasp-primary-text)',
                }}
                className="w-full rounded-2xl px-4 py-2.5 text-xs font-semibold"
              >
                Connect Door Session
              </button>
            </form>
          </MotionSurface>
        ) : (
          <MotionSurface className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-display text-xl">
                <QrCode size={22} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                Scan Attendee Pass
              </div>
              <span
                style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
              >
                <ShieldCheck size={13} weight="duotone" /> Scoped Role
              </span>
            </div>

            {resultMsg && (
              <div
                style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
                className="flex items-center gap-2 rounded-2xl p-3 text-xs font-semibold"
              >
                <CheckCircle size={17} weight="duotone" />
                <span>{resultMsg}</span>
              </div>
            )}

            {error && (
              <div
                style={{ backgroundColor: 'var(--hasp-danger-soft)', color: 'var(--hasp-danger)' }}
                className="flex items-center gap-2 rounded-2xl p-3 text-xs font-medium"
              >
                <WarningCircle size={17} weight="duotone" />
                <span>{error}</span>
              </div>
            )}

            <QrScanner onScan={(val) => void processPersonalPass(val)} buttonLabel="Open Door Camera Scanner" />

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (passToken.trim()) void processPersonalPass(passToken);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={passToken}
                onChange={(e) => setPassToken(e.target.value)}
                placeholder="Or paste hasp1... pass token"
                style={{
                  backgroundColor: 'var(--hasp-surface-muted)',
                  borderColor: 'var(--hasp-border)',
                }}
                className="flex-1 rounded-2xl border px-3 py-2.5 font-mono text-xs outline-none"
              />
              <button
                type="submit"
                style={{
                  backgroundColor: 'var(--hasp-primary)',
                  color: 'var(--hasp-primary-text)',
                }}
                className="rounded-2xl px-4 py-2.5 text-xs font-semibold"
              >
                Verify
              </button>
            </form>

            {queued.length > 0 && (
              <button
                type="button"
                onClick={syncOfflineQueue}
                style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold"
              >
                <WifiSlash size={15} weight="duotone" />
                Sync {queued.length} Offline Scan(s)
              </button>
            )}
          </MotionSurface>
        )}
      </main>
    </div>
  );
}

export default function DoorStaffScannerPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
          Loading door scanner...
        </div>
      }
    >
      <StaffScannerInner />
    </Suspense>
  );
}
