'use client';

import {ArrowRight} from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { HaspWordmark } from '@/components/HaspWordmark';
import {GoogleButton,WalletButton} from '@/components/Identity';
import { HostArt } from '@/components/HostArt';
import { apiFetch, clearSessionToken } from '@/lib/api';

export default function SignIn(){
  const [email,setEmail]=useState('');
  const [guest,setGuest]=useState(false);

  const [code,setCode]=useState('');

  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [config,setConfig]=useState<{emailConfigured:boolean;emailTestOnly?:boolean;googleClientId?:string}>();
  useEffect(()=>{
    const params=new URLSearchParams(location.search);
    setGuest(params.get('returnTo')==='me'||params.has('ticket'));
    apiFetch<{emailConfigured:boolean;emailTestOnly?:boolean;googleClientId?:string}>('/api/auth/session')
      .then(setConfig)
      .catch(()=>setError('Couldn’t reach Hasp. Refresh to try again.'));
  },[]);
  function done(){
      clearSessionToken();
      const to=new URLSearchParams(location.search).get('returnTo');
      const room=new URLSearchParams(location.search).get('room');
      const ticket=new URLSearchParams(location.search).get('ticket');
      if(ticket&&/^[0-9a-f-]{36}$/.test(ticket)){location.replace('/commitments/'+ticket);return}
      location.replace(room&&/^[a-z0-9-]+$/.test(room)?'/organiser/'+room:to==='me'?'/me':to==='new'?'/organiser/new':'/organiser');
  }
  async function enter(){
    if(busy||!config)return;
    if(!config.emailConfigured)return;
    setBusy(true);setError('');
    try {
      await apiFetch(sent?'/api/auth/code/verify':'/api/auth/code',{
        method:'POST',body:JSON.stringify({email:email.trim(),code}),
      });
      if(!sent){setSent(true);return}
      done();
    } catch(err){setError(err instanceof Error?err.message:'Try again.');setBusy(false)}
    finally{setBusy(false)}
  }
  return <main className="host host-login">
    <HaspWordmark/>
    <div className="host-split">
      <aside className="host-cover"><HostArt/><h2>Bring people<br/>together.</h2></aside>
      <form className="host-stack" onSubmit={e=>{e.preventDefault();void enter()}}>
        <p className="serial">{guest?'My tickets':'Organiser account'}</p>
        <h1>{sent?'Check your inbox':guest?'Find your tickets':'Sign in or join'}</h1>
          {!sent&&<>
            <p className="hint">{guest?'Use the same email you used to reserve your seat.':'Use one account to create events, manage guests and run check-in.'}</p>
            <div className="auth-options">
              <GoogleButton clientId={config?.googleClientId} onDone={done}/>
              {!guest&&<WalletButton onDone={done}/>}
            </div>
            {!guest&&<p className="hint">JoyID signs a message. No transaction or fees. Already use email? Sign in first and link your wallet in your profile.</p>}
            {config?.emailConfigured&&<div className="auth-rule">{config.emailTestOnly?'Test inbox only':'or use email'}</div>}
          </>}
          {(sent||config?.emailConfigured)&&<>
          {sent?<label>Enter the six digits sent to {email}. Your code lasts ten minutes.
            <input autoFocus required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value)}/>
          </label>:<label>Email address<input disabled={!config?.emailConfigured} required type="email" placeholder="you@example.com" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>}

          <button className="ink" disabled={busy||!config?.emailConfigured}>{busy?'One moment…':sent?'Verify and continue':'Continue with email'}<ArrowRight weight="duotone"/></button>
          {sent?<button type="button" className="pass-link" disabled={busy} onClick={()=>{setSent(false);setCode('');setError('')}}>Change email or resend</button>:
            <p className="hint">{config?.emailTestOnly?'Use Google for other email addresses.':'No password needed. We’ll send a six-digit code.'}</p>}
          </>}
          {error&&<p className="pass-error" role="alert">{error}</p>}
      </form>
    </div>
  </main>
}
