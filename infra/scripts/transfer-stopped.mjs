// Run only after clean shutdown. Do not restart the source after import.
import {execFileSync} from 'node:child_process';
import {createCipheriv,randomBytes,createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
const key=readFileSync(process.env.HOME+'/.local/state/hasp-phone/railway-transfer','utf8').trim();
const names=['hub','organiser','attendee'];
for(const name of names){
  const [state,restart]=execFileSync('docker',['inspect','hasp-fnn-'+name,'--format',
    '{{.State.Status}} {{.HostConfig.RestartPolicy.Name}}'],{encoding:'utf8'}).trim().split(' ');
  if(state!=='exited'||restart!=='no')throw Error('Stop nodes and disable restart first');
}
const archive=execFileSync('docker',['run','--rm','--network=none','--entrypoint','tar',
  ...names.flatMap(n=>['-v',process.cwd()+'/infra/data/'+n+':/source/'+n+':ro']),
  'hasp-fnn:v0.11.0-rc2','--exclude=*/fiber/backups','-czf','-','-C','/source',...names],
  {maxBuffer:96*1024*1024});
const iv=randomBytes(12);
const aes=createCipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv);
const encrypted=Buffer.concat([aes.update(archive),aes.final()]);
const result=await fetch('https://hasp-api-production.up.railway.app/import',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(180000),
  headers:{authorization:'Bearer '+createHmac('sha256',key).update('upload').digest('hex')},
  body:Buffer.concat([iv,aes.getAuthTag(),encrypted])
});
console.log(result.status,encrypted.length);
if(!result.ok||await result.text()!=='Imported')throw Error('Verify volume state before taking any further action');
