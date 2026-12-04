'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { apiFetch, formatShannonsAsCkb } from '@/lib/api';

interface EventDetail {
  event: {
    id: string;
    slug: string;
    title: string;
    description: string;
    organisation_name: string;
    location_or_url: string;
    starts_at: string;
    ends_at: string;
    capacity: number;
    deposit_amount_shannons: string;
    mode: string;
  };
  counts: {
    registered_count: number;
    waitlisted_count: number;
  };
}

export default function EventRsvpPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<EventDetail>(`/api/events/${slug}`)
      .then(setDetail)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [slug]);

  async function handleRsvp(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ commitment: { id: string } }>(`/api/events/${slug}/rsvp`, {
        method: 'POST',
        body: JSON.stringify({ name, email }),
      });
      router.push(`/commitments/${res.commitment.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (!detail) {
    return (
      <main className="mx-auto max-w-lg px-6 py-12 text-sm text-zinc-500">
        {error ? `Error: ${error}` : 'Loading event...'}
      </main>
    );
  }

  const { event, counts } = detail;
  const spotsLeft = Math.max(0, event.capacity - counts.registered_count);

  return (
    <main className="mx-auto max-w-lg px-6 py-10">
      <div className="mb-6 flex items-center justify-between text-xs text-zinc-500">
        <Link href="/" className="hover:text-zinc-900">
          ← All events
        </Link>
        <Link href={`/organiser/${slug}`} className="underline hover:text-zinc-900">
          Organiser console
        </Link>
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <div className="text-xs font-medium uppercase tracking-wide text-amber-700">
          {event.organisation_name}
        </div>
        <h1 className="mt-1 text-2xl font-bold text-zinc-900">{event.title}</h1>
        <p className="mt-2 text-sm text-zinc-600">{event.description}</p>

        <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-zinc-50 p-4 text-xs">
          <div>
            <div className="text-zinc-500">Refundable deposit</div>
            <div className="mt-0.5 text-sm font-semibold text-zinc-900">
              {formatShannonsAsCkb(event.deposit_amount_shannons)}
            </div>
          </div>
          <div>
            <div className="text-zinc-500">Availability</div>
            <div className="mt-0.5 text-sm font-semibold text-zinc-900">
              {spotsLeft > 0 ? `${spotsLeft} of ${event.capacity} left` : 'Waitlist open'}
            </div>
          </div>
          <div className="col-span-2">
            <div className="text-zinc-500">Location</div>
            <div className="mt-0.5 font-medium text-zinc-900">{event.location_or_url}</div>
          </div>
        </div>

        <form onSubmit={handleRsvp} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700">Your name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Amara"
              className="mt-1 w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700">Email</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="amara@example.com"
              className="mt-1 w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-zinc-900 py-3 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {submitting
              ? 'Reserving...'
              : spotsLeft > 0
                ? 'RSVP free (no wallet needed yet)'
                : 'Join waitlist'}
          </button>
          <p className="text-center text-xs text-zinc-500">
            Deposit returns instantly with zero fee when you check in.
          </p>
        </form>
      </div>
    </main>
  );
}
