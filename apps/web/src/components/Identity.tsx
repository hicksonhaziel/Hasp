'use client';
import {useEffect,useRef,useState} from 'react';
import {authWithPopup,openPopup} from '@joyid/common';
import {GoogleLogo,Wallet} from '@phosphor-icons/react';
import {useTheme} from './ThemeProvider';
import {apiFetch} from '@/lib/api';

function post<T>(action:string,data:object){
  return apiFetch<T>('/api/auth/identity/'+action,{method:'POST',body:JSON.stringify(data)});
}

export function WalletButton({link=false,onDone}:{link?:boolean;onDone:()=>void}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function start(){
    if(busy)return;
    const popup=openPopup();
    if(!popup){setError('Allow pop-ups for Hasp and try again.');return}
    setBusy(true);setError('');
    try{
      const provider='joyid';
      const {challenge}=await post<{challenge:string}>('challenge',{provider,link});
      const proof=await authWithPopup({
        name:'Hasp',logo:location.origin+'/icon-192.png',requestNetwork:'nervos',
        joyidAppURL:'https://app.joy.id',redirectURL:location.origin+location.pathname,challenge,
      },{popup,timeoutInSeconds:240});
      if(!proof.signature)throw Error('Missing signature');
      await post('complete',{provider,link,proof});
      onDone();
    }catch(e){
      setError(e instanceof Error&&/^(Sign in again|Could not link)/.test(e.message)?e.message:
        'Wallet verification didn’t finish. Reopen JoyID and approve the sign-in message.');
    }finally{popup.close();setBusy(false)}
  }
  return <><button type="button" disabled={busy} onClick={start}><Wallet weight="duotone"/>
    {busy?'Waiting for approval…':link?'Link CKB wallet':'Connect CKB wallet'} <small>JoyID</small></button>
    {error&&<p className="pass-error" role="alert">{error}</p>}</>;
}

type GoogleId={
  initialize:(options:{client_id:string;nonce:string;callback:(r:{credential:string})=>void})=>void;
  renderButton:(node:HTMLElement,options:Record<string,unknown>)=>void;
};
export function GoogleButton({clientId,onDone}:{clientId?:string;onDone:(user:{email:string;displayName:string})=>void}){
  const {mode}=useTheme();
  const mount=useRef<HTMLDivElement>(null);
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  const complete=useRef(onDone);
  complete.current=onDone;
  useEffect(()=>{
    if(!clientId)return;
    let live=true;
    const script=document.createElement('script');
    const provider='google';
    async function render(){
      try{
        const {challenge}=await post<{challenge:string}>('challenge',{provider});
        if(!live||!mount.current)return;
        const sdk=(window as unknown as Window & {google:{accounts:{id:GoogleId}}}).google.accounts.id;
        sdk.initialize({client_id:clientId!,nonce:challenge,callback:async({credential})=>{
          if(!live)return;
          try{
            const {user}=await post<{user:{email:string;displayName:string}}>('complete',{provider,proof:credential});
            if(live)complete.current(user);
          }
          catch{if(live)setError(true)}
        }});
        sdk.renderButton(mount.current,{type:'standard',theme:mode==='dark'?'filled_black':'outline',shape:'pill',logo_alignment:'center',size:'large',text:'continue_with',width:Math.min(mount.current.clientWidth,400)});
      }catch{if(live)setError(true)}
    }
    script.src='https://accounts.google.com/gsi/client';
    script.onload=()=>void render();
    script.onerror=()=>setError(true);
    document.head.append(script);
    const node=mount.current;
    return ()=>{live=false;script.remove();node?.replaceChildren()};
  },[clientId,retry,mode]);
  if(!clientId)return <button type="button" disabled><GoogleLogo weight="duotone"/>Continue with Google <small>Unavailable</small></button>;
  return <><div ref={mount} className="google-seat" hidden={error}/>
    {error&&<button type="button" onClick={()=>{setError(false);setRetry(n=>n+1)}}>Retry Google sign-in</button>}</>;
}
