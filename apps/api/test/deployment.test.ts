import {it,expect} from 'vitest';
import {randomBytes} from 'node:crypto';
import {deploymentIssues} from '../src/deployment.js';

function fixture(){
  return {
    HASP_PAYOUT_LIMIT_HUSD:'10',HASP_HOSTED:'true',NODE_ENV:'production',PUBLIC_WEB_URL:'https://events.example.invalid',NEXT_PUBLIC_API_URL:'https://api.example.invalid',
    DATABASE_URL:'postgresql://db/hasp',FIBER_HUB_RPC_URL:'http://hub:8227',FIBER_ORGANISER_RPC_URL:'http://host:8327',
    FIBER_ATTENDEE_RPC_URL:'http://payer:8427',HASP_PREIMAGE_KEY_HEX:randomBytes(32).toString('hex'),
    HASP_SESSION_SECRET:randomBytes(32).toString('hex'),HASP_CHECKIN_HMAC_SECRET:randomBytes(32).toString('hex'),
    SMTP_URL:'smtps://mail.example.invalid',SMTP_FROM:'events@example.invalid',HASP_EVIDENCE_DIR:'/data/evidence',
  };
}

it('checks hosted configuration without opening a connection',()=>{
  expect(deploymentIssues(fixture())).toEqual([]);
});
it('reports configuration names without including values',()=>{
  const env={...fixture(),ENABLE_DEV_ROUTES:'true',SMTP_URL:'',PUBLIC_WEB_URL:'http://localhost:3000'};
  const result=deploymentIssues(env).join(' ');
  expect(result).toContain('ENABLE_DEV_ROUTES');
  expect(result).toContain('SMTP_URL');
  expect(result).toContain('PUBLIC_WEB_URL');
  expect(result).not.toContain(env.HASP_SESSION_SECRET);
  expect(result).not.toContain(env.PUBLIC_WEB_URL);
});

it('requires startup checks and independent persistent keys',()=>{
  const env=fixture();
  env.HASP_HOSTED='false';
  env.HASP_SESSION_SECRET=env.HASP_PREIMAGE_KEY_HEX;
  const errors=deploymentIssues(env).join(' ');
  expect(errors).toContain('HASP_HOSTED');
  expect(errors).toContain('separate secrets');
});
