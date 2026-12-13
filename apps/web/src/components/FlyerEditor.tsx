'use client';

import {useEffect,useRef,useState} from 'react';
import {ImageSquare} from '@phosphor-icons/react';
import {apiFetch} from '@/lib/api';
import {ImagePicker} from './ImagePicker';

export function FlyerEditor({path,existing,onSave}:{path:string;existing:string|null;onSave:()=>Promise<void>}){
  const modal=useRef<HTMLDialogElement>(null);
  const [photo,setPhoto]=useState<string|null>();
  const [error,setError]=useState('');
  const [processing,setProcessing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState(false);
  useEffect(()=>{
    if(new URLSearchParams(location.search).get('edit')==='flyer')modal.current?.showModal();
  },[]);
  async function save(e:React.FormEvent){
    e.preventDefault();
    if(photo===undefined||busy||processing)return;
    setBusy(true);setError('');
    try{
      await apiFetch(path+'/flyer',{method:'PATCH',body:JSON.stringify({flyer:photo})});
      await onSave();modal.current?.close();setSaved(true);
      setTimeout(()=>setSaved(false),2300);
    }catch{setError('Couldn’t save this flyer. Check your connection and try again.')}
    finally{setBusy(false)}
  }
  return <>
    <button className="line" onClick={()=>{setPhoto(undefined);setError('');modal.current?.showModal()}}>
      <ImageSquare weight="duotone"/>{saved?'Flyer saved':existing?'Edit flyer':'Add flyer'}
    </button>
    <dialog ref={modal} className="host-dialog" onClose={()=>{
      if(new URLSearchParams(location.search).get('edit')==='flyer')history.replaceState(null,'',location.pathname)
    }}>
      <form className="host-stack" onSubmit={save}>
        <h2>{existing?'Edit flyer':'Add a flyer'}</h2>
        <p>Guests will see this on your public invitation and their tickets.</p>
        <ImagePicker kind="flyer" value={photo===undefined?existing:photo} onChange={setPhoto} onBusy={setProcessing}/>
        {error&&<p className="pass-error" role="alert">{error}</p>}
        <div className="host-row"><button type="button" className="line" disabled={busy} onClick={()=>modal.current?.close()}>Cancel</button>
          <button className="ink" disabled={busy||processing||photo===undefined||(!existing&&!photo)}>{busy?'Saving…':photo===null?'Remove flyer':'Save flyer'}</button></div>
      </form>
    </dialog>
  </>
}
