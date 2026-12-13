'use client';

import {useRef,useState} from 'react';
import {ImageSquare,UploadSimple,Trash} from '@phosphor-icons/react';
import {artworkUrl,prepareImage} from '@/lib/artwork';

export function ImagePicker({kind,value,onChange,onBusy}:{kind:'flyer'|'photo'|'logo';value?:string|null;
  onChange:(next:string|null)=>void;onBusy:(busy:boolean)=>void}){
  const [error,setError]=useState('');
  const [working,setWorking]=useState(false);
  const [over,drag]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const src=artworkUrl(value);
  const title=kind==='flyer'?'Event flyer':kind==='logo'?'Organisation logo':'Profile photo';
  async function choose(file?:File){
    if(!file||working||input.current?.matches(':disabled'))return;
    setWorking(true);onBusy(true);setError('');
    try{onChange(await prepareImage(file,kind))}
    catch(e){setError(e instanceof Error?e.message:'Choose another image.')}
    finally{setWorking(false);onBusy(false)}
  }
  return <div className="image-picker">
    <strong>{title}</strong>
    <div className="drop-image" data-over={over} data-kind={kind}
      onDragOver={ev=>{ev.preventDefault();drag(true)}} onDragLeave={()=>drag(false)}
      onDrop={ev=>{ev.preventDefault();drag(false);void choose(ev.dataTransfer.files[0])}}>
      <input ref={input} hidden type="file" aria-label={title} accept="image/png,image/jpeg,image/webp"
        onChange={e=>{void choose(e.target.files?.[0]);e.target.value=''}}/>
      <button type="button" disabled={working} className="pick-image" onClick={()=>input.current?.click()}>
        {src?<img src={src} alt={title+' preview'}/>:<ImageSquare size={46} weight="duotone"/>}
        <span><span><UploadSimple weight="duotone"/>{working?'Preparing…':src?'Replace image':'Choose image'}</span>
          <small>JPG, PNG or WebP · Up to 10 MB</small></span>
      </button>
      {src&&<button type="button" className="bare" aria-label={'Remove '+title.toLowerCase()} disabled={working}
        onClick={()=>{setError('');onChange(null)}}><Trash weight="duotone"/></button>}
    </div>
    {error&&<p role="alert" className="pass-error">{error}</p>}
  </div>
}
