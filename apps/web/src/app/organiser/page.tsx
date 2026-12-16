'use client';

import {artworkUrl} from '@/lib/artwork';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {PencilSimple,ArrowRight,Plus,SignOut,QrCode,FileText,DownloadSimple,CalendarPlus,ArrowUpRight,UsersThree,Wallet,CalendarBlank} from '@phosphor-icons/react';
import {HostArt} from '@/components/HostArt';
import {
  API_BASE,
  apiFetch,
  clearSessionToken,
  formatAssetAmount,
  formatDateRange,
  shortHash,
} from '@/lib/api';
import {ProfileEditor} from '@/components/ProfileEditor';
import {ImagePicker} from '@/components/ImagePicker';
interface EventItem {
  cover_image_url:string|null;
  id: string;
  slug: string;
  title: string;
  event_type: string;
  location_or_url:string;
  organisation_id: string;
  organisation_name: string;
  starts_at: string;
  ends_at: string;
  capacity: number|null;
  deposit_amount_shannons: string;
  asset: string;
  forfeit_policy: string;
  registered_count: string;
  waitlisted_count: string;
  status: string;
  is_demo:boolean;
  recurrence_rule?: string;
}

interface PayoutSummary {
  pending:boolean;
  primaryAsset:string;
  mixedAssets:boolean;
  settledTotalRaw: string;
  paidOutTotalRaw: string;
  availableBalanceRaw: string;
  payouts: Array<{
    id: string;
    destination: string;
    amount_raw: string;
    asset: string;
    status: string;
    fiber_payment_hash: string | null;
    created_at: string;
  }>;
}

interface OrgRow {
  logo_url:string|null;
  role:string;
  id: string;
  name: string;
  slug: string;
  accent_color: string | null;
  description: string | null;
  website_url: string | null;
  payout_destination: string | null;
}

const roleName = {owner:'Owner', admin:'Administrator', checkin_staff:'Door staff'};

interface OrgMember {
  id: string;
  role: 'owner' | 'admin' | 'checkin_staff';
  email: string;
  display_name: string;
}

