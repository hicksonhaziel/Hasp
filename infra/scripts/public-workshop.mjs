// Publish a distinct public test event without copying private guests or tickets.
import {createPool} from '../../packages/db/dist/index.js';
const pool=createPool(), db=await pool.connect();
try {
  await db.query('BEGIN');
  await db.query('SET LOCAL search_path=hasp_organiser_live');
  const owner=await db.query('SELECT id FROM users WHERE lower(email)=lower($1)',[process.env.RESEND_TEST_RECIPIENT]);
  if(owner.rowCount!==1)throw Error('Need a verified owner');
  const {rows:[source]}=await db.query('SELECT * FROM hasp_phone_preview.events WHERE slug=$1',[process.argv[2]]);
  if(!source||source.asset!=='HUSD'||source.deposit_amount_shannons!=='200000000')throw Error('Check workshop');
  if(!(await db.query('SELECT id FROM events WHERE slug=$1',[source.slug])).rowCount){
    const org=crypto.randomUUID();
    await db.query("INSERT INTO organisations(id,slug,name) VALUES($1,'patch-club-lagos','Patch Club Lagos')",[org]);
    await db.query("INSERT INTO memberships(id,organisation_id,user_id,role) VALUES($1,$2,$3,'owner')",[crypto.randomUUID(),org,owner.rows[0].id]);
    await db.query('INSERT INTO public_artwork SELECT * FROM hasp_phone_preview.public_artwork WHERE digest=$1 ON CONFLICT DO NOTHING',[source.cover_image_url.split('/').pop()]);
    await db.query(`INSERT INTO events(id,organisation_id,slug,title,description,event_type,location_or_url,timezone,cover_image_url,starts_at,ends_at,capacity,mode,deposit_amount_shannons,asset,status,is_demo,cancel_cutoff_hours)
      SELECT $1,$2,slug,title,'Try the full reservation and check-in flow with testnet funds. This is a rehearsal, not an in-person class.',event_type,location_or_url,timezone,cover_image_url,$3::timestamptz,$3::timestamptz+interval '90 minutes',10,'lock_at_rsvp',200000000,'HUSD','published',false,2
      FROM hasp_phone_preview.events WHERE slug=$4`,[crypto.randomUUID(),org,new Date(process.argv[3]),source.slug]);
  }
  await db.query('COMMIT');
}finally{db.release(true);await pool.end()}
