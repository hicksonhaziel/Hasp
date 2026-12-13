import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool, runMigrations } from '../../packages/db/dist/index.js';
import { FiberClient, JsonlEvidenceSink } from '../../packages/fiber-client/dist/index.js';
import { buildServer } from '../../apps/api/dist/server.js';
import { loadConfig } from '../../apps/api/dist/config.js';
import { runReconciliation } from '../../apps/api/dist/operations-service.js';

// Run synthetic events in a new, local schema. Never reset an existing workspace.
export async function rehearse(run) {
  const config = {...loadConfig(), enableSandbox:true, enableSandboxAuth:true, devRoutes:true,
    enableRefundFallback:false, adminKey:randomUUID(), webhookSecret:undefined,
    smtpUrl:undefined, telegramBotToken:undefined, opsAlertWebhookUrl:undefined};
  const schema = 'hasp_test_rehearsal_'+randomUUID().replaceAll('-','');
  for(const url of [config.databaseUrl, config.hubRpcUrl, config.organiserRpcUrl, config.attendeeSandboxRpcUrl]){
    assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname),'Requires a local rehearsal stack');
  }
  process.env.PGOPTIONS='-c search_path='+schema;
  const pool=createPool(config.databaseUrl);
  const evidenceSink=new JsonlEvidenceSink('evidence/raw/rehearsal-rpc.jsonl');
  const node=(nodeLabel,rpcUrl)=>new FiberClient({nodeLabel,rpcUrl,evidenceSink});
  const organiserNode=node('organiser',config.organiserRpcUrl);
  const deps={pool,config,organiserNode,hubNode:node('hub',config.hubRpcUrl),
    attendeeSandboxNode:node('attendee-sandbox',config.attendeeSandboxRpcUrl)};
  const {app,service}=await buildServer(deps);
  try {
    await pool.query('CREATE SCHEMA '+schema);
    assert.equal((await pool.query('SELECT current_schema() AS name')).rows[0].name,schema);
    await runMigrations(pool);
    process.env.API_BASE=await app.listen({host:'127.0.0.1',port:0});
    process.env.HASP_SCENARIO_ASSET='HUSD';
    const verify=async()=>{
      const {checkedCommitments,driftCount}=await runReconciliation(pool,organiserNode);
      const {rowCount}=await pool.query("SELECT id FROM commitments WHERE state IN ('LOCKED','LOCK_PENDING','NO_SHOW','RELEASING','SETTLING','CHECKED_IN','CANCELLED_EARLY')");
      console.log({checkedCommitments,driftCount,unresolved:rowCount});
      assert.equal(driftCount,0);
      assert.equal(rowCount,0);
    };
    await run({...deps,app,service,schema,verify});
    await verify();
  } finally {
    try {
      const open=await pool.query(`SELECT DISTINCT r.event_id FROM registrations r JOIN commitments c ON c.registration_id=r.id
        WHERE c.state IN ('LOCKED','LOCK_PENDING','NO_SHOW','RELEASING')`);
      for(const row of open.rows) {
        const outcome=await service.cancelEventAndReleaseAll(row.event_id,{kind:'system',id:'rehearsal-cleanup'});
        assert.equal(outcome.failedCount,0,'Check rehearsal releases');
      }
    } finally {await app.close();await pool.end()}
  }
}
