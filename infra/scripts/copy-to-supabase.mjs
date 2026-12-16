// Run with both APIs stopped. Reads only the two hosted schemas. Never overwrite
// an existing schema. The local volume stays available for rollback.
import {createPool} from '../../packages/db/dist/index.js';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
const target=new URL(process.env.HASP_SUPABASE_URL);
if(!/^([a-z0-9-]+\.)+(pooler\.supabase\.com|supabase\.co)$/.test(target.hostname)||
  (target.port&&target.port!=="5432")||target.searchParams.get('sslmode')!=='verify-full')throw Error('Use a verified TLS session connection on port 5432');
const schemas=['hasp_organiser_live','hasp_phone_preview'];
for(const service of ['hasp-organiser-api','hasp-phone-api']){
  if(execFileSync('systemctl',['--user','show','-p','ActiveState','--value',service],{encoding:'utf8'}).trim()!=='inactive')throw Error('Stop both APIs first');
}
const docker=(...args)=>execFileSync('docker',['exec','hasp-postgres',...args],{encoding:'utf8',maxBuffer:128*1024*1024});
const dump=docker('pg_dump','-U','hasp','-d','hasp','--no-owner','--no-privileges','--column-inserts','--rows-per-insert=100',...schemas.flatMap(s=>['-n',s]));
writeFileSync(join(homedir(),'.local/state/hasp-phone','pre-migration-'+Date.now()+'.sql'),dump,{mode:0o600,flag:'wx'});
const remote=createPool(target.href);
const db=await remote.connect();
try{
  await db.query('BEGIN');
  await db.query(dump.replace(/^\\(?:un)?restrict .*$/gm,'').replace(/^SET transaction_timeout = 0;$/gm,''));
  const tables=await db.query('SELECT schemaname,tablename FROM pg_tables WHERE schemaname=ANY($1)',[schemas]);
  for(const schema of schemas){
    const names=tables.rows.filter(t=>t.schemaname===schema).map(t=>t.tablename);
    if(!names.includes('events')||!names.includes('browser_funding')||!names.every(n=>/^[a-z_0-9]+$/.test(n)))throw Error('Unexpected schema');
    await db.query('REVOKE ALL ON SCHEMA '+schema+' FROM PUBLIC,anon,authenticated');
    const counts=names.sort().map(n=>'SELECT count(*) FROM '+schema+'.'+n).join(' UNION ALL ');
    const before=docker('psql','-U','hasp','-d','hasp','-Atc',counts).trim();
    const after=(await db.query(counts)).rows.map(row=>row.count).join('\n');
    if(before!==after)throw Error('Counts differ');
    await db.query(names.map(n=>'ALTER TABLE '+schema+'.'+n+' ENABLE ROW LEVEL SECURITY').join(';'));
    const role=schema==='hasp_organiser_live'?'hasp_live':'hasp_preview';
    await db.query('ALTER SCHEMA '+schema+' OWNER TO '+role);
    await db.query(names.map(n=>'ALTER TABLE '+schema+'.'+n+' OWNER TO '+role).join(';'));
    console.log(schema,names.length,'tables checked');
  }
  await db.query('COMMIT');
}catch(error){
  await db.query('ROLLBACK');
  console.error('Migration rolled back',error.code??'verification failed',error.message.slice(0,100));
  process.exitCode=1;
}finally{db.release(true);await remote.end()}
