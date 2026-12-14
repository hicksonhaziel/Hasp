import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {rehearse} from './rehearsal.mjs';

await rehearse(async ({app,pool,service,config})=>{
  const id=randomUUID();
  await pool.query(`INSERT INTO jobs(id,job_type,run_at,idempotency_key,status,attempts)
    VALUES($1,'reconcile',NOW(),$2,'FAILED',1)`,[id,'reconcile:'+id]);
  const retry=async()=>{
    const result=await app.inject({method:'POST',url:'/api/admin/jobs/'+id+'/retry',
      headers:{'x-hasp-admin-key':config.adminKey},payload:{}});
    assert.equal(result.statusCode,200);
    return result.json().queued;
  };
  assert.equal((await Promise.all([retry(),retry()])).filter(Boolean).length,1);
  await Promise.all([service.runQueuedJobs(),service.runQueuedJobs()]);
  assert.deepEqual((await pool.query('SELECT status,attempts FROM jobs WHERE id=$1',[id])).rows,
    [{status:'DONE',attempts:2}]);
  assert.equal((await pool.query('SELECT id FROM reconciliation_runs')).rowCount,1);
  assert.equal(await retry(),false);
  console.log('One failed job, two retry requests, two workers, one reconciliation.');
});
