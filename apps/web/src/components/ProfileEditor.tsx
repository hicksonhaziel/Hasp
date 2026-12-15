'use client';

import {useEffect,useRef,useState} from 'react';
import {WalletButton} from './Identity';
import {PencilSimple} from '@phosphor-icons/react';
import {apiFetch} from '@/lib/api';
import {HaspAvatar} from './HaspAvatar';
import {ImagePicker} from './ImagePicker';

type Role='organiser'|'attendee';
type Profile={displayName:string;photo:string|null};
type Session={walletLinked?:boolean;user?:{email:string;displayName:string};localDemo:boolean};
export function deviceProfile(role:Role):Profile|null{
  try{return JSON.parse(localStorage.getItem('hasp:local-profile:'+role)||'null')}catch{return null}
}
function useProfile(role:Role){
  const [info,setInfo]=useState<{profile:Profile;device:boolean;walletLinked?:boolean}>();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let current=true;
    async function load(){
      try{
        const {user,localDemo,walletLinked}=await apiFetch<Session>('/api/auth/session');
        const device=localDemo&&(!user||user.email==='organiser@hasp.local');
        if(!user&&!device){if(current)setInfo(undefined);return}
        const profile=device?(deviceProfile(role)??{displayName:role==='organiser'?user?.displayName||'Demo organiser':'',photo:null}):
          await apiFetch<Profile>('/api/profile');
        if(current){setInfo({profile,device,walletLinked});setFailed(false)}
      }catch{if(current)setFailed(true)}
    }
    void load();
    window.addEventListener('hasp-profile',load);
    return ()=>{current=false;window.removeEventListener('hasp-profile',load)};
  },[role]);
  return {info,failed};
}

export function AccountAvatar(){
  const {info}=useProfile('attendee');
  const photo=info?.profile.photo;
  return photo?<img className="account-photo" src={photo} width={32} height={32} alt="My tickets"/>:<HaspAvatar role="attendee" size={32} alt="My tickets"/>;
}

export function ProfileEditor({role,email}:{role:Role;email?:string}){
  const {info,failed}=useProfile(role);
  const dialog=useRef<HTMLDialogElement>(null);
  const [name,setName]=useState('');
  const [photo,setPhoto]=useState<string|null>();
  const [busy,setBusy]=useState(false);
  const [processing,setProcessing]=useState(false);
  const [error,setError]=useState('');
  const [saved,setSaved]=useState(false);
  if(failed)return <button className="pass-link" onClick={()=>window.dispatchEvent(new Event('hasp-profile'))}>Retry profile</button>;
  if(!info)return null;
  const {profile,device}=info;
  const host=role==='organiser';
  async function save(e:React.FormEvent){
    e.preventDefault();
    if(processing||busy||!name.trim())return;
    setBusy(true);setError('');
    try{
      if(device)localStorage.setItem('hasp:local-profile:'+role,JSON.stringify({displayName:name.trim(),photo:photo===undefined?profile.photo:photo}));
      else await apiFetch('/api/profile',{method:'PUT',body:JSON.stringify({displayName:name.trim(),photo})});
      window.dispatchEvent(new Event('hasp-profile'));
      dialog.current?.close();setSaved(true);
    }catch{setError('Couldn’t save your profile. Check your connection or browser storage.')}
    finally{setBusy(false)}
  }
  return <div className="profile-entry">
    <button className="profile-open" type="button" onClick={()=>{setError('');setPhoto(undefined);setName(profile.displayName);setSaved(false);dialog.current?.showModal()}}>
      {profile.photo?<img className="account-photo" width={52} height={52} src={profile.photo} alt="Profile"/>:<HaspAvatar role={role} size={52}/>}
      <span><strong>{profile.displayName||'Attendee profile'}</strong>
        <small>{device?(host?'Shared demo · Fiber testnet':'Local guest · This browser'):email?.endsWith('@wallet.invalid')?'JoyID wallet':email||'My account'}</small>
        <span><PencilSimple weight="duotone"/>Edit profile</span>
      </span>
    </button>
    {saved&&<small role="status">Saved</small>}
    <dialog ref={dialog} className="host host-dialog profile-modal">
      <form className="host-stack" onSubmit={save}>
        <h2>{host?'Organiser profile':'Attendee profile'}</h2>
        <p className="hint">{device?'Demo changes stay in this browser. Use sample details.':'Your name and photo belong to the same Hasp account for hosting and attending. Your photo is private.'}</p>
        <ImagePicker kind="photo" value={photo===undefined?profile.photo:photo} onChange={setPhoto} onBusy={setProcessing}/>
        <label>Display name<input value={name} required autoComplete="name" maxLength={80} onChange={e=>setName(e.target.value)}/></label>
        <p className="hint">{host?'Edit the public organisation name and logo under Team.':'Changes won’t rename existing tickets.'}</p>
        {host&&!device&&<div className="auth-options">
          {info.walletLinked?<p>CKB wallet linked · JoyID</p>:<>
            <WalletButton link onDone={()=>window.dispatchEvent(new Event('hasp-profile'))}/>
            <p className="hint">Link a wallet for sign-in only. Your payout destination stays the same.</p>
          </>}
        </div>}
        {error&&<p role="alert"  className="pass-error">{error}</p>}
        <div className="host-row"><button type="button" className="line" disabled={busy} onClick={()=>dialog.current?.close()}>Cancel</button>
          <button className="ink" disabled={processing||busy||!name.trim()}>{busy?'Saving…':'Save profile'}</button></div>
      </form>
    </dialog>
  </div>
}
