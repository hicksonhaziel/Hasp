import {expect,it} from 'vitest';
import type {CkbInvoice} from '@hasp/fiber-client';
import {checkDailyLimit,checkDestination} from '../src/payout-batch.js';

const source:CkbInvoice={currency:'Fibt',amount:'0x2',data:{
  timestamp:'0x1',payment_hash:'0x01',attrs:[{udt_script:'0x12'}],
}};
it('requires the requested amount and the original asset',()=>{
  expect(()=>checkDestination(source,source,2n)).not.toThrow();
  expect(()=>checkDestination(source,source,3n)).toThrow(/amount/);
  for(const attrs of [[],[{udt_script:'0x13'}]]){
    expect(()=>checkDestination(source,{...source,data:{...source.data,attrs}},2n)).toThrow(/asset/);
  }
});
it('includes prior reservations and accepts only the configured HUSD budget',()=>{
  expect(()=>checkDailyLimit('3','HUSD',100000000n,200000000n)).not.toThrow();
  expect(()=>checkDailyLimit('3','HUSD',100000001n,200000000n)).toThrow(/limit/);
  expect(()=>checkDailyLimit('3','CKB',0n,1n)).toThrow(/limit/);
  expect(()=>checkDailyLimit('','HUSD',0n,1n)).toThrow(/limit/);
});
