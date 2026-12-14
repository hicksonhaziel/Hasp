import {expect,it} from 'vitest';
import type {CkbInvoice} from '@hasp/fiber-client';
import {checkDestination} from '../src/payout-batch.js';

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
