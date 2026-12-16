import {expect,it} from 'vitest';
import {getUdtScriptForAsset,parseAssetAmount,formatAssetAmount} from '../src/udt.js';

it('uses distinct testnet scripts and only permits native CKB without one',()=>{
  const scripts=['SUSD','HUSD','RUSD'].map(a=>getUdtScriptForAsset(a)!.args);
  expect(new Set(scripts).size).toBe(3);
  expect(getUdtScriptForAsset('CKB')).toBeUndefined();
  expect(()=>getUdtScriptForAsset('USD')).toThrow();
  expect(formatAssetAmount(parseAssetAmount('0.00000001','SUSD'),'SUSD')).toBe('0.00000001 SUSD');
});
