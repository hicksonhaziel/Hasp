'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from '@phosphor-icons/react';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch } from '@/lib/api';
import { HaspMarkA } from '@/components/HaspMarkA';

/**
 * Fullscreen Door Check-In Kiosk (`07-door-qr-kiosk`) — strictly zero website navbar or footer.
 */
export default function DoorQrKioskPage() {
  const { slug } = useParams<{ slug: string }>();
  const [title, setTitle] = useState(slug);
  const [qrData, setQrData] = useState<{ token: string; expiresAtMs: number; ttlSeconds: number } | null>(null);
  const [demo, setDemo] = useState(false);
  const [failed,setFailed] = useState(false);
  const [copied,setCopied] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(60);

  const refreshQr = useCallback(async () => {
    try {
      const [ev, qr] = await Promise.all([
        apiFetch<{ event: { title: string } }>(`/api/events/${slug}`),
        apiFetch<{ token: string; expiresAtMs: number; ttlSeconds: number }>(`/api/events/${slug}/venue-qr`),
      ]);
      setFailed(false);
      setTitle(ev.event.title);
      setQrData(qr);
      setSecondsLeft(Math.max(1, Math.round((qr.expiresAtMs - Date.now()) / 1000)));
    } catch {
      setFailed(true); setQrData(null); setSecondsLeft(0);
    }
  }, [slug]);

  useEffect(() => {
    void apiFetch<{localDemo:boolean}>('/api/events/'+slug).then(event=>setDemo(event.localDemo)).catch(()=>setDemo(false));
    void refreshQr();
    const fetchTimer = setInterval(() => void refreshQr(), 10_000);
    const countdownTimer = setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => {
      clearInterval(fetchTimer);
      clearInterval(countdownTimer);
    };
  }, [refreshQr,slug]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-between px-6 py-8">
      {/* Ultra-minimal unobtrusive kiosk corner bar */}
      <div className="flex w-full max-w-4xl items-center justify-between">
        <Link
          href={`/organiser/${slug}`}
          style={{
            backgroundColor: 'var(--hasp-surface)',
            borderColor: 'var(--hasp-border)',
            color: 'var(--hasp-text-muted)',
          }}
          className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium"
        >
          <ArrowLeft size={14} weight="duotone" /> Exit Kiosk
        </Link>
      </div>

      {/* Central High-Contrast QR Poster */}
      <div className="my-auto flex w-full max-w-lg flex-col items-center text-center">
        <div className="flex items-center gap-2.5">
          <HaspMarkA state="released" size={32} />
          <span className="font-display text-2xl tracking-tight">hasp door check-in</span>
        </div>

        <h1 className="mt-4 font-display text-3xl leading-tight sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm" style={{ color: 'var(--hasp-text-muted)' }}>
          Open your Hasp ticket and scan this code to check in and request release of your deposit.
        </p>

        <div
          style={{
            backgroundColor: '#FFFFFF',
            borderColor: 'var(--hasp-border)',
          }}
          className="mt-7 rounded-[2rem] border-2 p-7 shadow-xl"
        >
          {qrData && secondsLeft > 0 ? (
            <QRCodeSVG value={qrData.token} size={280} className="h-auto w-[min(65vw,280px)]" />
          ) : (
            <div className="flex h-[220px] w-[min(65vw,280px)] items-center justify-center font-mono text-xs text-[#4C5468]">
              {failed && demo ? <button className="pass-primary" onClick={async()=>{
                try { await apiFetch('/api/auth/sandbox-login',{method:'POST',body:'{}'}); await refreshQr(); }
                catch {setFailed(true);}
              }}>Open as demo host</button> : failed ? 'Check your staff access and connection.' : 'Getting the venue code…'}
            </div>
          )}
        </div>

        {demo && qrData && secondsLeft>0 && <button className="pass-link" onClick={async()=>{
          try {await navigator.clipboard.writeText(qrData.token);setCopied(true);setTimeout(()=>setCopied(false),2000);}
          catch {setCopied(false);}
        }}>{copied?'Copied · paste into your ticket':'Copy demo venue code'}</button>}
        <div className="mt-5 flex items-center gap-3">
          <span
            style={{
              backgroundColor: 'var(--hasp-released-soft)',
              color: 'var(--hasp-released)',
            }}
            className="rounded-full px-4 py-1.5 font-mono text-xs font-semibold"
          >
            {qrData ? `Code valid for ${secondsLeft}s` : 'Refreshing…'}
          </span>
        </div>
      </div>

      <div className="h-4" aria-hidden="true" />
    </main>
  );
}
