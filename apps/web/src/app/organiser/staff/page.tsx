'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle,
  QrCode,
  ShieldCheck,
  WarningCircle,
  WifiSlash,
} from '@phosphor-icons/react';
import { apiFetch, getSavedStaffToken, saveStaffToken } from '@/lib/api';
import { remainingScans } from '@/lib/door';
import { HaspMarkA } from '@/components/HaspMarkA';
import { MotionSurface } from '@/components/MotionPrimitives';
import { QrScanner } from '@/components/QrScanner';

interface StaffSessionInfo {
  label: string;
  eventId: string;
  eventSlug: string;
  eventTitle: string;
}

function StaffScannerInner() {
  const params = useSearchParams();
  const [tokenInput, setTokenInput] = useState('');
  const [staffInfo, setStaffInfo] = useState<StaffSessionInfo | null>(null);
  const [passToken, setPassToken] = useState('');
  const [syncing,setSyncing] = useState(false);
  const [queued, setQueued] = useState<Array<{ personalToken: string; queuedAt: string }>>([]);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resolveStaffToken = useCallback(async (tok: string) => {
    try {
      const info = await apiFetch<StaffSessionInfo>('/api/staff/resolve',{
        headers:{'x-hasp-staff-token':tok},
      });
      saveStaffToken(tok);
      setTokenInput('');
      setStaffInfo(info);
      if (window.location.search) window.history.replaceState(null,'',window.location.pathname);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    const queryTok = params.get('token') ?? getSavedStaffToken();
    if (queryTok) {

      void resolveStaffToken(queryTok);
    }
  }, [params, resolveStaffToken]);

  async function processPersonalPass(raw: string) {
    const cleaned = raw.trim();
    if (!cleaned.startsWith('hasp1.')) {
      setError('Ask the guest to show their ticket QR code.');
      return;
    }
    const cmtId = cleaned.split('.')[1];
    setError(null);
    setResultMsg(null);
    try {
      await apiFetch(`/api/commitments/${cmtId}/checkin`, {
        method: 'POST', headers:{'x-hasp-staff-token':getSavedStaffToken() ?? ''},
        body: JSON.stringify({
          method: 'staff_scan',
          personalToken: cleaned,
          staffId: staffInfo?.label ?? 'door-staff',
        }),
      });
      setResultMsg('Checked in. Ask the guest to open their ticket for the receipt.');
      setPassToken('');
    } catch (err) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setQueued(q=>q.some(scan=>scan.personalToken===cleaned)?q:[...q,{personalToken:cleaned,queuedAt:new Date().toISOString()}]);
        setResultMsg('Offline. Keep this tab open to send the check-in when you reconnect.');
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
  }

  async function syncOfflineQueue() {
    if (!staffInfo || queued.length === 0 || syncing) return;
    setSyncing(true);
    setError(null);
    setResultMsg(null);
    try {
      const res = await apiFetch<{ results: {ok:boolean}[] }>(
        `/api/events/${staffInfo.eventSlug}/checkin-batch`,
        { method: 'POST', headers:{'x-hasp-staff-token':getSavedStaffToken() ?? ''}, body: JSON.stringify({ items: queued }) },
      );
      setQueued(current=>remainingScans(current,queued,res.results));
      const failed = remainingScans(queued,queued,res.results).length;
      if (failed) setError(failed+' still waiting. Check the tickets and try again.');
      else setResultMsg('All saved check-ins confirmed.');
    } catch {
      setError('Couldn’t send check-ins. Keep this tab open and retry.');
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="min-h-screen">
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
            <HaspMarkA state="released" size={32} />
            <div>
              <div className="font-display text-base leading-none">Hasp Door Staff</div>
              <div className="mt-0.5 text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                {staffInfo ? `${staffInfo.eventTitle} · ${staffInfo.label}` : 'Check-in-only mode'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
            <div className="font-display text-xl">Check in guests</div>
            <p className="mt-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
              Open the link from your host or paste your staff code here.
            </p>
            {!staffInfo && error && <p role="alert" className="pass-error">{error}</p>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void resolveStaffToken(tokenInput.trim());
              }}
              className="mt-4 space-y-3"
            >
              <input
                type="password"
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Staff code"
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
                Start check-in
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
                <ShieldCheck size={13} weight="duotone" /> Door staff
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

            <QrScanner onScan={(val) => void processPersonalPass(val)} buttonLabel="Scan a ticket" />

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
                onClick={syncOfflineQueue} disabled={syncing}
                style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold"
              >
                <WifiSlash size={15} weight="duotone" />
                {syncing?'Sending…':'Send saved check-ins ('+queued.length+')'}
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
