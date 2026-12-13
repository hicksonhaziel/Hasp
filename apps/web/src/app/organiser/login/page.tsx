'use client';

import { useState } from 'react';
import { HaspMarkA } from '@/components/HaspMarkA';
import { apiFetch, clearSessionToken } from '@/lib/api';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await apiFetch(sent ? '/api/auth/code/verify' : '/api/auth/code', {
        method: 'POST', body: JSON.stringify({ email: email.trim(), code }),
      });
      if (!sent) return setSent(true);
      clearSessionToken();
      const destination = new URLSearchParams(location.search).get('returnTo');
      window.location.assign(destination === 'me' ? '/me' : '/organiser');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-md px-5 py-16">
      <form className="room-board space-y-5" onSubmit={submit}>
        <HaspMarkA state={sent ? 'released' : 'locked'} size={54} />
        <h1 className="font-display text-3xl">{sent ? 'Check your inbox' : 'Sign in to Hasp'}</h1>
        {sent ? <label className="block">Enter the six digits sent to {email}. The code lasts ten minutes.
          <input required autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
            className="mt-3 w-full rounded-xl border p-3 text-center font-mono text-xl tracking-widest"
            value={code} onChange={event => setCode(event.target.value)} />
        </label> : <label className="block">Email address
          <input required type="email" autoComplete="email" className="mt-2 w-full rounded-xl border p-3"
            value={email} onChange={event => setEmail(event.target.value)} />
        </label>}
        {error && <p role="alert">{error}</p>}
        <button className="w-full rounded-2xl bg-[var(--hasp-primary)] p-3 font-semibold text-white" disabled={busy}>
          {busy ? 'Please wait…' : sent ? 'Sign in' : 'Email me a code'}
        </button>
        {sent && <button type="button" className="p-3 underline" onClick={() => { setSent(false); setCode(''); setError(''); }}>
          Change email or request another code
        </button>}
      </form>
    </main>
  );
}
