'use client';

import { useEffect, useState } from 'react';
import { HaspWordmark } from '@/components/HaspWordmark';
import { TicketArt } from '@/components/TicketArt';
import { apiFetch, clearSessionToken } from '@/lib/api';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [demo,setDemo] = useState(false);
  useEffect(()=>{
    if(new URLSearchParams(location.search).get('returnTo')!=='me'){
      apiFetch<{localDemo:boolean}>('/api/auth/session').then(res=>setDemo(res.localDemo)).catch(()=>{});
    }
  },[]);
  async function openDemo(){
    setBusy(true);
    try {
      await apiFetch('/api/auth/sandbox-login',{method:'POST',body:'{}'});
      window.location.assign('/organiser');
    } catch { setError('Couldn’t open the demo. Try again.');setBusy(false); }
  }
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
    <main className="pass-page max-w-lg">
      <HaspWordmark/>
      <form className="pass-action space-y-5" onSubmit={submit}>
        <div className="rounded-3xl bg-[#D4EAFF] py-4"><div className="max-w-52 mx-auto"><TicketArt mood={sent?'waiting':'invite'}/></div></div>
        <h1 className="pass-title">{sent ? 'Check your inbox' : 'Sign in to Hasp'}</h1>
        {demo && !sent && <>
          <button type="button" className="pass-primary" disabled={busy} onClick={openDemo}>Open as demo host</button>
          <p className="pass-muted text-center">Or use your email</p>
        </>}
        {sent ? <label className="block">Enter the six digits sent to {email}. The code lasts ten minutes.
          <input required autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
            className="mt-3 w-full rounded-xl border p-3 text-center font-mono text-xl tracking-widest"
            value={code} onChange={event => setCode(event.target.value)} />
        </label> : <label className="block">Email address
          <input required type="email" autoComplete="email" className="mt-2 w-full rounded-xl border p-3"
            value={email} onChange={event => setEmail(event.target.value)} />
        </label>}
        {error && <p role="alert">{error}</p>}
        <button className={demo&&!sent?"pass-secondary":"pass-primary"} disabled={busy}>
          {busy ? 'Please wait…' : sent ? 'Sign in' : 'Email me a code'}
        </button>
        {sent && <button type="button" className="p-3 underline" onClick={() => { setSent(false); setCode(''); setError(''); }}>
          Change email or request another code
        </button>}
      </form>
    </main>
  );
}
