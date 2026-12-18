import {expect,it} from 'vitest';
import {freshDraft,publicationIssue,publicationBody,localInput} from '../src/lib/publication';
const now=Date.parse('2026-12-13T10:00:00Z');
const draft={...freshDraft(now),title:'Music',organisationName:'Vocal',locationOrUrl:'Studio'};
it('preserves the selected local time through the publish request',()=>{
  expect(new Date(localInput(new Date(now))).getTime()).toBe(now);
  expect(publicationBody(draft,'first').startsAtIso).toBe('2026-12-14T10:00:00.000Z');
});
it('validates timing, decimal amounts and policy splits before publication',()=>{
  expect(publicationIssue(draft,2,now)).toBe('');
  for(const patch of [{end:draft.start},{depositCkb:'-1'},{depositCkb:'0.000000001'},{forfeitPolicy:'split',kickbackPct:'90'},{end:localInput(new Date(now+9*86400000))}]){
    expect(publicationIssue({...draft,...patch},2,now)).toBeTruthy();
  }
});
it('removes money settings from a free ticket',()=>{
 const body=publicationBody({...draft,mode:'baseline_off',forfeitPolicy:'split',creditTowardBill:true,experimentEnabled:true},'second');
 expect(body).toMatchObject({depositCkb:'0',forfeitPolicy:'organiser',creditTowardBill:false,experimentEnabled:false});
 expect(body.forfeitSplitJson).toBeUndefined();
});
it('keeps registration open without a limit and preserves the chosen currency',()=>{
  for(const asset of ['HUSD','SUSD','CKB','RUSD']){
    expect(publicationBody({...draft,asset,capacity:''},'test')).toMatchObject({asset,capacity:null});
  }
  expect(publicationBody({...draft,capacity:'25'},'bounded').capacity).toBe(25);
  expect(publicationIssue({...draft,capacity:'0'},0,now)).toBeTruthy();
});
it('reserves time after grace and allows later confirmation for distant events',()=>{
  const end=localInput(new Date(now+7*86400000-40*60000));
  const nearLimit={...draft,end};
  expect(publicationIssue(nearLimit,1,now)).toBe('');
  expect(publicationIssue({...nearLimit,graceMinutes:'31'},1,now)).toContain('Closer');
  const later={...nearLimit,mode:'confirm_to_lock',start:localInput(new Date(Date.parse(end)-3600000))};
  expect(publicationIssue({...later,lockWindowHours:'168'},1,now-60000)).toContain('later');
  expect(publicationIssue(later,1,now-60000)).toBe('');
});
