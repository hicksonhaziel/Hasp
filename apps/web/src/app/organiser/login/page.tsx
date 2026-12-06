'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, EnvelopeSimple, Key, MoonStars, Sparkle, SunDim } from '@phosphor-icons/react';
import { apiFetch, saveSessionToken } from '@/lib/api';
import { HaspAvatar } from '@/components/HaspAvatar';
import { HaspMarkA } from '@/components/HaspMarkA';
import { FadeInView, MotionSurface } from '@/components/MotionPrimitives';
import { useTheme } from '@/components/ThemeProvider';

/**
 * Focused Sign-In Studio (`13-login`) — clean centered card with zero marketing navbar or footer.
 */
export default function OrganiserLoginPage() {
  const router = useRouter();
  const { mode, toggle } = useTheme();
  const [email, setEmail] = useState('demo-organiser@hasp.local');
  const [token, setToken] = useState('');
  const [devPreviewUrl, setDevPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRequestLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ devToken?: string; devMagicLinkUrl?: string }>(
        '/api/auth/magic-link',
        { method: 'POST', body: JSON.stringify({ email }) },
      );
      if (res.devToken) setToken(res.devToken);
      if (res.devMagicLinkUrl) setDevPreviewUrl(res.devMagicLinkUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ sessionToken: string }>('/api/auth/verify', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      saveSessionToken(res.sessionToken);
      router.push('/organiser');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSandboxLogin() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ sessionToken: string }>('/api/auth/sandbox-login', {
        method: 'POST',
        body: '{}',
      });
      saveSessionToken(res.sessionToken);
      router.push('/organiser');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center hasp-gradient-mesh px-4 py-10">
      <div className="mb-6 flex w-full max-w-md items-center justify-between text-xs">
        <Link href="/" style={{ color: 'var(--hasp-text-muted)' }} className="inline-flex items-center gap-1.5 hover:underline">
          <ArrowLeft size={14} weight="duotone" /> Back to Hasp
        </Link>
        <button
          type="button"
          onClick={toggle}
          aria-label="Toggle theme"
          style={{
            borderColor: 'var(--hasp-border)',
            backgroundColor: 'var(--hasp-surface)',
          }}
          className="flex h-9 w-9 items-center justify-center rounded-xl border"
        >
          {mode === 'light' ? <MoonStars size={16} weight="duotone" /> : <SunDim size={16} weight="duotone" />}
        </button>
      </div>

      <FadeInView className="w-full max-w-md">
        <MotionSurface className="overflow-hidden">
          <div className="h-1.5 w-full hasp-spectrum-bar" />
          <div className="p-7 sm:p-8">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <HaspMarkA framed state="locked" size={36} />
                <span className="font-display text-2xl tracking-tight">hasp</span>
              </div>
              <HaspAvatar role="organiser" size={38} alt="Organiser sign in" />
            </div>

            <h1 className="mt-5 font-display text-2xl">Organiser Sign In</h1>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--hasp-text-muted)' }}>
              Authenticated hosts manage event payouts, policy distributions, no-show settlement, and door staff roles.
            </p>

            {error && (
              <div
                style={{ backgroundColor: 'var(--hasp-danger-soft)', color: 'var(--hasp-danger)' }}
                className="mt-4 rounded-2xl p-3 text-xs font-medium"
              >
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleSandboxLogin}
              style={{
                backgroundColor: 'var(--hasp-primary)',
                color: 'var(--hasp-primary-text)',
              }}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold shadow-sm"
            >
              <Sparkle size={16} weight="duotone" />
              1-Click Sandbox Demo Host Login
            </button>

            <div className="my-5 flex items-center gap-3 text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
              <div className="h-px flex-1" style={{ backgroundColor: 'var(--hasp-border)' }} />
              <span>OR EMAIL MAGIC LINK</span>
              <div className="h-px flex-1" style={{ backgroundColor: 'var(--hasp-border)' }} />
            </div>

            <form onSubmit={handleRequestLink} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold">Work Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1 w-full rounded-2xl border px-3.5 py-2.5 text-sm outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                style={{
                  backgroundColor: 'var(--hasp-locked-soft)',
                  color: 'var(--hasp-locked)',
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 font-semibold"
              >
                <EnvelopeSimple size={15} weight="duotone" />
                Send Magic Link Token
              </button>
            </form>

            {(token || devPreviewUrl) && (
              <form onSubmit={handleVerify} className="mt-5 space-y-3 border-t pt-5 text-xs" style={{ borderColor: 'var(--hasp-border)' }}>
                <div>
                  <label className="font-semibold">Paste Magic Token</label>
                  <input
                    type="text"
                    required
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-1 w-full rounded-2xl border px-3.5 py-2.5 font-mono text-xs outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  style={{
                    backgroundColor: 'var(--hasp-primary)',
                    color: 'var(--hasp-primary-text)',
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 font-semibold"
                >
                  <Key size={15} weight="duotone" />
                  Verify & Enter Studio
                </button>
              </form>
            )}
          </div>
        </MotionSurface>
      </FadeInView>
    </main>
  );
}
