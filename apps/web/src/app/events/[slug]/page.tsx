'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowRight, Check, Copy, LockSimple } from '@phosphor-icons/react';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch, formatAssetAmount } from '@/lib/api';
import {supportsHaspWallet} from '@/lib/ticket';
import {GoogleButton} from '@/components/Identity';
import {deviceProfile} from '@/components/ProfileEditor';
import { PassLayout, dateLabel } from '@/components/PassLayout';

interface EventDetail {
  phonePairRequired?:boolean;
  localDemo: boolean;
  event: {
    is_demo: boolean;
    id: string;
    slug: string;
    title: string;
    description: string;
    organisation_name: string;
    cover_image_url:string|null;organisation_logo:string|null;organisation_description:string|null;
    location_or_url: string;
    event_type: string;
    starts_at: string;
    ends_at: string;
    capacity: number|null;
    deposit_amount_shannons: string;
    asset: string;
    mode: string;
    status: string;
    lock_window_hours: number;
    grace_minutes: number;
    cancel_cutoff_hours: number;
    forfeit_policy: string;
    forfeit_split_json?: { organiserPct?: number; kickbackPct?: number; donationPct?: number };
    donation_destination?: string;
    waiver_min_shows?: number | null;
    experiment_enabled?: boolean;
    credit_toward_bill?: boolean;
  };
  counts: {
    registered_count: number;
    waitlisted_count: number;
  };
}

export default function EventRsvpPage() {
  const {slug} = useParams<{slug:string}>();
  return <Invitation key={slug} slug={slug}/>;
}

