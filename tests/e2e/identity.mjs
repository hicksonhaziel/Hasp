import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {rehearse} from './rehearsal.mjs';
import {challengeFor,consume,finishIdentity} from '../../apps/api/dist/identity.js';

// Exercise persistence after the provider verification boundary, with synthetic account IDs.
await rehearse(async({pool,config})=>{
  const args=[pool,config.authSessionSecret,'joyid',config.publicWebUrl];
  const start=await challengeFor(...args);
  const claims=await Promise.allSettled([consume(...args,start.cookie),consume(...args,start.cookie)]);
  assert.equal(claims.filter(r=>r.status==='fulfilled'&&r.value===start.challenge).length,1);
  const email='owner@example.invalid',id=randomUUID();
  await pool.query('INSERT INTO users(id,email) VALUES($1,$2)',[id,email]);
  const login=await finishIdentity(pool,{provider:'google',email,subject:randomUUID(),name:'Host'},args[1]);
  assert.equal(login.user.id,id);
  const wallet={provider:'joyid',subject:randomUUID(),name:'Wallet'};
  assert.equal(await finishIdentity(pool,wallet,args[1],id),null);
  assert.equal((await finishIdentity(pool,wallet,args[1])).user.id,id);
  const other=await finishIdentity(pool,{...wallet,subject:randomUUID()},args[1]);
  await assert.rejects(finishIdentity(pool,wallet,args[1],other.user.id));
  assert.equal((await pool.query('SELECT * FROM memberships')).rowCount,0);
  console.log('Single-use challenge, shared account, wallet ownership and no new roles passed.');
});
