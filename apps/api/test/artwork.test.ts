import {expect,it} from 'vitest';
import sharp from 'sharp';
import {picture} from '../src/artwork.js';
it('preserves a portrait flyer, strips metadata and crops only the avatar',async()=>{
 const file=await sharp({create:{width:600,height:900,channels:3,background:'#d7b2ff'}}).withMetadata().png().toBuffer();
 const data='data:image/png;base64,'+file.toString('base64');
 const flyer=await sharp(await picture(data,'flyer')).metadata();
 expect(flyer).toMatchObject({format:'webp',width:600,height:900});
 expect(flyer.exif).toBeUndefined();
 expect(await sharp(await picture(data,'photo')).metadata()).toMatchObject({width:400,height:400});
});
it('rejects unreadable input and distinguishes removal from no change',async()=>{
 await expect(picture('data:image/jpeg;base64,AAAA','logo')).rejects.toThrow();
 expect(await picture(undefined,'photo')).toBeUndefined();
 expect(await picture(null,'photo')).toBeNull();
});
