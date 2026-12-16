import {createServer} from 'node:http';
import {createDecipheriv,createHmac} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync,renameSync,rmSync,statSync} from 'node:fs';

// No upload listener exists once a volume has been initialized. Decrypt
// only a bounded, authenticated archive from the stopped source nodes.
export async function receive(checks) {
  const {TRANSFER_KEY:key,TRANSFER_EXPIRES:expiry}=process.env;
  if(!/^[a-f0-9]{64}$/.test(key)||!(Number(expiry)>Date.now()))throw Error('Missing initialized volume');
  const auth='Bearer '+createHmac('sha256',key).update('upload').digest('hex');
  let busy=false;
  await new Promise((resolve,reject)=>{
    const server=createServer(async(req,res)=>{
      if(req.method==='GET'&&req.url==='/health')return res.end(JSON.stringify({...checks,waiting:true}));
      if(busy||Date.now()>=Number(expiry)||req.method!=='POST'||req.url!=='/import'||
         req.headers.authorization!==auth)return res.writeHead(404).end();
      busy=true;
      try{
        const chunks=[];
        let size=0;
        for await(const chunk of req){
          if((size+=chunk.length)>96*1024*1024)throw Error();
          chunks.push(chunk);
        }
        const data=Buffer.concat(chunks);
        const aes=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),data.subarray(0,12));
        aes.setAuthTag(data.subarray(12,28));
        const archive=Buffer.concat([aes.update(data.subarray(28)),aes.final()]);
        const tmp='/data/.incoming';
        rmSync(tmp,{recursive:true,force:true});
        mkdirSync(tmp);
        execFileSync('tar',['-xzf','-','--no-same-owner','-C',tmp],{input:archive});
        for(const label of ['hub','organiser','attendee']){
          for(const name of ['ckb/key','fiber/sk','fiber/store/CURRENT']){
            if(!statSync(tmp+'/'+label+'/'+name).size)throw Error();
          }
        }
        renameSync(tmp,'/data/nodes');
        res.setHeader('Connection','close');
        res.end('Imported');
        server.close(resolve);
      }catch{
        busy=false;
        res.writeHead(400).end();
      }
    }).once('error',reject).listen(8080,'0.0.0.0');
  });
}
