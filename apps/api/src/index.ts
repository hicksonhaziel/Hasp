import { createPool, runMigrations } from '@hasp/db';
import { FiberClient, JsonlEvidenceSink } from '@hasp/fiber-client';
import { loadConfig } from './config.js';
import { buildServer } from './server.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl);
await runMigrations(pool);

const evidenceSink = new JsonlEvidenceSink(config.evidenceFilePath);
const hubNode = new FiberClient({
  rpcUrl: config.hubRpcUrl,
  nodeLabel: 'hub',
  evidenceSink,
});
const organiserNode = new FiberClient({
  rpcUrl: config.organiserRpcUrl,
  nodeLabel: 'organiser',
  evidenceSink,
});
const attendeeSandboxNode = new FiberClient({
  rpcUrl: config.attendeeSandboxRpcUrl,
  nodeLabel: 'attendee-sandbox',
  evidenceSink,
});

const { app, service } = await buildServer({
  pool,
  hubNode,
  organiserNode,
  attendeeSandboxNode,
  config,
});

const schedulerTimer = setInterval(() => {
  service.runSchedulerTick().catch((err) => {
    app.log.error({ err }, 'Scheduler tick error');
  });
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
