'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch, formatShannonsAsCkb } from '@/lib/api';

interface EventItem {
  id: string;
  slug: string;
  title: string;
  organisation_name: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  deposit_amount_shannons: string;
  registered_count: string;
  waitlisted_count: string;
  mode: string;
}

export default function HomePage() {
  const router = useRouter();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadEvents() {
    try {
      const res = await apiFetch<{ events: EventItem[] }>('/api/events');
      setEvents(res.events);
    } catch {
      // API may not be started yet during static render
    }
  }

  useEffect(() => {
    void loadEvents();
  }, []);

  async function handleCreateSandboxEvent() {
    setCreating(true);
    setError(null);
    try {
      const now = Date.now();
      const startsAtIso = new Date(now + 2 * 3600_000).toISOString();
      const endsAtIso = new Date(now + 4 * 3600_000).toISOString();
      const res = await apiFetch<{ event: { slug: string } }>('/api/events', {
        method: 'POST',
        body: JSON.stringify({
          organisationName: 'CKB Community Meetup',
          title: 'Fiber Builders Meetup (Testnet)',
          description:
            'Free community meetup with a 2 CKB refundable attendance deposit on Fiber testnet.',
          eventType: 'in_person',
          locationOrUrl: 'Main Hall + Livestream',
          startsAtIso,
          endsAtIso,
          capacity: 30,
          mode: 'confirm_to_lock',
          depositCkb: '2',
          lockWindowHours: 36,
          graceMinutes: 30,
          cancelCutoffHours: 1,
        }),
      });
      router.push(`/events/${res.event.slug}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-12">
      <div className="mb-4 inline-flex w-fit items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
        Testnet Prototype · Fiber v0.11.0-rc2
      </div>
      <h1 className="text-4xl font-bold tracking-tight text-zinc-900 sm:text-5xl">
        Lock your spot. Get it back when you show up.
      </h1>
      <p className="mt-4 text-lg text-zinc-600">
        Hasp turns a free RSVP into a real commitment. Deposits stay in your own Fiber channel as a hold invoice and return instantly at check-in with zero fee.
      </p>

      <div className="mt-8 flex flex-wrap gap-3">
        <button
          onClick={handleCreateSandboxEvent}
          disabled={creating}
          className="rounded-xl bg-zinc-900 px-5 py-3 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
        >
          {creating ? 'Creating Event...' : 'Launch Demo Event (Judge Sandbox)'}
        </button>
        <Link
          href="/s4-spike"
          className="rounded-xl border border-zinc-300 bg-white px-5 py-3 text-sm font-medium text-zinc-900 hover:bg-zinc-50"
        >
          Browser WASM Node (S4)
        </Link>
        <Link
          href="/ui"
          className="rounded-xl border border-zinc-300 bg-white px-5 py-3 text-sm font-medium text-zinc-900 hover:bg-zinc-50"
        >
          Design System
        </Link>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {events.length > 0 && (
        <section className="mt-10">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
            Live Events
          </h2>
          <div className="mt-3 space-y-3">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="text-xs font-medium text-zinc-500">{ev.organisation_name}</div>
                  <div className="text-base font-semibold text-zinc-900">{ev.title}</div>
                  <div className="mt-1 text-xs text-zinc-600">
                    Deposit: {formatShannonsAsCkb(ev.deposit_amount_shannons)} ·{' '}
                    {ev.registered_count}/{ev.capacity} spots
                  </div>
                </div>
                <div className="flex gap-2">
                  <Link
                    href={`/events/${ev.slug}`}
                    className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white"
                  >
                    Attendee RSVP
                  </Link>
                  <Link
                    href={`/organiser/${ev.slug}`}
                    className="rounded-xl border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-800"
                  >
                    Organiser
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
