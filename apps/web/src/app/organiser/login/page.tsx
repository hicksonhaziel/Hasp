'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { EnvelopeSimple, Key, SignIn, Sparkle } from '@phosphor-icons/react';
import { apiFetch, saveSessionToken } from '@/lib/api';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const urlToken = params.get('token');

  const [email, setEmail] = useState('organiser@hasp.local');
  const [tokenInput, setTokenInput] = useState(urlToken ?? '');
  const [previewInfo, setPreviewInfo] = useState<{ token: string; loginUrl: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!urlToken) return;
    setBusy('verify');
    apiFetch<{ sessionToken: string }>('/api/auth/verify', {
      method: 'POST',
      body: JSON.stringify({ token: urlToken }),
    })
      .then((res) => {
        saveSessionToken(res.sessionToken);
        router.push('/organiser');
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
        setBusy(null);
      });
  }, [router, urlToken]);

  async function handleRequestMagicLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy('request');
    setError(null);
    try {
      const res = await apiFetch<{ previewToken?: string; loginUrl?: string }>(
        '/api/auth/magic-link',
        { method: 'POST', body: JSON.stringify({ email }) },
      );
      if (res.previewToken && res.loginUrl) {
        setPreviewInfo({ token: res.previewToken, loginUrl: res.loginUrl });
        setTokenInput(res.previewToken);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleVerifyToken(e: React.FormEvent) {
    e.preventDefault();
    setBusy('verify');
    setError(null);
    try {
      const res = await apiFetch<{ sessionToken: string }>('/api/auth/verify', {
        method: 'POST',
        body: JSON.stringify({ token: tokenInput }),
      });
      saveSessionToken(res.sessionToken);
      router.push('/organiser');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleSandboxLogin() {
    setBusy('sandbox');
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
      setBusy(null);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-10 sm:px-6">
      <div
        style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
        className="rounded-3xl border p-6 shadow-sm sm:p-8"
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--hasp-locked)' }}>
          <Key size={16} weight="duotone" /> Organiser Access
        </div>
        <h1 className="font-display mt-2 text-2xl font-bold">Sign in to Hasp</h1>
        <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1 text-xs">
          Passwordless magic link for organisers, or instant sign-in for hackathon judges.
        </p>

        <button
          type="button"
          onClick={handleSandboxLogin}
          disabled={busy !== null}
          style={{
            backgroundColor: 'var(--hasp-primary)',
            color: 'var(--hasp-primary-text)',
          }}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold disabled:opacity-50"
        >
          <Sparkle size={18} weight="duotone" />
          {busy === 'sandbox' ? 'Signing in...' : 'One-Click Demo Organiser Login'}
        </button>

        <div className="my-6 flex items-center gap-3 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
          <div style={{ backgroundColor: 'var(--hasp-border)' }} className="h-px flex-1" />
          OR EMAIL MAGIC LINK
          <div style={{ backgroundColor: 'var(--hasp-border)' }} className="h-px flex-1" />
        </div>

        <form onSubmit={handleRequestMagicLink} className="space-y-3">
          <label className="block text-xs font-semibold">Organiser email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{
              backgroundColor: 'var(--hasp-bg)',
              borderColor: 'var(--hasp-border)',
              color: 'var(--hasp-text)',
            }}
            className="w-full rounded-xl border px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={busy !== null}
            style={{ borderColor: 'var(--hasp-border)' }}
            className="flex w-full items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold disabled:opacity-50"
          >
            <EnvelopeSimple size={16} weight="duotone" />
            {busy === 'request' ? 'Sending...' : 'Send Magic Link'}
          </button>
        </form>

        {previewInfo && (
          <div
            style={{
              backgroundColor: 'var(--hasp-surface-muted)',
              borderColor: 'var(--hasp-border)',
            }}
            className="mt-4 space-y-2 rounded-xl border p-3 text-xs"
          >
            <div className="font-semibold">Dev / Sandbox Magic Link Preview:</div>
            <div className="break-all font-mono text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
              {previewInfo.loginUrl}
            </div>
          </div>
        )}

        <form onSubmit={handleVerifyToken} className="mt-4 flex gap-2">
          <input
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Paste verification token"
            style={{
              backgroundColor: 'var(--hasp-bg)',
              borderColor: 'var(--hasp-border)',
              color: 'var(--hasp-text)',
            }}
            className="flex-1 rounded-xl border px-3 py-2 font-mono text-xs"
          />
          <button
            type="submit"
            disabled={busy !== null || !tokenInput.trim()}
            style={{
              backgroundColor: 'var(--hasp-surface-muted)',
              borderColor: 'var(--hasp-border)',
            }}
            className="inline-flex items-center gap-1 rounded-xl border px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
          >
            <SignIn size={14} weight="duotone" /> Verify
          </button>
        </form>

        {error && (
          <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}
      </div>
    </main>
  );
}

export default function OrganiserLoginPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm">Loading sign-in...</div>}>
      <LoginForm />
    </Suspense>
  );
}
