'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { QrCode } from '@phosphor-icons/react';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch } from '@/lib/api';
import { HaspMarkA } from '@/components/HaspMarkA';

export default function VenueQrProjectorPage() {
  const { slug } = useParams<{ slug: string }>();
  const [title, setTitle] = useState('Hasp Check-in');
  const [qr, setQr] = useState<{ token: string; expiresAtMs: number } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(30);

  const refresh = useCallback(async () => {
    try {
      const [ev, qrData] = await Promise.all([
        apiFetch<{ event: { title: string } }>(`/api/events/${slug}`),
        apiFetch<{ token: string; expiresAtMs: number }>(`/api/events/${slug}/venue-qr`),
      ]);
      setTitle(ev.event.title);
      setQr(qrData);
    } catch {
      // keep polling gracefully
    }
  }, [slug]);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 5000);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    const id = setInterval(() => {
      if (!qr) return;
      const secs = Math.max(0, Math.ceil((qr.expiresAtMs - Date.now()) / 1000));
      setSecondsLeft(secs);
    }, 500);
    return () => clearInterval(id);
  }, [qr]);

  return (
    <main className="flex min-h-[85vh] flex-col items-center justify-center bg-[#11131A] px-6 py-10 text-center text-[#F6F9FF]">
      <div className="mb-4 flex items-center gap-2 text-xs uppercase tracking-widest text-[#9EB3F7]">
        <HaspMarkA state="locked" size={22} />
        <QrCode size={16} weight="duotone" />
        Rotating Door Check-in QR
      </div>
      <h1 className="font-display text-3xl font-bold sm:text-4xl">{title}</h1>
      <p className="mt-2 max-w-md text-sm text-[#A1AAC2]">
        Open your Hasp ticket and scan this code to unlock your deposit immediately.
      </p>

      {qr && (
        <div className="mt-8 rounded-3xl bg-white p-6 shadow-xl">
          <QRCodeSVG value={qr.token} size={280} />
        </div>
      )}

      <div className="mt-6 space-y-2">
        <div className="font-mono text-2xl font-bold text-[#D4EAFF]">{qr?.token ?? '...'}</div>
        <div className="font-mono text-xs text-[#A1AAC2]">Rotates in {secondsLeft}s</div>
      </div>

      <Link href={`/organiser/${slug}`} className="mt-8 text-xs text-[#A1AAC2] underline">
        ← Back to Organiser Console
      </Link>
    </main>
  );
}
