'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import {ArrowLeft,ArrowUpRight,Copy,DownloadSimple,Printer,QrCode,ArrowsClockwise,Check,UsersThree,ChartBar,SlidersHorizontal} from '@phosphor-icons/react';
import {artworkUrl} from '@/lib/artwork';
import {AccessError,apiFetch,API_BASE,formatAssetAmount,formatDateRange} from '@/lib/api';
import {guestStatus,type Guest} from '@/lib/guest';
import {remainingScans} from '@/lib/door';
import {RoomBoard,type RoomCounts} from '@/components/RoomBoard';
import {FlyerEditor} from '@/components/FlyerEditor';
import {QrScanner} from '@/components/QrScanner';

type EventInfo={cover_image_url:string|null;title:string;organisation_id:string;status:string;asset:string;capacity:number|null;mode:string;
  starts_at:string;ends_at:string;is_demo:boolean;location_or_url:string;deposit_amount_shannons:string;
  grace_minutes:number;forfeit_policy:string;credit_toward_bill:boolean;experiment_enabled:boolean};
type Group={total:number;showedCount:number};
type Stats={analytics:RoomCounts&{totalRegistered:number;totalCommitments:number;lockedShannons:string;releasedShannons:string;forfeitedShannons:string;forfeitCount:number;paidOutCount:number};
  experimentComparison:{deposit:Group;reminderOnly:Group;upliftPctPoints:number|null}};
type Snapshot={event:EventInfo;guests:Guest[];stats:Stats;code:string|null;updated:string};
type Scan={personalToken:string};
type Confirm={title:string;description:string;field?:string;action:(value:string)=>Promise<string>};
const tabs=['Guests','Check-in','Results','Manage'];
const icons=[UsersThree,QrCode,ChartBar,SlidersHorizontal];

