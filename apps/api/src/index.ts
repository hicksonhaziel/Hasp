import { deploymentIssues } from "./deployment.js";
import { createPool, runMigrations } from '@hasp/db';
import { FiberClient, JsonlEvidenceSink } from '@hasp/fiber-client';
import { loadConfig } from './config.js';
import { buildServer } from './server.js';

const config = loadConfig();
if (process.env.HASP_HOSTED === "true") {
  const issues = deploymentIssues(process.env);
  if (issues.length) throw new Error(issues.join("\n"));
}
const pool = createPool(config.databaseUrl);
await runMigrations(pool);

const evidenceSink = new JsonlEvidenceSink(config.evidenceFilePath);
const hubNode = new FiberClient({
  rpcUrl: config.hubRpcUrl,
  nodeLabel: 'hub',
  authToken: process.env.FIBER_HUB_AUTH_TOKEN?.trim() || undefined,
  evidenceSink,
});
const organiserNode = new FiberClient({
  rpcUrl: config.organiserRpcUrl,
  nodeLabel: 'organiser',
  authToken: process.env.FIBER_ORGANISER_AUTH_TOKEN?.trim() || undefined,
  evidenceSink,
});
const attendeeSandboxNode = new FiberClient({
  rpcUrl: config.attendeeSandboxRpcUrl,
  nodeLabel: 'attendee-sandbox',
  authToken: process.env.FIBER_ATTENDEE_AUTH_TOKEN?.trim() || undefined,
  evidenceSink,
});

const { app, service } = await buildServer({
  pool,
  hubNode,
  organiserNode,
  attendeeSandboxNode,
  config,
});

let ticking=false;
const schedulerTimer = setInterval(() => {
  if(ticking)return;
  ticking=true;
  service.runSchedulerTick().catch((err) => {
    app.log.error({ err }, 'Scheduler tick error');
  }).finally(()=>{ticking=false});
}, 2000);

const shutdown = async () => {
  clearInterval(schedulerTimer);
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

const address = await app.listen({ port: config.port, host: config.host });
process.send?.(address);
