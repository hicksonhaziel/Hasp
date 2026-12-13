import {API_BASE} from './api';

export function artworkUrl(path?:string|null){
  if(!path)return '';
  if(/^\/api\/artwork\/[a-f0-9]{64}$/.test(path))return API_BASE+path;
  return /^data:image\/(webp|jpeg|png);base64,/.test(path)?path:'';
}

export async function prepareImage(file:File,kind:'flyer'|'logo'|'photo'){
  if(!['image/jpeg','image/webp','image/png'].includes(file.type))throw Error('Choose a JPG, PNG or WebP file.');
  if(file.size>10*1024*1024)throw Error('Choose an image under 10 MB.');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();
    image.src=url;
    await image.decode().catch(()=>{throw Error('That image couldn’t be opened. Try a different file.')});
    const w=image.naturalWidth,h=image.naturalHeight;
    const side=kind==='flyer'?1920:kind==='photo'?400:600;
    const ratio=Math.min(1,side/(kind==='photo'?Math.min(w,h):Math.max(w,h)));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.min(side,Math.round(w*ratio)));
    canvas.height=Math.max(1,Math.min(side,Math.round(h*ratio)));
    const context=canvas.getContext('2d');
    if(!context)throw Error('This browser couldn’t prepare the file.');
    context.drawImage(image,(canvas.width-w*ratio)/2,(canvas.height-h*ratio)/2,w*ratio,h*ratio);
    for(const quality of [.91,.79,.65]){
      const data=canvas.toDataURL('image/webp',quality);
      if(data.length<=1850000)return data;
    }
    throw Error('That image is too detailed to save. Try a smaller copy.');
  }finally{URL.revokeObjectURL(url)}
}
