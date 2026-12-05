'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle, ShieldCheck } from '@phosphor-icons/react';
import { apiFetch, saveStaffToken } from '@/lib/api';
import { QrScanner } from '@/components/QrScanner';

function StaffCheckinInner() {
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [info, setInfo] = useState<{ eventSlug: string; eventTitle: string; label: string } | null>(null);
  const [ticketToken, setTicketToken] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    saveStaffToken(token);
    apiFetch<{ eventSlug: string; eventTitle: string; label: string }>(
      `/api/staff/resolve?token=${encodeURIComponent(token)}`,
    )
      .then(setInfo)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [token]);

  async function scanTicket(raw: string) {
    const clean = raw.trim();
    const cmtId = clean.split('.')[1];
    if (!cmtId) {
      setError('Invalid ticket QR');
      return;
    }
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ releaseLatencyMs: number }>(`/api/commitments/${cmtId}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ method: 'staff_scan', personalToken: clean, staffId: info?.label ?? 'staff' }),
      });
      setStatusMsg(`Checked in & deposit released in ${res.releaseLatencyMs} ms.`);
      setTicketToken('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-10 sm:px-6">
      <div
        style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
        className="rounded-3xl border p-6 shadow-sm"
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase" style={{ color: 'var(--hasp-released)' }}>
          <ShieldCheck size={16} weight="duotone" /> Scoped Door Staff Mode
        </div>
        <h1 className="font-display mt-2 text-2xl font-bold">{info?.eventTitle ?? 'Staff Check-In'}</h1>
        <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1 text-xs">
          Check-in only ({info?.label ?? 'Door Volunteer'}). No forfeit, payout, or event cancellation access.
        </p>

        <div className="mt-5 space-y-4">
          <QrScanner buttonLabel="Scan Attendee QR" onScan={(val) => void scanTicket(val)} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void scanTicket(ticketToken);
            }}
            className="flex gap-2"
          >
            <input
              value={ticketToken}
              onChange={(e) => setTicketToken(e.target.value)}
              placeholder="Paste hasp1.<id>.<sig>"
              style={{ backgroundColor: 'var(--hasp-bg)', borderColor: 'var(--hasp-border)' }}
              className="flex-1 rounded-xl border px-3 py-2 font-mono text-xs"
            />
            <button
              type="submit"
              disabled={!ticketToken.trim()}
              style={{ backgroundColor: 'var(--hasp-primary)', color: 'var(--hasp-primary-text)' }}
              className="inline-flex items-center gap-1 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <CheckCircle size={15} weight="duotone" /> Verify
            </button>
          </form>
        </div>

        {statusMsg && (
          <div style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }} className="mt-4 rounded-xl p-3 text-xs font-medium">
            {statusMsg}
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}
      </div>
    </main>
  );
}

export default function StaffCheckinPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm">Loading staff check-in...</div>}>
      <StaffCheckinInner />
    </Suspense>
  );
}