export default function OrganiserDashboardPage() {
  const [user, setUser] = useState<{ email: string; displayName: string; role: string } | null>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [payouts, setPayouts] = useState<PayoutSummary | null>(null);
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [destInvoice, setDestInvoice] = useState('');
  const [logo,setLogo]=useState<string|null>();
  const [processing,setProcessing]=useState(false);
  const [brandName, setBrandName] = useState('');
  const [brandColor, setBrandColor] = useState('#9EB3F7');
  const [brandDesc, setBrandDesc] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [editingMember,setEditingMember]=useState(false);
  const [memberRole, setMemberRole] = useState<'admin' | 'checkin_staff' | 'owner'>('checkin_staff');
  const [eventQuery, setEventQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [restricted,setRestricted]=useState(true);
  const [ready,setReady]=useState(false);
  const [selected,select]=useState('');
  const [view,show]=useState('Events');
  const [refresh,setRefresh]=useState(0);
  const org=orgs.find(o=>o.id===selected);
  const loadAll=useCallback(async()=>{
    const session=await apiFetch<{user:typeof user;localDemo:boolean;restrictedHost?:boolean}>('/api/auth/session');
    setRestricted(!!session.restrictedHost);
    setUser(session.user);
    if(!session.user){location.replace('/organiser/login');return}
    const [evs,teams]=await Promise.all([apiFetch<{events:EventItem[]}>('/api/events'),apiFetch<{organisations:OrgRow[]}>('/api/organisations')]);
    const id=new URLSearchParams(location.search).get('org');
    setOrgs(teams.organisations);
    const managed=new Set(teams.organisations.map(o=>o.id));
    const schedule=evs.events.filter(e=>managed.has(e.organisation_id));
    const next=schedule.find(e=>e.status==='published'&&Date.parse(e.ends_at)>Date.now());
    select(current=>managed.has(current)?current:id&&managed.has(id)?id:next?.organisation_id??teams.organisations[0]?.id??'');
    setEvents(schedule);
    setRefresh(n=>n+1);
    setReady(true);
  },[]);
  useEffect(()=>{void loadAll().catch(()=>setError('Couldn’t load your events. Refresh to try again.'))},[loadAll]);
  useEffect(()=>{
    if(!org)return;
    let active=true;
    setLogo(undefined);setBrandName(org.name);setBrandColor(org.accent_color||'#9EB3F7');setBrandDesc(org.description||'');
    if(view==='Team')apiFetch<{members:OrgMember[]}>('/api/organisations/'+org.id+'/members').then(res=>{if(active)setMembers(res.members)}).catch(()=>{if(active)setError('Couldn’t load your team.')});
    if(view==='Payments')apiFetch<PayoutSummary>('/api/organiser/payouts?orgId='+org.id).then(res=>{if(active)setPayouts(res)}).catch(()=>{if(active)setError('Couldn’t load payments.')});
    return ()=>{active=false};
  },[org,view,refresh]);
  function changeTeam(id:string){
    select(id);setEditingMember(false);setMembers([]);setPayouts(null);setMemberEmail('');setMemberRole('checkin_staff');setDestInvoice('');setEventQuery('');setError(null);setMsg(null);
    window.history.replaceState(null,'','/organiser?org='+id);
  }
  async function handleLogout(){
    try{
      await apiFetch('/api/auth/logout',{method:'POST',body:'{}'});
      clearSessionToken();location.replace('/organiser/login');
    }catch{setError('Sign out failed. Please try again.')}
  }

  async function handlePayout() {
    if(!payouts||payouts.pending||!org)return;
    const amount=formatAssetAmount(payouts.availableBalanceRaw,payouts.primaryAsset);
    if(!window.confirm('Send '+amount+' from '+org.name+' to '+'the supplied wallet invoice'+'?'))return;
    setBusy('payout');
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ fiberPaymentHash: string; amountRaw: string }>('/api/organiser/payouts', {
        method: 'POST',
        body: JSON.stringify(
          { organisationId: org?.id, destinationInvoice: destInvoice.trim() },
        ),
      });
      setMsg(`Paid out ${formatAssetAmount(res.amountRaw, payouts?.primaryAsset)} via Fiber (${shortHash(res.fiberPaymentHash)}).`);
      setDestInvoice('');
      await loadAll();
    } catch {
      setDestInvoice('');
      setError('We couldn’t confirm that payment. Check payout history and your wallet before trying again.');
      await loadAll().catch(()=>setPayouts(null));
    } finally {
      setBusy(null);
    }
  }

  async function handleCloneSeries(slug: string) {
    if(!window.confirm('Publish another session seven days after this event?'))return;
    setBusy(`clone:${slug}`);
    setError(null);
    setMsg(null);
    try {
      const cloned = await apiFetch<{ slug: string; title: string }>(`/api/events/${slug}/clone`, {
        method: 'POST',
        body: JSON.stringify({ shiftDays: 7 }),
      });
      setMsg(`Scheduled next recurring session: ${cloned.title}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveBranding(e: React.FormEvent) {
    e.preventDefault();
    const orgId = org?.id;
    if (!orgId) return;
    setBusy('branding');
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/api/organisations/${orgId}/branding`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: brandName.trim(),logo,
          accentColor: brandColor.trim(),
          description: brandDesc.trim(),
        }),
      });
      setMsg('Organisation branding saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleInviteMember(e: React.FormEvent) {
    e.preventDefault();
    const orgId = org?.id;
    if (!orgId || !memberEmail.trim()) return;
    if(memberEmail.trim().toLowerCase()===user?.email.toLowerCase()){
      setError('Ask another owner to change your access.');return;
    }
    setBusy('invite');
    setError(null);
    try {
      await apiFetch(`/api/organisations/${orgId}/members`, {
        method: 'POST',
        body: JSON.stringify({ email: memberEmail.trim(), role: memberRole }),
      });
      setMsg(`Saved access for ${memberEmail.trim()} · ${roleName[memberRole]}`);
      setEditingMember(false);
      setMemberRole('checkin_staff');
      setMemberEmail('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const list=useMemo(()=>events.filter(e=>e.organisation_id===selected),[events,selected]);
  const filtered=list.filter(e=>(e.title+' '+e.location_or_url+' '+e.asset).toLowerCase().includes(eventQuery.trim().toLowerCase()));
  const upcoming=filtered.filter(e=>e.status==='published'&&Date.parse(e.ends_at)>Date.now());
  const past=filtered.filter(e=>!upcoming.includes(e)).reverse();
  const first=list.find(e=>e.status==='published'&&Date.parse(e.ends_at)>Date.now());
  if(!ready || !user)return <main className="pass-notice">{error?<><p role="alert">{error}</p><button className="pass-link" onClick={()=>location.reload()}>Retry</button></>:<div className="pass-loading" role="status" aria-label="Opening events"/>}</main>;
  function entry(e:EventItem){
    const date=new Date(e.starts_at);
    const link='/organiser/'+e.slug;
    return <article className="bill" key={e.id}>
      <Link className="bill-main" href={link}>
        <time dateTime={e.starts_at}><small>{date.toLocaleDateString('en',{month:'short'})}</small>{date.getDate()}</time>
        <div><h3>{e.title}</h3><p className="hint">{date.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})} · {e.location_or_url||'Venue to come'}</p></div>
        <div className="bill-count"><strong>{e.status==='cancelled'?'Cancelled':e.registered_count+(e.capacity===null?'':' / '+e.capacity)+' reserved'}</strong>
          <p className="hint">{e.is_demo?'Demo · ':''}{e.capacity===null?'Open registration':e.waitlisted_count+' waiting'}</p></div>
        <ArrowUpRight size={24} weight="duotone"/>
      </Link>
      <details><summary>Event tools</summary><div className="host-row">
        <Link className="line" href={link+'?edit=flyer'}>{e.cover_image_url?'Edit flyer':'Add flyer'}</Link>
        <Link className="line" href={link+'/qr'}><QrCode weight="duotone"/>Venue screen</Link>
        <Link className="line" href={link+'/report'}><FileText weight="duotone"/>Report</Link>
        <a className="line" href={API_BASE+'/api/events/'+e.slug+'/export.csv'}><DownloadSimple weight="duotone"/>Guest list</a>
        <button className="line" disabled={!!busy} onClick={()=>handleCloneSeries(e.slug)}><CalendarPlus weight="duotone"/>Repeat next week</button>
      </div></details>
    </article>
  }
  return <main className="host">
    <header className="host-row host-space desk-header">
      <ProfileEditor role="organiser" email={user.email}/>
      <div className="host-row">
        {org&&<select aria-label="Organisation" value={selected} disabled={processing||!!busy} onChange={e=>changeTeam(e.target.value)}>
          {orgs.map(o=><option value={o.id} key={o.id}>{o.name}</option>)}</select>}
        <button className="bare" onClick={handleLogout} aria-label="Sign out" title="Sign out"><SignOut weight="duotone"/></button>
      </div>
    </header>
    <div className="host-row host-space desk-title"><h1>{view==='Events'?'Your events':view}</h1>
      <Link className="ink" href={'/organiser/new'+(org?'?org='+selected:'')}><Plus weight="duotone"/>New event</Link>
    </div>
    <div className="host-tabs">{['Events','Team','Payments'].map((item,i)=>{
      const Icon=[CalendarBlank,UsersThree,Wallet][i]!;
      return <button key={item} aria-pressed={view===item} disabled={processing||!!busy} onClick={()=>{show(item);setMsg(null);setError(null)}}><Icon weight="duotone"/>{item}</button>})}</div>
    {error&&<p role="alert" className="pass-error">{error}</p>}
    {msg&&<p role="status" className="host-note mt-4">{msg}</p>}
    <div key={view+selected} className="host-enter mt-6">
      {view==='Events'?<>
        <section className="desk-feature">
          <div className="desk-copy">
            <p className="serial">{first?Date.parse(first.starts_at)<=Date.now()?'Happening now':'Up next':'Your first step'}</p>
            <h2>{first?.title??'The room is yours.'}</h2>
            <p>{first?formatDateRange(first.starts_at,first.ends_at):'Set a date and choose how guests confirm their place.'}</p>
            <div className="host-row mt-6">
              <Link className="ink" href={first?'/organiser/'+first.slug:'/organiser/new?org='+selected}>{first?'Open live room':'Create an event'}<ArrowRight weight="duotone"/></Link>
              {first&&<Link className="bare" href={'/events/'+first.slug}>Guest view <ArrowUpRight weight="duotone"/></Link>}
            </div>
          </div>
          {first&&artworkUrl(first.cover_image_url)?<img className="desk-flyer" alt={first.title+" flyer"} src={artworkUrl(first.cover_image_url)}/>:<HostArt/>}
          {first&&<div className="desk-stub">
            <b>{first.registered_count}{first.capacity!==null&&<small> / {first.capacity}</small>}</b> seats reserved
            {first.capacity!==null&&<progress max={first.capacity} value={Number(first.registered_count)} aria-label="Reserved seats"/>}
            <span>{first.capacity===null?'No seat limit':first.waitlisted_count+' waiting'}</span>
          </div>}
        </section>
        <div className="host-row host-space mt-10 mb-4"><h2>Schedule</h2>
          <div className="desk-search"><input type="search" aria-label="Search events" placeholder="Search by event or venue" value={eventQuery} onChange={e=>setEventQuery(e.target.value)}/></div></div>
        {upcoming.map(entry)}
        {!upcoming.length&&<p className="hint py-4">{eventQuery?'No upcoming events match that search.':'No upcoming events.'}</p>}
        {!!past.length&&<details><summary>Past and cancelled ({past.length})</summary>{past.map(entry)}</details>}
      </>:!org?<p>Create your first event to set up your organisation.</p>:view==='Team'?
        <div className="host-panels"><div className="host-stack">
          <h2>People at {org.name}</h2>
          <div className="team-list">{members.map(m=>{
            const self=m.email===user.email;
            return <div key={m.id} className="team-person">
              <div><strong>{m.display_name}{self?' (you)':''}</strong><p className="hint">{m.email.endsWith('@wallet.invalid')?'JoyID wallet':m.email}</p></div>
              <span>{roleName[m.role]}</span>
              {org.role==='owner'&&!self&&<button className="bare" aria-label={'Edit access for '+m.email} disabled={!!busy} onClick={()=>{
                setEditingMember(true);setMemberEmail(m.email);setMemberRole(m.role);setError(null);setMsg(null);
                document.getElementById('team-access')?.focus();
              }}><PencilSimple weight="duotone"/></button>}
            </div>
          })}</div>
          {org.role==='owner'?<form className="host-stack" onSubmit={handleInviteMember}>
            <h3>{editingMember?'Change access':'Add a teammate'}</h3>
            <label>Member email<input required type="email" readOnly={editingMember} disabled={!!busy} value={memberEmail} onChange={e=>setMemberEmail(e.target.value)}/></label>
            <label>Access<select id="team-access" disabled={!!busy} value={memberRole} onChange={e=>setMemberRole(e.target.value as OrgMember['role'])}>
              <option value="checkin_staff">Door staff</option><option value="admin">Administrator</option><option value="owner">Owner</option>
            </select></label>
            <p className="hint" aria-live="polite">{memberRole==='checkin_staff'?'Can check guests in. Share a scanner link from the live room.':memberRole==='admin'?'Can manage events, branding and payouts, and view the team.':'Can manage events, payouts and everyone else’s access, including yours.'} Saving access doesn’t send an email.</p>
            <div className="host-row">
              <button className="ink" disabled={!!busy}>{busy==='invite'?'Saving…':'Save team access'}</button>
              {editingMember&&<button type="button" className="line" disabled={!!busy} onClick={()=>{
                setEditingMember(false);setMemberEmail('');setMemberRole('checkin_staff');setError(null);
              }}>Cancel</button>}
            </div>
          </form>:<p className="hint">You can manage events, branding and payouts. Ask an owner to change team access.</p>}
          <Link className="bare" href="/organiser/staff">Open staff scanner <ArrowRight weight="duotone"/></Link>
        </div>
        <form className="host-stack settings-sheet" onSubmit={handleSaveBranding}>
          <h2>Organisation profile</h2>
          <p className="hint">Guests can see your logo, name and description on the event page.</p>
          <ImagePicker kind="logo" value={logo===undefined?org.logo_url:logo} onChange={setLogo} onBusy={setProcessing}/>
          <label>Organisation name<input required maxLength={120} value={brandName} onChange={e=>setBrandName(e.target.value)}/></label>
          <label>About<textarea rows={4} value={brandDesc} onChange={e=>setBrandDesc(e.target.value)}/></label>
          <label className="tick">Accent colour<input type="color" value={brandColor} onChange={e=>setBrandColor(e.target.value)}/>{brandColor}</label>
          <button className="line" disabled={processing||!!busy}>Save organisation</button>
        </form></div>:
        payouts?<div className="host-panels">
          <div className="host-stack settings-sheet">
            <p className="serial">Available · Fiber testnet</p>
            {restricted?<><h2>{formatAssetAmount(payouts.availableBalanceRaw,payouts.primaryAsset)}</h2>
              <p>Payment history is available here. Payouts are disabled on this test site.</p></>:payouts.pending?<div role="status" className="host-stack">
              <h2>Checking your payout</h2>
              <p>We’re waiting for the payment result. Keep the original request and check your wallet before sending another.</p>
              <button className="line" onClick={()=>setRefresh(n=>n+1)}>Refresh history</button>
            </div>:payouts.mixedAssets?<p>Several assets are recorded. Payouts are paused until balances are separated.</p>:payouts.settledTotalRaw==='0' && !payouts.payouts.length?<>
              <h2>No collections yet</h2>
              <p>Deposits held for guests stay out of your balance. Only the host’s collections appear here. Shared deposits are handled in the event room.</p>
            </>:<>
              <h2>{formatAssetAmount(payouts.availableBalanceRaw,payouts.primaryAsset)}</h2>
              <p>Collected {formatAssetAmount(payouts.settledTotalRaw,payouts.primaryAsset)} · Paid out {formatAssetAmount(payouts.paidOutTotalRaw,payouts.primaryAsset)}</p>
              <label>Wallet request for the full amount<textarea maxLength={8192} rows={3} value={destInvoice} onChange={e=>setDestInvoice(e.target.value)}/></label>
              <button className="ink" disabled={!!busy||!destInvoice.trim()||BigInt(payouts.availableBalanceRaw)<=0n} onClick={()=>handlePayout()}>Pay out available balance</button>
            </>}
          </div>
          <div className="host-stack"><h2>Payout history</h2>
            {!payouts.payouts.length&&<p className="hint">No payouts for {org.name} yet.</p>}
            {payouts.payouts.map(p=><div key={p.id}><strong>{formatAssetAmount(p.amount_raw,p.asset)}</strong> · {p.status==='SETTLED'?'Sent':p.status==='FAILED'?'Failed':'Awaiting confirmation'}
              <p className="hint">{formatDateRange(p.created_at)} · {shortHash(p.fiber_payment_hash)}</p></div>)}
          </div>
        </div>:!error&&<p>Loading payments…</p>}
    </div>
  </main>
}
