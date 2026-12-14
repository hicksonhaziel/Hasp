'use client';

import { useEffect, useState } from 'react';
import { HaspWordmark } from '@/components/HaspWordmark';
import { HostArt } from '@/components/HostArt';
import { apiFetch, clearSessionToken } from '@/lib/api';

export default function SignIn(){
  const [email,setEmail]=useState('');
  const [name,setName]=useState('');
  const [code,setCode]=useState('');
  const [create,setCreate]=useState(false);
  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [config,setConfig]=useState<{localDemo:boolean;emailConfigured:boolean;phoneTest?:boolean}>();
  useEffect(()=>{
    const params=new URLSearchParams(location.search);
    setCreate(params.get('create')==='1');
    apiFetch<{localDemo:boolean;emailConfigured:boolean;phoneTest?:boolean}>('/api/auth/session')
      .then(data=>setConfig({...data,localDemo:data.localDemo && params.get('returnTo')!=='me' && !params.has('ticket')}))
      .catch(()=>setError('Couldn’t reach Hasp. Refresh to try again.'));
  },[]);
  async function enter(demo=false){
    setBusy(true);setError('');
    try {
      if(demo) await apiFetch('/api/auth/sandbox-login',{method:'POST',body:'{}'});
      else {
        await apiFetch(sent?'/api/auth/code/verify':'/api/auth/code',{
          method:'POST',body:JSON.stringify({email:email.trim(),code,...(create && {displayName:name.trim()})}),
        });
        if(!sent){setSent(true);return}
      }
      clearSessionToken();
      const to=new URLSearchParams(location.search).get('returnTo');
      const room=new URLSearchParams(location.search).get('room');
      const ticket=new URLSearchParams(location.search).get('ticket');
      if(ticket&&/^[0-9a-f-]{36}$/.test(ticket)){location.replace('/commitments/'+ticket);return}
      location.replace(room&&/^[a-z0-9-]+$/.test(room)?'/organiser/'+room:to==='me'?'/me':to==='new'?'/organiser/new':'/organiser');
    } catch(err){setError(err instanceof Error?err.message:'Try again.');setBusy(false)}
    finally{if(!sent&&!demo)setBusy(false)}
  }
  if(config?.phoneTest)return <main className="host host-login"><HaspWordmark/><section className="pass-notice">
    <h1 className="pass-title">Guest preview</h1><p>Host controls stay on the workshop laptop. Scan the pairing QR there to try a guest ticket.</p>
    <a className="pass-primary" href="/#events">View workshop</a>
  </section></main>;
  const demoOnly=config?.localDemo&&!config.emailConfigured;
  return <main className="host host-login">
    <HaspWordmark/>
    <div className="host-split">
      <aside className="host-cover"><HostArt/><h2>Bring people<br/>together.</h2></aside>
      <form className="host-stack" onSubmit={e=>{e.preventDefault();if(config?.emailConfigured&&!busy)void enter()}}>
        <h1>{demoOnly?'Host a demo workshop':sent?'Check your inbox':create?'Create your account':'Welcome back'}</h1>
        {demoOnly?<p>Try the live room, manage the waitlist and check in guests using test funds.</p>:config?.emailConfigured?<>
        {!sent && <div className="host-tabs">
          {['Sign in','Create account'].map((v,i)=><button key={v} type="button" aria-pressed={create===!!i} disabled={busy} onClick={()=>{setCreate(!!i);setError('')}}>{v}</button>)}
        </div>}
        {sent?<label>Enter the six digits sent to {email}. Your code lasts ten minutes.
          <input autoFocus required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value)}/>
        </label>:<>
          {create&&<label>Your name<input required autoComplete="name" maxLength={80} pattern=".*\S.*" value={name} onChange={e=>setName(e.target.value)}/></label>}
          <label>Email address<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
          <p className="hint">{create?'Verify your email to host events and manage your tickets. Existing accounts keep their details.':'We’ll email a code. Verifying a new address creates an account.'}</p>
        </>}
        </>:null}
        {error&&<p className="pass-error" role="alert">{error}</p>}
        {!config&&!error&&<div role="status" aria-label="Opening sign-in" className="pass-loading"/>}
        {config&&!config.emailConfigured&&!demoOnly&&<p className="host-note">Email sign-in is unavailable. Try again later or <a className="underline" href="/me">view saved tickets</a>.</p>}
        {config?.emailConfigured&&
          <button className="ink" disabled={busy||!config}>{busy?'One moment…':sent?create?'Verify and continue':'Sign in':'Email me a code'}</button>}
        {sent&&<button type="button" className="pass-link" disabled={busy} onClick={()=>{setSent(false);setCode('');setError('')}}>Change email or resend</button>}
        {config?.localDemo&&!sent&&<><button className={config.emailConfigured?'line':'ink'} type="button" disabled={busy} onClick={()=>enter(true)}>{busy?'Opening your workspace…':'Open as demo host'}</button>
          <p className="hint">Shared local workspace · Real Fiber testnet activity. Use sample guest details only.</p></>}
      </form>
    </div>
  </main>
}
