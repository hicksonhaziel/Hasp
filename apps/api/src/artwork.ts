import {createHash} from 'node:crypto';
import sharp from 'sharp';
import type {DbPool} from '@hasp/db';

export const imageLimit = {bodyLimit: 2 * 1024 * 1024};

export async function picture(value:unknown,kind:'flyer'|'logo'|'photo'){
  if(value===undefined||value===null)return value;
  try{
    if(typeof value!=='string'||value.length>1900000)throw Error();
    const prefix=/^data:image\/(jpeg|png|webp);base64,/.exec(value);
    if(!prefix)throw Error();
    const bytes=Buffer.from(value.slice(prefix[0].length),'base64');
    const image=sharp(bytes,{limitInputPixels:16_000_000,failOn:'error'});
    const meta=await image.metadata();
    if(!['jpeg','png','webp'].includes(meta.format??'')||meta.format!==prefix[1]||(meta.pages??1)>1)throw Error();
    const side=kind==='flyer'?1920:kind==='logo'?600:400;
    return await image.rotate().resize(side,side,{fit:kind==='photo'?'cover':'inside',withoutEnlargement:kind!=='photo'})
      .webp({quality:88}).toBuffer();
  }catch{
    throw Object.assign(new Error('Choose a still JPG, PNG or WebP image.'),{statusCode:400});
  }
}

export async function storeArtwork(db:Pick<DbPool,'query'>,data:Buffer|null|undefined){
  if(!data)return data;
  const digest=createHash('sha256').update(data).digest('hex');
  await db.query('INSERT INTO public_artwork(digest,webp) VALUES ($1,$2) ON CONFLICT DO NOTHING',[digest,data]);
  return '/api/artwork/'+digest;
}
