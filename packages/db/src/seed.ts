import { createPool, runMigrations, seedDemoData } from './index.js';

async function seed() {
  const pool = createPool();
  try {
    await runMigrations(pool);
    const res = await seedDemoData(pool);
    console.log(`Seed complete: event=${res.eventSlug} owner=${res.ownerEmail}`);
  } finally {
    await pool.end();
  }
}

await seed();
