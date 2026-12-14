'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';

export default function Pair(){
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const token=location.hash.slice(1);
    history.replaceState(null,'','/pair');
    if(!token){setFailed(true);return}
    fetch('/api/pair',{method:'POST',body:token,cache:'no-store'}).then(async res=>{
      if(!res.ok)throw Error();
      const {slug}=await res.json();
      location.replace('/events/'+encodeURIComponent(slug));
    }).catch(()=>setFailed(true));
  },[]);
  return <main className="pass-notice">{failed?<><h1 className="pass-title">Scan the invitation again</h1>
    <p>This test link is unavailable. Ask the host to open the latest QR.</p>
    <Link className="pass-link" href="/">Explore events</Link></>:<div className="pass-loading" role="status" aria-label="Opening your invitation"/>}</main>
}
