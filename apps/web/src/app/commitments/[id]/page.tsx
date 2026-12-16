'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AccessError, apiFetch, formatAssetAmount } from '@/lib/api';
import { ticketHeadings, ticketStage, type TicketData } from '@/lib/ticket';
import { PassLayout, dateLabel } from '@/components/PassLayout';
import {HaspWallet} from '@/components/HaspWallet';
import { PaymentChoice } from '@/components/PaymentChoice';
import { CheckInPass } from '@/components/CheckInPass';
import { GuestReceipt } from '@/components/GuestReceipt';

export default function TicketPage() {
  const { id } = useParams<{id:string}>();
  return <GuestTicket key={id} id={id}/>;
}

function GuestTicket({id}:{id:string}) {
  const path = '/api/commitments/'+id;
  const still = useReducedMotion();
  const [data,setData] = useState<TicketData>();
  const [busy,setBusy] = useState('');
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const [offline,setOffline] = useState(false);
  const [cancel,setCancel] = useState(false);
  const sending = useRef(false);
  const sequence = useRef(0);

  const refresh = useCallback(async (sync = false) => {
    const run = ++sequence.current;
    try {
      if (sync) await apiFetch(path+'/sync',{method:'POST',body:'{}'});
      const next = await apiFetch<TicketData>(path);
      if (sequence.current===run) {setData(next);setOffline(false);}
    } catch (error) {
      if (sequence.current===run) {
        if(error instanceof AccessError)setData(undefined);
        setOffline(true);
      }
    }
  },[path]);
  const stage = data && ticketStage(data.commitment);
  useEffect(()=>{void refresh();},[refresh]);
  useEffect(()=>{
    if (!stage || ['attended','returned','expired','closed','collected'].includes(stage)) return;
    let timer:ReturnType<typeof setTimeout>;
    let stopped = false;
    const check = async () => {
      if (document.visibilityState==='visible' && !sending.current) await refresh(stage==='pending');
      if (!stopped) timer=setTimeout(check,interval);
    };
    const interval = ['pending','releasing'].includes(stage) ? 3000:10000;
    timer = setTimeout(check,interval);
    const resume = () => {if(!document.hidden && !sending.current) void refresh(stage==='pending');};
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('online',resume);
    return ()=>{stopped=true;clearTimeout(timer);document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume);};
  },[refresh,stage]);

  async function act(action:string,body:object={}) {
    if (sending.current) return;
    sending.current=true;
    sequence.current++;
    setBusy(action);setError('');setMessage('');
    try {
      await apiFetch(path+'/'+action,{method:'POST',body:JSON.stringify(body)});
      if(action==='online-signal') setMessage('Presence shared with the host.');
      setCancel(false);
    } catch {
      setError(action==='checkin' ? 'We couldn’t confirm check-in. Try the latest code or ask the host to scan your pass.'
        : action==='cancel-early' || action==='drop-seat' ? 'We couldn’t confirm cancellation. Check your ticket or ask the host for help.'
        : 'We couldn’t confirm the update. Check the status before trying again.');
    } finally {
      await refresh();
      sending.current=false;setBusy('');
    }
  }

  if (!data || !stage) return offline ? <main className="pass-notice">
    <h1 className="pass-title">Can’t open your ticket?</h1>
    <p>Check your connection and sign in with the email you used to reserve.</p>
    <Link className="pass-primary" href={'/organiser/login?ticket='+encodeURIComponent(id)}>Sign in for this ticket</Link>
    <button className="pass-link" onClick={()=>refresh()}>Try again</button>
  </main> : <div className="pass-loading" role="status" aria-label="Opening ticket"/>;

  const c = data.commitment;
  const amount = formatAssetAmount(c.deposit_amount_shannons,c.asset);
  const paid = c.state==='LOCKED';
  const canCancel = (paid && Date.now()<Date.parse(c.cancel_cutoff_at)) || ['REGISTERED','INVITED_TO_LOCK','LOCK_FAILED'].includes(c.state);
  const receipt = stage==='attended'||stage==='returned';
  const mood = stage==='ready'?'ready':stage==='attended'?'celebrate':stage==='confirm'?'invite':receipt||['closed','collected','expired'].includes(stage)?'closed':'waiting';
  const title = stage==='closed' && c.event_status==='cancelled' ? 'Event cancelled' : ticketHeadings[stage];
  return <PassLayout flyer={c.cover_image_url} guest={c.attendee_name} caption={receipt?'Receipt':stage==='ready'?'Admission':'Reservation'}
    title={c.event_title} slug={c.event_slug} start={c.event_starts_at} end={c.event_ends_at} location={c.location_or_url} mood={mood} demo={c.demoPayment}>
    {offline && <div role="alert" className="pass-error">This ticket may be out of date. <button className="underline" onClick={()=>refresh()}>Refresh</button></div>}
    {!c.demoPayment&&!c.localDemo&&['HUSD','SUSD','CKB','RUSD'].includes(c.asset)&&BigInt(c.deposit_amount_shannons)>0n&&BigInt(c.deposit_amount_shannons)<=(c.asset==='CKB'?9900000000n:999000000n)&&
      ['reserved','confirm','pending','ready','releasing'].includes(stage)&&!c.deposit_waived&&c.experiment_arm!=='reminder_only'&&c.event_mode!=='baseline_off'&&<HaspWallet data={data} refresh={()=>refresh(true)} disabled={!!busy||offline}/>}
    <AnimatePresence mode="wait" initial={false} onExitComplete={() => window.scrollTo({top:0,behavior:still?"instant":"smooth"})}>
      <motion.div key={stage} initial={still?false:{opacity:0,y:12}} animate={{opacity:1,y:0}}
        exit={{opacity:0,y:still?0:-8}} transition={{duration:still?0:.24,ease:[.2,.8,.2,1]}}>
        <h2 aria-live="polite">{title}</h2>
        {receipt && <GuestReceipt data={data} amount={amount}/>}
        {stage==='ready' && <CheckInPass {...{data,amount,busy,act}}/>}
        {(stage==='confirm'||stage==='pending') && <PaymentChoice {...{data,amount,busy,act,offline}}/>}
        {stage==='queue' && <p>You’re number {c.waitlist_position ?? '–'} in line. {c.localDemo?'Keep this ticket open to see when a seat becomes available.':'Look out for an invitation if a seat opens.'}</p>}
        {stage==='reserved' && <p>Come back here to confirm with {amount} when reservations open. You don’t need to pay yet.</p>}
        {stage==='closed' && <p>{c.event_status==='cancelled'?'The host cancelled the event.':'This seat is no longer reserved.'} {data.invoice?'Check your paying wallet for updates.':'No deposit was taken.'}</p>}
        {stage==='releasing' && <p>We’re waiting for confirmation. Leave this page open or check back later.</p>}
        {stage==='collected' && <p>The check-in deadline passed and {amount} was collected. Contact the host if you attended.</p>}
        {stage==='resolving' && <p>Check-in has ended. If you attended, contact your host now.</p>}
        {stage==='expired' && <p>Check your wallet for the final balance. Release can take longer than the deadline.</p>}
        {stage==='review' && <p>Your host is reviewing this reservation. Keep your ticket for reference.</p>}
        {stage==='failed' && <p>Check your wallet and contact the host before attempting another payment.</p>}
      </motion.div>
    </AnimatePresence>
    {error && !receipt && <div className="pass-error" role="alert">{error}</div>}
    {message && !receipt && <p role="status">{message}</p>}
    {canCancel && !receipt && <div className="mt-4">
      {cancel ? <div className="pass-form" role="group" aria-label="Confirm cancellation">
        <p>Give up your seat? {paid?'We’ll request release of your deposit. ':''}Someone waiting may take your place.</p>
        <button className="pass-primary" disabled={!!busy} onClick={()=>act(paid?'cancel-early':'drop-seat')}>{busy?'Cancelling…':'Yes, cancel my spot'}</button>
        <button className="pass-link" disabled={!!busy} onClick={()=>setCancel(false)}>Keep my seat</button>
      </div> : <button className="pass-link" disabled={!!busy} onClick={()=>setCancel(true)}>Cancel my reservation</button>}
      {paid && <p className="pass-muted">Cancel by {dateLabel(c.cancel_cutoff_at)} to release your deposit.</p>}
    </div>}
  </PassLayout>;
}
