'use client';

import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {ArrowLeft,ArrowRight,CheckCircle,WifiSlash} from '@phosphor-icons/react';
import {apiFetch,clearStaffToken,getSavedStaffToken,saveStaffToken} from '@/lib/api';
import {remainingScans,staffCode} from '@/lib/door';
import {HaspWordmark} from '@/components/HaspWordmark';
import {QrScanner} from '@/components/QrScanner';

type Room={label:string;eventSlug:string;eventTitle:string};
type Scan={personalToken:string;queuedAt:string};

export default function StaffScanner(){
  const [room,setRoom]=useState<Room|null>(null);
  const [entry,setEntry]=useState('');
  const [pass,setPass]=useState('');
  const [queued,setQueued]=useState<Scan[]>([]);
  const [online,setOnline]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState('');
  const [count,setCount]=useState(0);
  const started=useRef(false);
  const sending=useRef(false);

  async function openRoom(value:string){
    const code=staffCode(value);
    if(!code){setError('Paste the staff link or code from your host.');return}
    setBusy(true);setError('');
    try{
      const next=await apiFetch<Room>('/api/staff/resolve',{headers:{'x-hasp-staff-token':code}});
      saveStaffToken(code);
      setRoom(next);setEntry('');
    }catch{
      setError(navigator.onLine?'Couldn’t open this link. Check it with your host or ask for a fresh one.':'Connect to the internet to open the scanner.');
    }finally{setBusy(false)}
  }
  useEffect(()=>{
    if(!started.current){
      started.current=true;
      const link=new URLSearchParams(location.search).get('token');
      const code=link??getSavedStaffToken();
      if(link)history.replaceState(null,'',location.pathname);
      if(code)void openRoom(code);
    }
    const update=()=>setOnline(navigator.onLine);
    update();
    window.addEventListener('online',update);window.addEventListener('offline',update);
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)};
  },[]);
  useEffect(()=>{
    if(!queued.length)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[queued.length]);

  async function send(items:Scan[]){
    if(!room||sending.current||!items.length)return;
    sending.current=true;setBusy(true);setError('');setResult('');
    try{
      const {results}=await apiFetch<{results:{ok:boolean}[]}>('/api/events/'+room.eventSlug+'/checkin-batch',{
        method:'POST',headers:{'x-hasp-staff-token':getSavedStaffToken()??''},body:JSON.stringify({items}),
      });
      const failed=remainingScans(items,items,results);
      setQueued(current=>remainingScans(current,items,results));
      const accepted=items.length-failed.length;
      if(accepted){
        setCount(n=>n+accepted);setPass('');
        setResult(accepted===1?'Guest checked in.':accepted+' guests checked in.');
      }
      if(failed.length)setError('Check the event and whether the guest is already in. Ask the host to review any unconfirmed tickets.');
    }catch{
      setError('Couldn’t confirm check-in. Check the connection and ask the host to review the guest list before retrying.');
    }finally{sending.current=false;setBusy(false)}
  }
  function scan(raw:string){
    const personalToken=raw.trim();
    setResult('');setError('');
    if(!/^hasp1\.[a-f0-9-]{36}\.[^.\s]+$/.test(personalToken)){
      setError('Use the QR or private code on the guest’s ticket.');return;
    }
    if(queued.some(q=>q.personalToken===personalToken)){
      setError('This ticket is already waiting to be sent.');return;
    }
    const item={personalToken,queuedAt:new Date().toISOString()};
    if(!navigator.onLine){
      setQueued(q=>[...q,item]);setPass('');return;
    }
    void send([item]);
  }
  function close(){
    if(queued.length&&!confirm('Leave and discard unsent check-ins?'))return;
    clearStaffToken();setRoom(null);setCount(0);setPass('');setQueued([]);setResult('');setError('');
  }
  return <main className="host door-desk">
    <header className="host-row host-space">
      <HaspWordmark/>
      {room?<button className="bare" onClick={close} disabled={busy}>End shift</button>:
        <Link className="bare" href="/organiser"><ArrowLeft weight="duotone"/>Dashboard</Link>}
    </header>
    <div className="door-sheet host-enter" key={room?.eventSlug??'welcome'}>
      <section className="door-stub">
        <p className="serial">{room?room.label:'Staff entrance'}</p>
        <h1>{room?room.eventTitle:'At the door'}</h1>
        <svg viewBox="0 0 260 154" aria-hidden="true" fill="none" stroke="#171A21" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="134" cy="138" rx="69" ry="4" fill="#171A21"/>
          <g transform="rotate(-10 134 77)">
            <path fill="#fff" d="M62 31h136v30a14 14 0 0 0 0 28v30H62V89a14 14 0 0 0 0-28Z"/>
            <path d="M155 34v82" strokeDasharray="5 8"/>
            <path d="M96 68V54m31 14V54M94 83q14 23 34 0"/>
            <path d="M173 49v12m0 12v27" strokeWidth="7"/>
          </g>
          <path d="M21 47V18h31M208 18h31v29M21 104v29h31m156 0h31v-29"/>
          <path className="door-beam" d="M31 75h198" stroke="#9EB3F7" strokeWidth="6"/>
        </svg>
        <p>{room?count+' checked in this shift':'Check in guests with a link from your host.'}</p>
      </section>
      <section className="host-stack door-actions">
        {!online&&<p role="status" className="host-row"><WifiSlash weight="duotone"/>{room?'Offline. Scans need confirmation when you reconnect.':'Reconnect to start your shift.'}</p>}
        {room?<>
          <h2>Next guest</h2>
          <p>Scan the QR on their ticket. Wait for confirmation before letting them in.</p>
          <div className="door-camera"><QrScanner onScan={scan} disabled={busy} buttonLabel="Scan a ticket"/></div>
          <details><summary>Enter a ticket code</summary>
            <form className="host-stack" onSubmit={e=>{e.preventDefault();scan(pass)}}>
              <label>Ask the guest to open “Show my ticket code”.
                <input required autoComplete="off" placeholder="Paste ticket code" value={pass} onChange={e=>setPass(e.target.value)}/>
              </label>
              <button className="line" disabled={busy}>{online?'Check in':'Save for later'}</button>
            </form>
          </details>
          {!!queued.length&&<div className="host-stack host-note" role="status">
            <p>{queued.length} unconfirmed. Keep this tab open. Reloading clears unsent scans.</p>
            <button className="ink" disabled={!online||busy} onClick={()=>send(queued)}>Send saved check-ins</button>
          </div>}
        </>:<form className="host-stack" onSubmit={e=>{e.preventDefault();void openRoom(entry)}}>
          <h2>Start your shift</h2>
          <label>Staff link or code<input value={entry} type="password" required autoComplete="off" placeholder="Paste here" onChange={e=>setEntry(e.target.value)}/></label>
          <button className="ink" disabled={busy||!online}>Open scanner <ArrowRight weight="duotone"/></button>
          <p className="hint">Your link works for one event. Keep it private and end your shift on shared devices.</p>
        </form>}
        {busy&&<p role="status">{room?'Checking tickets…':'Opening scanner…'}</p>}
        {result&&<p className="host-row host-note" role="status"><CheckCircle weight="duotone"/>{result}</p>}
        {error&&<p className="pass-error" role="alert">{error}</p>}
      </section>
    </div>
  </main>;
}