export default function RoomPage(){
  const {slug}=useParams<{slug:string}>();
  return <Room key={slug} slug={slug}/>;
}
function Room({slug}:{slug:string}){
  const path='/api/events/'+slug;
  const url='/organiser/'+slug;
  const [data,setData]=useState<Snapshot>();
  const [failed,setFailed]=useState(false);
  const [tab,setTab]=useState(0);
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('');
  const [search,setSearch]=useState('');
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [staff,setStaff]=useState('');
  const [pass,setPass]=useState('');
  const [pending,setPending]=useState<Scan[]>([]);
  const [busy,setBusy]=useState(false);
  const [ask,setAsk]=useState<Confirm>();
  const [copied,setCopied]=useState(false);
  const [link,setLink]=useState('');
  const [published,setPublished]=useState(false);
  const [restricted,setRestricted]=useState(true);
  const [mail,setMail]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const working=useRef(false);
  const request=useRef(0);
  useEffect(()=>{
    setLink(location.origin+'/events/'+slug);
    setPublished(new URLSearchParams(location.search).get('published')==='1');
    apiFetch<{emailConfigured:boolean;emailTestOnly?:boolean;restrictedHost?:boolean}>('/api/auth/session').then(s=>{
      setRestricted(!!s.restrictedHost);
      setMail(s.emailConfigured&&!s.emailTestOnly&&!s.restrictedHost);
    }).catch(()=>{});
  },[slug]);
  useEffect(()=>{const id=setTimeout(()=>setSearch(query.trim()),260);return ()=>clearTimeout(id)},[query]);
  const refresh=useCallback(async()=>{
    const id=++request.current;
    try{
      const [detail,roster,stats]=await Promise.all([
        apiFetch<{event:EventInfo}>(path),
        apiFetch<{attendees:Guest[];event:{online_checkin_code:string|null}}>(path+'/attendees?q='+encodeURIComponent(search)),
        apiFetch<Stats>(path+'/analytics'),
      ]);
      if(id!==request.current)return;
      setData({event:detail.event,guests:roster.attendees,code:roster.event.online_checkin_code,stats,updated:new Date().toLocaleTimeString()});
      setFailed(false);
    }catch(error){
      if(id!==request.current)return;
      if(error instanceof AccessError){
        setData(undefined);setAsk(undefined);setPending([]);setStaff('');setPass('');
        if(error.status===401)location.replace('/organiser/login?room='+encodeURIComponent(slug));
      }
      setFailed(true);
    }
  },[path,search]);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>;
    let stopped=false;
    async function poll(){
      if(!document.hidden&&!working.current)await refresh();
      if(!stopped)timer=setTimeout(poll,10000);
    }
    const resume=()=>{if(!document.hidden)void refresh()};
    void poll();
    document.addEventListener('visibilitychange',resume);window.addEventListener('online',resume);
    return ()=>{stopped=true;request.current++;clearTimeout(timer);document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume)};
  },[refresh]);
  useEffect(()=>{if(ask)dialog.current?.showModal()},[ask]);
  useEffect(()=>{
    if(!pending.length)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[pending]);
  const post=<T,>(endpoint:string,body:object={})=>apiFetch<T>(endpoint,{method:'POST',body:JSON.stringify(body)});
  async function run(action:()=>Promise<string>){
    if(working.current)return;
    working.current=true;setBusy(true);setError('');setMessage('');
    try{setMessage(await action())}
    catch(e){setError(e instanceof Error&&e.message.length<160&&!e.message.startsWith('{')?e.message:'Couldn’t confirm this action. Check the latest status before retrying.')}
    finally{await refresh();working.current=false;setBusy(false)}
  }
  async function scan(batch:Scan[]){
    if(!batch.length||batch.some(s=>!s.personalToken.startsWith('hasp1.')))throw Error('Scan a guest’s personal Hasp ticket.');
    const result=await post<{results:{ok:boolean}[]}>(path+'/checkin-batch',{items:batch}).catch(e=>{
      if(!navigator.onLine||e instanceof TypeError){
        setPending(current=>[...current,...batch.filter(s=>!current.some(x=>x.personalToken===s.personalToken))]);
        throw Error('Connection lost. Keep this tab open and retry saved scans.');
      }
      throw e;
    });
    const missed=remainingScans(batch,batch,result.results);
    setPending(current=>remainingScans(current,batch,result.results));
    if(missed.length)throw Error('Some tickets weren’t confirmed. Check the event and guest list before retrying.');
    setPass('');return batch.length===1?'Checked in. The guest can view their receipt.':'Saved check-ins confirmed.';
  }
  if(!data)return <main className="pass-notice">{failed?<><h1 className="pass-title">Can’t open this room</h1><p>Check your connection or sign in with the account that manages this event.</p>
    <Link href={'/organiser/login?room='+encodeURIComponent(slug)} className="pass-primary">Sign in</Link><Link href="/organiser" className="pass-link">My events</Link><button className="pass-link" onClick={()=>refresh()}>Retry</button></>:<div className="pass-loading" role="status" aria-label="Opening live room"/>}</main>;
  const {event:e,guests,stats,code,updated}=data;
  const a=stats.analytics;
  const closed=e.status==='cancelled';
  const grace=Date.parse(e.ends_at)+e.grace_minutes*60000;
  const visible=guests.filter(g=>!filter||guestStatus(g,e.mode)===filter);
  const money=(n:string)=>formatAssetAmount(n,e.asset);
  const download=API_BASE+path+'/export.csv';
  const expires=formatDateRange(new Date(grace).toISOString());
  function guest(g:Guest){
    const status=guestStatus(g,e.mode);
    const ticket='/api/commitments/'+g.commitment_id;
    const eligible=!g.attended&&!closed&&['Deposit held','No deposit'].includes(status)&&Date.now()<grace;
    const held=!closed&&!g.attended&&['LOCKED','NO_SHOW'].includes(g.commitment_state);
    return <details key={g.commitment_id} className="guest-item">
      <summary><span className="monogram">{g.attendee_name.slice(0,1).toUpperCase()}</span>
        <span>{g.attendee_name}</span><span className="guest-status" data-here={g.attended}>{status}{status==='Waiting'?' · '+g.waitlist_position:''}</span>
      </summary>
      <div className="host-stack">
        <p className="hint">{g.attendee_email||g.telegram_handle||'No contact details'} · Ticket {g.commitment_id.slice(0,8)}</p>
        <div className="host-row">
          {eligible&&<button className="line" onClick={()=>setAsk({title:'Check in '+g.attendee_name+'?',description:'Only confirm someone whose attendance you verified. This records their arrival and releases any held deposit.',field:'How did you verify attendance?',action:async reason=>{
            await post(ticket+'/checkin',{method:'manual_override',overrideReason:reason});return g.attendee_name+' checked in.';
          }})}>Check in manually</button>}
          {!restricted&&held&&<button className="line" onClick={()=>setAsk({title:'Excuse '+g.attendee_name+'?',description:'Release the hold without counting an arrival.',field:'Reason',action:async reason=>{
            await post(ticket+'/forgive',{reason});return 'Release requested for '+g.attendee_name+'.';
          }})}>Excuse absence</button>}
          {!restricted&&held&&Date.now()>=grace&&<button className="danger" onClick={()=>setAsk({title:'Collect '+money(e.deposit_amount_shannons)+'?',description:g.attendee_name+' missed the check-in deadline. This will settle the held payment.',action:async()=>{
            await post(ticket+'/forfeit',{reason:'Missed check-in after grace period'});return 'Collection submitted.';
          }})}>Collect deposit</button>}
          {!restricted&&e.credit_toward_bill&&<button className="line" onClick={()=>setAsk({title:'Credit this booking',description:g.attendee_name,field:'Bill total in '+e.asset,action:async billTotalCkb=>{
            if(!/^\d+(\.\d{1,8})?$/.test(billTotalCkb))throw Error('Enter a valid bill amount.');
            const result=await post<{remainingDueRaw:string}>(ticket+'/apply-credit',{billTotalCkb});return money(result.remainingDueRaw)+' still due.';
          }})}>Apply credit</button>}
        </div>
      </div>
    </details>
  }
  return <main className="host live-room">
    <nav className="host-row host-space">
      <Link className="bare" href={'/organiser?org='+e.organisation_id}><ArrowLeft weight="duotone"/>Events</Link>
      <button className="bare room-refresh" onClick={()=>refresh()}><ArrowsClockwise weight="duotone"/>{failed?'Retry':'Updated '+updated}</button>
    </nav>
    {published&&<div className="host-note host-row host-space" role="status">Published · Your invitation is ready.<button onClick={()=>{setPublished(false);history.replaceState(null,'',url)}}>Dismiss</button></div>}
    <header className="room-heading host-row host-space">
      <div className="room-identity">
        {artworkUrl(e.cover_image_url)&&<Link href={'/events/'+slug} aria-label="View guest invitation"><img className="room-flyer" alt="" src={artworkUrl(e.cover_image_url)}/></Link>}
        <div><p className="serial">{closed?'Cancelled':Date.now()>grace?'Check-in ended':Date.now()<Date.parse(e.starts_at)?'Upcoming':'In progress'} · {e.is_demo?'Demo · ':''}Fiber testnet</p>
        <h1>{e.title}</h1><p className="hint">{formatDateRange(e.starts_at,e.ends_at)}{e.location_or_url?' · '+e.location_or_url:''}</p></div>
      </div>
      <div className="host-row">
        <FlyerEditor path={path} existing={e.cover_image_url} onSave={refresh}/>
        <button className="line" onClick={async()=>{try{await navigator.clipboard.writeText(link);setCopied(true);setTimeout(()=>setCopied(false),2000)}catch{setError('Copy the guest link from Guest view.')}}}>
          {copied?<Check weight="duotone"/>:<Copy weight="duotone"/>}{copied?'Copied':'Copy invite'}</button>
        {!closed&&Date.now()<grace&&<Link href={url+'/qr'} className="ink"><QrCode weight="duotone"/>Venue screen</Link>}
      </div>
    </header>
    {failed&&<p role="alert" className="pass-error">The room hasn’t refreshed. Showing the previous counts.</p>}
    <RoomBoard room={a} capacity={e.capacity}/>
    <div className="host-tabs room-tabs">{tabs.map((item,i)=>{
      const Icon=icons[i]!;
      return <button key={item} aria-pressed={tab===i} onClick={()=>{setTab(i);setMessage('');setError('')}}><Icon weight="duotone"/>{item}</button>
    })}</div>
    {(error||message||busy)&&<div role="status" className={'room-toast '+(error?'pass-error':'host-note')}>{busy?'Updating the room…':error||message}</div>}
    <fieldset disabled={busy} key={tab} className="min-w-0 host-enter">
      {tab===0?<section>
        <div className="guest-tools">
          <input type="search" placeholder="Search name or email" aria-label="Search guests" value={query} onChange={ev=>setQuery(ev.target.value)}/>
          <select value={filter} aria-label="Ticket status" onChange={ev=>setFilter(ev.target.value)}>
            <option value="">All tickets</option>{Array.from(new Set([...guests.map(g=>guestStatus(g,e.mode)),filter].filter(Boolean))).map(v=><option key={v}>{v}</option>)}
          </select>
          <a href={download} className="line"><DownloadSimple weight="duotone"/>Export CSV</a>
        </div>
        {guests.length===500&&<p className="host-note">Showing the first 500 matches. Search by name or email to narrow the list.</p>}
        {visible.map(guest)}
        {!visible.length&&<div className="empty-room"><UsersThree size={42} weight="duotone"/><h2>{query||filter?'No matching guests':'Ready for your first guest'}</h2>
          <p>{query||filter?'Try another name or clear the filter.':'Share the invitation. New reservations appear here automatically.'}</p></div>}
      </section>:tab===1?<div className="host-panels">
        <div className="host-stack">
          <h2>At the door</h2><p>Scan each guest’s ticket or let them scan the venue screen. Check-in closes {expires}.</p>
          {!closed&&Date.now()<grace&&<>
            <QrScanner buttonLabel="Scan a guest ticket" onScan={personalToken=>void run(()=>scan([{personalToken}]))}/>
            <details><summary>Enter a pass by hand</summary>
              <label>Guest pass<input type="password" autoComplete="off" value={pass} onChange={ev=>setPass(ev.target.value)}/></label>
              <button className="line mt-3" onClick={()=>run(()=>scan([{personalToken:pass.trim()}]))}>Check in</button>
            </details>
          </>}
          {!!pending.length&&<button className="ink" onClick={()=>run(()=>scan(pending))}>Retry {pending.length} saved scans</button>}
          <p className="hint">No camera? Open a guest’s name in the guest list and verify their attendance manually.</p>
        </div>
        <div className="host-stack settings-sheet">
          <h3>Door team</h3>
          <p>Create an event-specific link for staff to scan tickets. Share it privately. It expires after 48 hours.</p>
          <button className="line" disabled={closed} onClick={()=>run(async()=>{
            const res=await post<{url:string}>(path+'/staff-links',{label:'Door team'});setStaff(res.url);return 'Your staff link is ready.';
          })}>Create staff link</button>
          {staff&&<label>Private staff link<input value={staff} readOnly onFocus={ev=>ev.target.select()}/></label>}
          <h3>Online check-in</h3>
          {code&&<p className="font-mono">{code}</p>}
          <button className="line" disabled={closed} onClick={()=>setAsk({title:'Create a new check-in code?',description:'Share this with guests in the meeting. The previous code will stop working.',action:async()=>{
            await post(path+'/online-code');return 'Meeting code updated.';
          }})}>{code?'Replace code':'Generate meeting code'}</button>
        </div>
      </div>:tab===2?<div className="host-panels">
        <div className="host-stack"><h2>Attendance</h2>
          <dl className="host-facts">{[['Registered',a.totalRegistered],['Checked in',a.checkedInReleasedCount],['Offered a seat',a.promoted],['Confirmed from waitlist',a.confirmedReplacements],['Arrived from waitlist',a.recoveredAttendees],['Early cancellations',a.earlyCancellations]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <p className="hint">Registered includes cancellations. Arrivals require a recorded check-in.</p>
          {e.experiment_enabled&&<><h3>Attendance by group</h3>{[stats.experimentComparison.deposit,stats.experimentComparison.reminderOnly].map((g,i)=><p key={i}>{i?'Reminders only':'Deposit'} · {g.showedCount} of {g.total} attended</p>)}</>}
          <Link className="line" href={url+'/report'}><Printer weight="duotone"/>Printable report</Link>
        </div>
        <div className="host-stack settings-sheet"><h2>Deposits</h2>
          {e.mode==='baseline_off'?<p>No deposit required.</p>:<dl className="host-facts">{[['Held',a.lockedShannons],['Released',a.releasedShannons],['Collected',a.forfeitedShannons]].map(([k,v])=><div key={k}><dt>{k}</dt><dd className="font-mono">{money(v!)}</dd></div>)}</dl>}
          <p className="hint">Releases include both cancellations and arrivals. HUSD is a simulated testnet asset.</p>
        </div>
      </div>:<div className="host-panels">
        <div className="host-stack">
          <h2>Event tools</h2>
          <details><summary>Embed on your site</summary>
            <textarea className="w-full mt-3" readOnly aria-label="Embed code" onFocus={ev=>ev.target.select()} value={'<iframe src="'+link.replace('/events/','/embed/')+'" width="100%" height="520" title="Event invitation"></iframe>'}/>
            <a className="bare" href={'/embed/'+slug} target="_blank" rel="noreferrer">Preview invitation <ArrowUpRight weight="duotone"/></a>
          </details>
          <Link className="line" href={'/events/'+slug}>Guest view <ArrowUpRight weight="duotone"/></Link>
          <button className="line" onClick={()=>setAsk({title:'Repeat next week?',description:'Publish a new session seven days after this one with the same settings.',action:async()=>{
            const next=await post<{slug:string}>(path+'/clone',{shiftDays:7});location.assign('/organiser/'+next.slug);return 'Session created.';
          }})}>Repeat next week</button>
          {mail&&<>
          <button className="line" disabled={closed} onClick={()=>setAsk({title:'Send reminders?',description:'Contact guests about this event.',action:async()=>{
            const res=await post<{sentCount:number}>(path+'/reminders');return res.sentCount+' reminder requests processed.';
          }})}>Send reminders</button>
          <button className="line" onClick={()=>setAsk({title:'Email a summary',description:'Send this event’s results to the address below.',field:'Recipient email',action:async email=>{
            await post(path+'/digest',{email});return 'Summary requested. Check the recipient inbox for delivery.';
          }})}>Email results</button>
          </>}
          {!closed&&<button className="danger" onClick={()=>setAsk({title:'Cancel this event?',description:'Registration will close and Hasp will request release of active deposits. This can’t be undone.',action:async()=>{
            const res=await post<{releasedCount:number;failedCount:number}>(path+'/cancel',{reason:'Cancelled by organiser'});return 'Event cancelled. '+res.releasedCount+' released, '+res.failedCount+' need attention.';
          }})}>Cancel event</button>}
        </div>
        <div className="host-stack settings-sheet"><h2>Missed check-ins</h2>
          {restricted?<p>Check-in ends {expires}. You can review attendance here. Collections and payouts are unavailable on this test site.</p>:<>
          <p>Review absences in the guest list before collecting deposits. The grace period ends {expires}.</p>
          <button className="line" disabled={closed||Date.now()<grace||e.mode==='baseline_off'} onClick={()=>setAsk({title:'Collect all eligible deposits?',description:'This settles every overdue deposit for an unexcused absence.',action:async()=>{
            const res=await post<{settledCount:number;skippedCount:number;errors:unknown[]}>(path+'/settle-noshows');return res.settledCount+' collected, '+res.skippedCount+' skipped, '+res.errors.length+' errors.';
          }})}>Collect eligible deposits</button>
          {e.forfeit_policy==='organiser'?<Link className="bare" href={'/organiser?org='+e.organisation_id}>Organisation payments <ArrowUpRight weight="duotone"/></Link>:
            <button className="line" disabled={a.forfeitCount<=a.paidOutCount} onClick={()=>setAsk({title:'Distribute collected payments?',description:'Apply the published '+e.forfeit_policy+' policy on Fiber testnet.',field:e.forfeit_policy==='kickback'?undefined:'Community payment request',action:async donationInvoice=>{
              const res=await post<{payoutsCreated:unknown[]}>(path+'/policy-payout',{donationInvoice});return res.payoutsCreated.length+' payouts recorded.';
            }})}>Apply distribution policy</button>}
          </>}
        </div>
      </div>}
    </fieldset>
    <dialog ref={dialog} onClose={()=>setAsk(undefined)} className="host-dialog">
      {ask&&<form className="host-stack" onSubmit={ev=>{
        ev.preventDefault();const value=String(new FormData(ev.currentTarget).get('value')||'').trim();
        if(ask.field&&!value)return;
        dialog.current?.close();void run(()=>ask.action(value));
      }}>
        <h2>{ask.title}</h2><p>{ask.description}</p>
        {ask.field&&<label>{ask.field}<input name="value" type={ask.field==='Recipient email'?'email':'text'} required pattern=".*\S.*"/></label>}
        <div className="host-row"><button type="button" className="line" onClick={()=>dialog.current?.close()}>Go back</button><button className="ink">Confirm</button></div>
      </form>}
    </dialog>
  </main>;
}
