// Read-only checks of the public deployment. No login, transfer or fixture.
import assert from 'node:assert/strict';
const origin='https://www.hasp.lol';
const checks=[
  ['/api/status',200],
  ['/api/auth/session',200],
  ['/api/profile',401],
  ['/api/admin/liquidity',403],
  ['/api/auth/sandbox-login',403,{method:'POST',headers:{origin}}],
  ['/api/events',403,{method:'POST',headers:{origin:'https://example.invalid'}}],
  ['/trust',200],
  ['/s4-spike',404]
];
await Promise.all(checks.map(async ([path,status,options])=>{
  const r=await fetch(origin+path,{...options,redirect:'error',signal:AbortSignal.timeout(25000)});
  assert.equal(r.status,status,path);
  if(path==='/api/status')assert.equal((await r.json()).status,'operational');
  if(path==='/api/auth/session'){
    assert.match(r.headers.get('cache-control')??'',/no-store/);
    assert.equal((await r.json()).authenticated,false);
  }
  if(path==='/trust')assert.match(r.headers.get('content-security-policy')??'',/frame-ancestors 'none'/);
  console.log(r.status,path);
}));