function Invitation({slug}:{slug:string}){
  const [detail, setDetail] = useState<EventDetail>();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [auth,setAuth]=useState<{googleClientId?:string;emailConfigured:boolean}>();
  const [scenario,setScenario]=useState(0);
  const [identify,setIdentify]=useState(false);
  const [verified, setVerified] = useState('');
  const [telegram, setTelegram] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [share, setShare] = useState('');
  const requestId = useRef('');
  useEffect(() => {
    setShare(window.location.origin+'/events/'+slug);
    let live=true;
    const update=()=>{if(!document.hidden)void apiFetch<EventDetail>('/api/events/'+slug)
      .then(result=>{if(live)setDetail(result)})
      .catch(()=>{if(live)setError('We couldn’t open this event. Check the link or try again.')})};
    update();
    document.addEventListener('visibilitychange',update);
    apiFetch<{user?: {email:string;displayName:string};localDemo:boolean;googleClientId?:string;emailConfigured:boolean}>('/api/auth/session').then(session => {
      if(!live)return;
      setAuth(session);
      const {user,localDemo}=session;
      const suggested=localDemo&&(!user||user.email==='organiser@hasp.local')?deviceProfile('attendee')?.displayName:user?.displayName;
      if(suggested)setName(old=>old||suggested);
      if (user&&!user.email.endsWith('@wallet.invalid')) { setVerified(user.email); setEmail(user.email); }
    }).catch(() => {if(live)setError("Couldn’t load sign-in. Please refresh.")});
    return ()=>{live=false;document.removeEventListener('visibilitychange',update)};
  },[slug]);

  if (!detail) return error ? <main className="pass-notice"><p>{error}</p><Link href="/" className="pass-link">Find another event</Link></main>
    : <div className="pass-loading" role="status" aria-label="Opening event"/>;
  const {event:e, counts, localDemo} = detail;
  const left = e.capacity===null?Infinity:Math.max(0,e.capacity-counts.registered_count);
  const amount = formatAssetAmount(e.deposit_amount_shannons,e.asset);
  const free = e.mode==='baseline_off' || e.deposit_amount_shannons==='0';
  const deadline = new Date(Date.parse(e.starts_at)-e.cancel_cutoff_hours*3600000);
  const lockOpens = new Date(Date.parse(e.starts_at)-e.lock_window_hours*3600000);
  const later = !free && e.mode!=='lock_at_rsvp' && lockOpens.getTime()>Date.now();
  const closed = e.status!=='published' || Date.parse(e.ends_at)<=Date.now();
  const needsCode = !localDemo && (!verified || verified !== email.trim().toLowerCase());
  const canEmail=auth?.emailConfigured;
  const choosing=needsCode&&identify;
  const policy = e.forfeit_split_json;
  const grace=new Date(Date.parse(e.ends_at)+e.grace_minutes*60000);
  const destination = e.forfeit_policy==='split' && policy ?
    `${policy.organiserPct}% goes to the host, ${policy.kickbackPct}% to attendees and ${policy.donationPct}% to the community fund.`
    : e.forfeit_policy==='kickback' ? 'The deposit is shared with attendees.'
    : e.forfeit_policy==='donation' ? 'The deposit goes to the community fund.' : 'The host can collect the deposit.';
  async function reserve(ev:React.FormEvent) {
    ev.preventDefault();
    if (busy || !name.trim()) return;
    if(needsCode&&!identify){setIdentify(true);setError('');return}
    if(needsCode&&!canEmail)return;
    setBusy(true); setError('');
    try {
      if (needsCode) {
        await apiFetch(sent ? '/api/auth/code/verify':'/api/auth/code',{method:'POST',body:JSON.stringify({email:email.trim(),code})});
        if (!sent) {setSent(true);setBusy(false);return;}
        setVerified(email.trim().toLowerCase()); setSent(false);
      }
      requestId.current ||= crypto.randomUUID();
      const {commitment} = await apiFetch<{commitment:{id:string}}>('/api/events/'+slug+'/rsvp',{
        method:'POST', body:JSON.stringify({name:name.trim(),requestId:requestId.current,
          ...(!localDemo && {email:email.trim()}),...(telegram.trim() && {telegramHandle:telegram.trim()})}),
      });
      if (localDemo) {
        try { localStorage.setItem('hasp-demo:'+commitment.id,slug); } catch { /* Ticket URL still works. */ }
      }
      window.location.replace('/commitments/'+commitment.id);
    } catch(err) {
      setBusy(false);
      setError(err instanceof Error && /code|email|wait before/i.test(err.message) ? err.message : 'We couldn’t confirm your place. Try again with the same details.');
    }
  }

  return <PassLayout slug={slug} start={e.starts_at} end={e.ends_at} title={e.title} host={e.organisation_name} logo={e.organisation_logo} flyer={e.cover_image_url}
    caption={e.event_type.replaceAll('_',' ')} location={e.location_or_url} mood={closed?'closed':'invite'} demo={e.is_demo}>
    <h2>{closed ? e.status==='cancelled'?'Event cancelled':'This event is over' : detail.phonePairRequired?'Inside the workshop':left ? 'Save your seat' : 'Join the waitlist'}</h2>
    {e.description && <p className="mb-4 whitespace-pre-line">{e.description}</p>}
    {detail.phonePairRequired && <div className="workshop-preview">
      {!closed&&<p>This workshop uses a private invitation. Scan the pairing QR on the host’s laptop to join.</p>}
      <div className="pass-line"><span>Test deposit</span><b>{amount}</b></div>
      <p className="pass-muted">Explore the rules for this seat. No funds move here.</p>
      <div role="group" aria-label="What happens if I…" className="seat-scenarios">
        {['Check in','Cancel early','Miss it'].map((label,i)=><button type="button" key={label} aria-pressed={i===scenario} onClick={()=>setScenario(i)}>{label}</button>)}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <div key={scenario} className="scenario-paper rsvp-step">
          <h3>{['The hold is released','The seat opens again','The host reviews it'][scenario]}</h3>
          <p>{scenario===0?'Once the host confirms your arrival, Hasp cancels the Fiber hold. The host collects nothing.':
            scenario===1?'Cancel before '+dateLabel(deadline.toISOString())+' to release the hold and give someone on the waitlist a turn.':
            'After '+dateLabel(grace.toISOString())+', '+destination}</p>
        </div>
      </div>
      <Link className="pass-link" href="/organiser/new">Host your own workshop <ArrowRight weight="duotone"/></Link>
    </div>}
    {!closed && !detail.phonePairRequired && <>
      <p>{!left ? 'We’ll offer you a spot if one opens up. No deposit is needed to join the queue.' :
        free ? 'Free entry. No wallet needed. Bring your ticket to check in.' :
        later ? 'Reserve now without paying. Return to your ticket from '+dateLabel(lockOpens.toISOString())+' to lock your deposit.' :
        'Check in to release your deposit, or cancel early to pass your seat to someone waiting.'}</p>
      <div className="pass-line"><span className="inline-flex items-center gap-2"><LockSimple weight="duotone" size={19}/>{free?'Admission':'Refundable deposit'}</span>
        <b>{free?'Free':amount}</b></div>
      {!free && <p className="pass-muted mt-1">
        {localDemo ? 'Demo funds provided by Hasp. No wallet needed.' : <>
          {supportsHaspWallet(e.asset,e.deposit_amount_shannons)
            ? 'Choose a passkey wallet with limited test funding or use your own funded Fiber wallet.'
            : 'Use a Fiber testnet wallet with a funded '+e.asset+' channel.'}
          {e.asset==='HUSD'&&' HUSD has no cash value.'}
        </>}
      </p>}
      {!free && <details><summary>Cancellation and no-show policy</summary>
        <p>{deadline.getTime()>Date.now() ? 'Cancel by '+dateLabel(deadline.toISOString())+' to release the deposit.' : 'The early cancellation window has closed.'} If you haven’t checked in by {dateLabel(grace.toISOString())}, Hasp applies the no-show policy. {destination}</p>
        {e.experiment_enabled && <p>Some guests receive reminders without a deposit as part of an attendance comparison.</p>}
        {e.waiver_min_shows && <p>Returning guests may qualify for a waiver after {e.waiver_min_shows} check-ins.</p>}
        <Link href="/trust" className="pass-link">How deposits work</Link>
        {e.credit_toward_bill && <p>Ask the host about applying your deposit to your bill.</p>}
      </details>}
      <form onSubmit={reserve}>
        {choosing?<div className="rsvp-step" key="identity">
          <div className="rsvp-name"><span>Ticket for <strong>{name.trim()}</strong></span>
            <button type="button" className="pass-link" onClick={()=>{setIdentify(false);setSent(false);setCode('');setError('')}}>Edit name</button>
          </div>
          {!sent&&<>
            <p>Sign in to keep your ticket in My Tickets.</p>
            {auth?.googleClientId&&<GoogleButton clientId={auth.googleClientId} onDone={user=>{
              setEmail(user.email);setVerified(user.email);setError('');setCode('');setSent(false);
            }}/>}
            {canEmail&&<label>{auth?.googleClientId?'Or use email':'Email for your ticket'}<input type="email" value={email} autoComplete="email" required onChange={ev=>setEmail(ev.target.value)}/></label>}
            {!auth?.googleClientId&&!canEmail&&<><p role="alert">Sign-in is unavailable. Your seat hasn’t been reserved.</p><button type="button" className="pass-secondary" onClick={()=>location.reload()}>Refresh sign-in</button></>}
          </>}
          {sent&&<><label>Enter the six digits sent to {email}<input autoFocus required maxLength={6} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" value={code} onChange={ev=>setCode(ev.target.value)}/></label>
            <button type="button" className="pass-link" onClick={()=>{setSent(false);setCode('');setError('')}}>Change email or resend</button></>}
        </div>:<div className="rsvp-step" key={verified?'review':'name'}>
          <label>{localDemo?'Name on your demo ticket':'Name on your ticket'}<input value={name} autoComplete={localDemo?'off':'name'} required maxLength={120} onChange={ev=>setName(ev.target.value)} pattern={'.*\\S.*'} placeholder={localDemo?'Choose a nickname':'Full name'}/></label>
          {verified&&!localDemo&&<>
            <p className="pass-muted">Signed in as {verified}</p>
            <details><summary>Optional contact details</summary><label>Telegram handle<input value={telegram} onChange={ev=>setTelegram(ev.target.value)} /></label></details>
          </>}
        </div>}
        {error&&<p role="alert" className="pass-error">{error}</p>}
        {(!choosing||canEmail)&&<button className="pass-primary" disabled={busy||(!auth&&!localDemo)}>{busy?'Just a moment…':needsCode&&!identify?'Continue':needsCode&&!sent?'Email me a code':!left?'Join waitlist':free?'Get my ticket':later?'Reserve my seat':'Continue to deposit'} <ArrowRight weight="duotone"/></button>}
        <p className="pass-muted text-center">{e.capacity===null?'Open registration':left ? left===1?'One seat available':left+' seats available' : counts.waitlisted_count+' waiting'}</p>
      </form>
    </>}
    {closed && <div className="pass-form">
      {!free&&<Link className="pass-primary" href="/trust">Try the deposit walkthrough</Link>}
      <Link className="pass-link" href="/#events">Browse events</Link>
    </div>}
    {e.organisation_description&&<details className="mt-4"><summary>About {e.organisation_name}</summary><p className="whitespace-pre-line">{e.organisation_description}</p></details>}
    {!closed&&!detail.phonePairRequired&&<details className="mt-4"><summary>Invite someone</summary>
      {share && <QRCodeSVG value={share} className="pass-qr" size={144}/>}
      <button className="pass-secondary" onClick={async()=>{try{await navigator.clipboard.writeText(share);setCopied(true)}catch{setError('Copy the event address from your browser.')}}}>
        {copied?<Check weight="duotone"/>:<Copy weight="duotone"/>}{copied?'Link copied':'Copy invite link'}</button>
    </details>}
  </PassLayout>;
}
