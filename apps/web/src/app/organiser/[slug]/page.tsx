'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch } from '@/lib/api';

interface AttendeeRow {
  registration_id: string;
  attendee_name: string;
  attendee_email: string | null;
  commitment_id: string;
  commitment_state: string;
  payment_hash: string | null;
  release_latency_ms: number | null;
}

export default function OrganiserConsolePage() {
  const { slug } = useParams<{ slug: string }>();
  const [title, setTitle] = useState('');
  const [attendees, setAttendees] = useState<AttendeeRow[]>([]);
  const [venueQr, setVenueQr] = useState<{ token: string; expiresAtMs: number } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [attRes, qrRes] = await Promise.all([
        apiFetch<{ event: { title: string }; attendees: AttendeeRow[] }>(
          `/api/events/${slug}/attendees`,
        ),
        apiFetch<{ token: string; expiresAtMs: number }>(`/api/events/${slug}/venue-qr`),
      ]);
      setTitle(attRes.event.title);
      setAttendees(attRes.attendees);
      setVenueQr(qrRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [slug]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      void load();
    }, 5000);
    return () => clearInterval(timer);
  }, [load]);

  async function handleManualCheckin(commitmentId: string) {
    setBusyId(commitmentId);
    setError(null);
    try {
      await apiFetch(`/api/commitments/${commitmentId}/checkin`, {
        method: 'POST',
        body: JSON.stringify({
          method: 'manual_override',
          overrideReason: 'Verified at door by staff',
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleForfeit(commitmentId: string) {
    setBusyId(commitmentId);
    setError(null);
    try {
      await apiFetch(`/api/commitments/${commitmentId}/forfeit`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Grace period ended without check-in' }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <div className="mb-6 flex items-center justify-between text-xs text-zinc-500">
        <Link href={`/events/${slug}`} className="hover:text-zinc-900">
          ← Public RSVP page
        </Link>
        <span>Organiser Console</span>
      </div>

      <h1 className="text-2xl font-bold text-zinc-900">{title || 'Loading event...'}</h1>

      {venueQr && (
        <section className="mt-6 flex flex-col items-start gap-6 rounded-2xl border border-zinc-200 bg-white p-6 sm:flex-row sm:items-center">
          <div className="rounded-xl border border-zinc-100 bg-white p-3">
            <QRCodeSVG value={venueQr.token} size={140} />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Rotating Venue Check-In Token (30s window)
            </div>
            <div className="mt-2 select-all rounded-lg bg-zinc-100 px-3 py-2 font-mono text-sm text-zinc-900">
              {venueQr.token}
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              Share or project this code at the door. Attendees scan/enter it to unlock their deposit immediately.
            </p>
          </div>
        </section>
      )}

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <section className="mt-8 rounded-2xl border border-zinc-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-zinc-900">
          Attendees ({attendees.length})
        </h2>
        <div className="mt-4 divide-y divide-zinc-100">
          {attendees.map((a) => (
            <div
              key={a.commitment_id}
              className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
            >
              <div>
                <div className="font-medium text-zinc-900">{a.attendee_name}</div>
                <div className="text-xs text-zinc-500">
                  {a.attendee_email} ·{' '}
                  <a href={`/commitments/${a.commitment_id}`} className="underline">
                    Ticket
                  </a>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-800">
                  {a.commitment_state}
                </span>
                {a.release_latency_ms && (
                  <span className="text-xs text-emerald-700">{a.release_latency_ms} ms</span>
                )}
                {a.commitment_state === 'LOCKED' && (
                  <button
                    onClick={() => handleManualCheckin(a.commitment_id)}
                    disabled={busyId === a.commitment_id}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                  >
                    Manual Check-in
                  </button>
                )}
                {(a.commitment_state === 'LOCKED' || a.commitment_state === 'NO_SHOW') && (
                  <button
                    onClick={() => handleForfeit(a.commitment_id)}
                    disabled={busyId === a.commitment_id}
                    className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 disabled:opacity-50"
                  >
                    Settle Forfeit
                  </button>
                )}
              </div>
            </div>
          ))}
          {attendees.length === 0 && (
            <div className="py-6 text-center text-xs text-zinc-500">No RSVPs yet.</div>
          )}
        </div>
      </section>
    </main>
  );
}
