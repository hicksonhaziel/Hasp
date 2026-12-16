'use client';

import {DepositAsset,CurrencyNote} from '@/components/DepositAsset';
import {artworkUrl} from '@/lib/artwork';

import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Check,Ticket} from '@phosphor-icons/react';
import {apiFetch,formatDateRange} from '@/lib/api';
import {freshDraft,publicationIssue,publicationBody,type Draft} from '@/lib/publication';
import {ImagePicker} from '@/components/ImagePicker';
import {TicketArt} from '@/components/TicketArt';

type Team={id:string;name:string};
const steps=['Details','Seats','Review'];
const modes=[
  ['lock_at_rsvp','When guests RSVP','Guests confirm their seats with a refundable deposit right away.'],
  ['confirm_to_lock','Closer to the event','Take reservations now and ask for the deposit near the start.'],
  ['per_session','Per session','Each session has its own reservation and confirmation window.'],
  ['baseline_off','No deposit','Guests can check in without a payment.'],
] as const;
const policies={organiser:'Host keeps the deposit',kickback:'Share with attendees',donation:'Send to a community fund',split:'Split the deposit'};
const label=(date:number)=>Number.isFinite(date)?formatDateRange(new Date(date).toISOString()):'Choose a date';

export default function CreateEvent(){
  const [teams,setTeams]=useState<Team[]>([]);
  const [restricted,setRestricted]=useState(false);
  const [local,setLocal]=useState(false);
  const [draft,setDraft]=useState<Draft>();
  const [step,setStep]=useState(0);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [processing,setProcessing]=useState(false);
  const [saved,setSaved]=useState(false);
  const key=useRef('');
  const request=useRef('');
  const sending=useRef(false);
  useEffect(()=>{
    let active=true;
    async function load(){
      const {user,localDemo,restrictedHost}=await apiFetch<{user?:{id:string};localDemo:boolean;restrictedHost?:boolean}>('/api/auth/session');
      if(!user){location.replace('/organiser/login?returnTo=new');return}
      const {organisations}=await apiFetch<{organisations:Team[]}>('/api/organisations');
      if(!active)return;
      const team=organisations.find(o=>o.id===new URLSearchParams(location.search).get('org'))??organisations[0];
      setRestricted(!!restrictedHost);setTeams(organisations);setLocal(localDemo);
      key.current='hasp:publish:'+user.id+':'+(team?.id||'first');
      try {
        const restored=JSON.parse(sessionStorage.getItem(key.current)||'null');
        if(restored?.draft&&restored?.id){
          request.current=restored.id;
          if(restrictedHost&&(restored.draft.forfeitPolicy!=='organiser'||restored.draft.creditTowardBill)){
            setError('This site can’t distribute deposits or apply bill credits. Review the updated seat settings before publishing.');
          }
          setDraft({...restored.draft,...(restrictedHost&&{forfeitPolicy:'organiser',creditTowardBill:false,donationDestination:''}),demo:localDemo&&restored.draft.demo});return;
        }
      }catch{}
      request.current=crypto.randomUUID();
      setDraft({...freshDraft(),organisationId:team?.id||'',organisationName:team?.name||'',mode:restrictedHost?'baseline_off':'lock_at_rsvp',demo:localDemo});
    }
    load().catch(()=>setError('Couldn’t open the editor. Check your sign-in and try again.'));
    return ()=>{active=false};
  },[]);
  useEffect(()=>{
    if(!draft)return;
    try{sessionStorage.setItem(key.current,JSON.stringify({id:request.current,draft}));setSaved(true)}catch{setSaved(false)}
  },[draft]);
  if(!draft)return <main className="pass-notice">{error?<><p role="alert">{error}</p><Link href="/organiser" className="pass-link">Back to events</Link></>:<div className="pass-loading" role="status" aria-label="Opening editor"/>}</main>;
  const d=draft;
  const free=d.mode==='baseline_off';
  const end=Date.parse(d.end);
  const start=Date.parse(d.start);
  const cutoff=start-Number(d.cancelCutoffHours)*3600000;
  const back='/organiser'+(d.organisationId?'?org='+d.organisationId:'');
  function change(patch:Partial<Draft>){setDraft(current=>({...current??d,...patch}));setError('')}
  function go(i:number){
    setStep(i);setError('');window.scrollTo({top:0,behavior:'instant'});
    requestAnimationFrame(()=>document.getElementById('step-heading')?.focus({preventScroll:true}));
  }
  function field(k:keyof Draft){
    return {value:String(d[k]),onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>)=>change({[k]:e.target.value})};
  }
  function number(k:keyof Draft,text:string,min:number,max:number){
    return <label>{text}<input type="number" inputMode="numeric" min={min} max={max} step={1} required {...field(k)}/></label>
  }
  async function submit(e:React.FormEvent){
    e.preventDefault();
    if(sending.current||processing)return;
    const issue=publicationIssue(d,step);
    if(issue){setError(issue);return}
    if(step<2){go(step+1);return}
    sending.current=true;setBusy(true);setError('');
    try{
      const res=await apiFetch<{event:{slug:string}}>('/api/events',{method:'POST',body:JSON.stringify(publicationBody(d,request.current))});
      try{sessionStorage.removeItem(key.current)}catch{}
      location.replace('/organiser/'+res.event.slug+'?published=1');
    }catch(e){
      setError(e instanceof Error&&!e.message.startsWith('{')?e.message:'Check the event details and retry. Your draft is still here.');
      sending.current=false;setBusy(false);
    }
  }
  return <main className="host">
    <nav className="host-row host-space"><Link className="bare" href={back}><ArrowLeft weight="duotone"/>Events</Link>
      <span className="hint">{saved?'Draft saved in this tab':'Unsaved draft'}</span></nav>
    <div className="editor">
      <form onSubmit={submit}>
        <nav className="host-tabs" aria-label="Event setup">{steps.map((s,i)=><button type="button" key={s} aria-pressed={step===i} disabled={i>step||busy} onClick={()=>go(i)}>
          {i<step?<Check weight="duotone"/>:i+1+'.'} {s}</button>)}</nav>
        <fieldset disabled={busy} key={step} className="host-stack host-enter mt-7 min-w-0">
          <h1 id="step-heading" tabIndex={-1}>{['Plan your event','How seats work','Ready to publish?'][step]}</h1>
          {step===0?<><label>Event name<input autoComplete="off" required maxLength={160} placeholder="e.g. Lagos Sketch Club" {...field('title')}/></label>
            <ImagePicker kind="flyer" value={d.flyer} onChange={flyer=>change({flyer})} onBusy={setProcessing}/>
            <p className="hint">Optional · Your full flyer appears on the public invitation. Leave it empty to use the Hasp illustration.</p>
            {!!teams.length&&<label>Host<select value={d.organisationId} onChange={e=>change({organisationId:e.target.value,organisationName:teams.find(t=>t.id===e.target.value)?.name||''})}>
              {teams.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}<option value="">New organisation</option>
            </select></label>}
            {!d.organisationId&&<label>Organisation name<input required maxLength={120} {...field('organisationName')}/></label>}
            <div className="editor-pair"><label>Format<select {...field('eventType')}>
              {['workshop','meetup','online','appointment','series','cohort'].map(t=><option key={t} value={t}>{t[0]!.toUpperCase()+t.slice(1)}</option>)}
            </select></label><label>Seat limit (optional)<input type="number" min="1" max="10000" placeholder="No seat limit" {...field('capacity')}/></label></div>
            <p className="hint">{d.capacity?'A waitlist opens when seats fill up.':'Everyone can register. Add a limit only if you need a waitlist.'}</p>
            <label>{d.eventType==='online'?'Meeting link':'Venue or link'}<input required maxLength={400} type={d.eventType==='online'?'url':'text'} {...field('locationOrUrl')}/></label>
            <p className="hint">This appears on the public invitation. Use a public location or link.</p>
            <div className="editor-pair dates"><label>Starts<input type="datetime-local" required {...field('start')}/></label>
              <label>Ends<input type="datetime-local" required {...field('end')}/></label></div>
            <p className="hint">Local time · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
            <label>What to expect<textarea rows={3} maxLength={2000} placeholder="What will people do? What should they bring?" {...field('description')}/></label>
            <label>Schedule<select {...field('recurrenceRule')}><option value="none">One event</option><option value="weekly">Weekly</option><option value="biweekly">Every two weeks</option><option value="monthly">Monthly</option></select></label>
            {d.recurrenceRule!=='none'&&<p className="hint">You’re publishing this date only. Add future sessions from your event tools.</p>}
          </>:step===1?<><p>When should guests confirm?</p>
            {restricted&&<p className="host-note">Choose no deposit for guests without a funded Fiber testnet wallet. Check-in works either way. Collections and payouts are off on this site.</p>}
            <div className="choice-grid">{modes.map(([value,title,copy])=><label key={value} className="choice" data-on={value===d.mode}>
              <input name="mode" type="radio" checked={d.mode===value} onChange={()=>change({mode:value})}/>
              <span>{title}<small>{copy}</small></span>
            </label>)}</div>
            {!free&&<>
              <div className="editor-pair">
                <label>Deposit per seat<input inputMode="decimal" required maxLength={19} {...field('depositCkb')}/></label>
                <DepositAsset value={d.asset} change={asset=>change({asset})}/>
              </div>
              <CurrencyNote value={d.asset}/>
              {d.mode!=='lock_at_rsvp'&&number('lockWindowHours','Ask for confirmation this many hours before the start',1,168)}
              {number('cancelCutoffHours','Free cancellation ends this many hours before the start',0,168)}
              {!restricted&&<><label>Missed check-in<select {...field('forfeitPolicy')}>{Object.entries(policies).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
              {d.forfeitPolicy==='split'&&<div className="editor-pair">{number('organiserPct','Host %',0,100)}{number('kickbackPct','Guests %',0,100)}{number('donationPct','Fund %',0,100)}</div>}
              {['donation','split'].includes(d.forfeitPolicy)&&<label>Community fund name or address<input maxLength={240} {...field('donationDestination')}/></label>}
              </>}
              <details><summary>Returning guests & advanced options</summary>
                <div className="host-stack">
                  <label>Waive deposit after this many visits<input type="number" min={1} max={100} placeholder="Off" {...field('waiverMinShows')}/></label>
                  <p className="hint">Returning guests need a verified email. Nickname-only demos don’t qualify.</p>
                  {!restricted&&<label className="tick"><input type="checkbox" checked={d.creditTowardBill} onChange={e=>change({creditTowardBill:e.target.checked})}/>Allow deposit credit towards a bill</label>}
                  <label className="tick"><input type="checkbox" checked={d.experimentEnabled} onChange={e=>change({experimentEnabled:e.target.checked})}/>Compare deposits with a reminder-only guest group</label>
                  {number('shardChannelCount','Planned payment channels',1,16)}
                  <p className="hint">Planning only. This won’t open or fund a channel.</p>
                </div>
              </details>
            </>}
            {number('graceMinutes','Extra minutes to check in after the event ends',0,240)}
            {local&&<div className="host-note"><label className="tick"><input type="checkbox" checked={d.demo} onChange={e=>change({demo:e.target.checked})}/>Local demo event</label>
              {d.demo?'Nickname entry and Hasp test funds. Use sample details.':'Guests sign in before reserving.'}</div>}
          </>:<>
            <p>Publishing lists this event on Hasp and opens registration.</p>
            <dl className="host-facts">
              <div><dt>Host</dt><dd>{d.organisationName}</dd></div>
              <div><dt>Schedule</dt><dd>{label(start)} – {label(end)}</dd></div>
              <div><dt>Seats</dt><dd>{d.capacity?d.capacity+' · Waitlist when full':'No seat limit'}</dd></div>
              <div><dt>Entry</dt><dd>{d.demo?'Local demo':'Sign-in required'}</dd></div>
              <div><dt>Confirmation</dt><dd>{modes.find(m=>m[0]===d.mode)?.[1]}{!free&&d.mode!=='lock_at_rsvp'?' · '+d.lockWindowHours+' hours before':''}</dd></div>
              {!free&&<><div><dt>Cancel by</dt><dd>{label(cutoff)}</dd></div>
                <div><dt>No-show</dt><dd>{restricted?'Host policy · collection unavailable here':policies[d.forfeitPolicy as keyof typeof policies]}{d.forfeitPolicy==='split'?' · '+d.organiserPct+'% host, '+d.kickbackPct+'% guests, '+d.donationPct+'% fund':''}</dd></div></>}
              <div><dt>Check in by</dt><dd>{label(end+Number(d.graceMinutes)*60000)}</dd></div>
            </dl>
            {!free&&cutoff<=Date.now()&&<p className="host-note">The early cancellation window has already closed.</p>}
            {d.description&&<p className="whitespace-pre-wrap">{d.description}</p>}
            {d.experimentEnabled&&!free&&<p className="host-note">Some guests will receive reminders without making a deposit.</p>}
          </>}
        </fieldset>
        {error&&<p className="pass-error" role="alert">{error}</p>}
        <footer className="editor-actions">
          {step>0&&<button type="button" disabled={busy} className="line" onClick={()=>go(step-1)}>Back</button>}
          <button className="ink" disabled={busy||processing}>{busy?'Publishing…':step===2?'Publish event':step===1?'Review event':'Continue'}<ArrowRight weight="duotone"/></button>
        </footer>
      </form>
      <aside className="editor-preview">
        <p className="host-row serial mb-4"><Ticket weight="duotone" size={21}/>Guest preview</p>
        <article className="pass-print">
          <div className="preview-body">
            <div className="pass-meta"><span>{d.eventType}</span>{d.demo?'Demo':'Testnet'}</div>
            {d.flyer?<img className="event-flyer" src={artworkUrl(d.flyer)} alt="Invitation preview"/>:<TicketArt mood={step===2?'celebrate':'invite'}/>}
            <h2>{d.title.trim()||'Your event name'}</h2>
            <p>{label(start)}</p>
            <p>{d.locationOrUrl.trim()||'Your venue'}</p>
          </div>
          <div className="pass-perf"/>
          <div className="pass-signature"><strong>{d.organisationName||'Your organisation'}</strong><b className="font-mono">{free?'Free':(d.depositCkb||'0')+' '+d.asset}</b></div>
        </article>
      </aside>
    </div>
  </main>
}
