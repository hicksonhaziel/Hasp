import assert from 'node:assert/strict';
import {rehearse} from './rehearsal.mjs';

await rehearse(async ({app,pool})=>{
  const login=await app.inject({method:'POST',url:'/api/auth/magic-link',payload:{email:'host@example.com'}});
  const session=await app.inject({method:'POST',url:'/api/auth/verify',payload:{token:login.json().previewToken}});
  assert.equal(session.statusCode,200);
  const headers={'x-hasp-session':session.json().sessionToken};
  // Age only the synthetic identity in this disposable schema.
  const aged=await pool.query("UPDATE user_sessions SET created_at=NOW()-interval '16 minutes'");
  assert.equal(aged.rowCount,1);
  assert.equal((await app.inject({method:'GET',url:'/api/auth/session',headers})).json().authenticated,true);
  for(const url of ['/api/organiser/payouts','/api/events/example/policy-payout']){
    const result=await app.inject({method:'POST',url,headers,payload:{}});
    assert.equal(result.statusCode,401);
    assert.match(result.json().error,/sign in again/);
  }
  console.log('Existing session can browse but must sign in again for either payout.');
});
