'use client';

import {GoogleLogo,Wallet,ArrowRight} from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { HaspWordmark } from '@/components/HaspWordmark';
import { HostArt } from '@/components/HostArt';
import { apiFetch, clearSessionToken } from '@/lib/api';

export default function SignIn(){
  const [email,setEmail]=useState('');
  const [guest,setGuest]=useState(false);
  const [preview,setPreview]=useState(false);
  const [code,setCode]=useState('');

  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [config,setConfig]=useState<{emailConfigured:boolean;phoneTest?:boolean}>();
  useEffect(()=>{
    const params=new URLSearchParams(location.search);
    setGuest(params.get('returnTo')==='me'||params.has('ticket'));
    apiFetch<{emailConfigured:boolean;phoneTest?:boolean}>('/api/auth/session')
      .then(setConfig)
      .catch(()=>setError('Couldn’t reach Hasp. Refresh to try again.'));
  },[]);
  async function enter(){
    if(busy||!config)return;
    if(!config.emailConfigured||config.phoneTest){setPreview(true);return}
    setBusy(true);setError('');
    try {
      await apiFetch(sent?'/api/auth/code/verify':'/api/auth/code',{
        method:'POST',body:JSON.stringify({email:email.trim(),code}),
      });
      if(!sent){setSent(true);return}
      clearSessionToken();
      const to=new URLSearchParams(location.search).get('returnTo');
      const room=new URLSearchParams(location.search).get('room');
      const ticket=new URLSearchParams(location.search).get('ticket');
      if(ticket&&/^[0-9a-f-]{36}$/.test(ticket)){location.replace('/commitments/'+ticket);return}
      location.replace(room&&/^[a-z0-9-]+$/.test(room)?'/organiser/'+room:to==='me'?'/me':to==='new'?'/organiser/new':'/organiser');
    } catch(err){setError(err instanceof Error?err.message:'Try again.');setBusy(false)}
    finally{setBusy(false)}
  }
  return <main className="host host-login">
    <HaspWordmark/>
    <div className="host-split">
      <aside className="host-cover"><HostArt/><h2>Bring people<br/>together.</h2></aside>
      <form className="host-stack" onSubmit={e=>{e.preventDefault();if(!preview)void enter()}}>
        <p className="serial">{guest?'My tickets':'Organiser account'}</p>
        <h1>{sent?'Check your inbox':preview?'Email sign-in':guest?'Find your tickets':'Sign in or join'}</h1>
        {preview?<div className="host-stack" role="status">
          <p>Email delivery isn’t available yet. No code was sent to <strong>{email}</strong>.</p>
          <p className="hint">Once delivery is connected, a six-digit code will verify your email and open your {guest?'tickets':'workspace'}.</p>
          <button className="line" type="button" onClick={()=>setPreview(false)}>Back to sign-in</button>
          <a href="/#events" className="bare">Explore events <ArrowRight weight="duotone"/></a>
        </div>:<>
          {!sent&&!guest&&<>
            <p className="hint">Use one account to create events, manage guests and run check-in.</p>
            <div className="auth-options">
              <button type="button" disabled><GoogleLogo weight="duotone"/>Continue with Google <small>Coming soon</small></button>
              <button type="button" disabled><Wallet weight="duotone"/>Connect CKB wallet <small>Coming soon</small></button>
            </div>
            <div className="auth-rule">or use email</div>
          </>}
          {sent?<label>Enter the six digits sent to {email}. Your code lasts ten minutes.
            <input autoFocus required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value)}/>
          </label>:<label>Email address<input required type="email" placeholder="you@example.com" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>}
          {error&&<p className="pass-error" role="alert">{error}</p>}
          <button className="ink" disabled={busy||!config}>{busy?'One moment…':sent?'Verify and continue':'Continue with email'}<ArrowRight weight="duotone"/></button>
          {sent?<button type="button" className="pass-link" disabled={busy} onClick={()=>{setSent(false);setCode('');setError('')}}>Change email or resend</button>:
            <p className="hint">{config&&(!config.emailConfigured||config.phoneTest)?'Preview only. Email verification isn’t connected yet.':'No password needed. Verifying a new email creates your account.'}</p>}
        </>}
      </form>
    </div>
  </main>
}
