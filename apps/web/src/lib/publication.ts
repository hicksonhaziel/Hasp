export function localInput(date:Date){
  return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export function freshDraft(now=Date.now()){
  const start=Math.ceil((now+24*3600000)/1800000)*1800000;
  return {
    flyer:null as string|null,title:'', description:'', organisationId:'', organisationName:'', locationOrUrl:'', eventType:'workshop',
    start:localInput(new Date(start)),end:localInput(new Date(start+7200000)),capacity:'',demo:false,
    mode:'lock_at_rsvp',asset:'HUSD',depositCkb:'2',lockWindowHours:'48',cancelCutoffHours:'2',
    graceMinutes:'30',forfeitPolicy:'organiser',organiserPct:'50',kickbackPct:'30',donationPct:'20',
    donationDestination:'',waiverMinShows:'',recurrenceRule:'none',shardChannelCount:'1',
    creditTowardBill:false,experimentEnabled:false,
  };
}
export type Draft=ReturnType<typeof freshDraft>;
export function publicationIssue(d:Draft,step:number,now=Date.now()){
  const start=Date.parse(d.start), end=Date.parse(d.end);
  if(d.capacity.trim()&&(!/^\d+$/.test(d.capacity)||Number(d.capacity)<1||Number(d.capacity)>10000))return 'Choose 1 to 10,000 seats or leave the limit empty.';
  if(!d.title.trim()||!d.locationOrUrl.trim()||!d.organisationName.trim())return 'Add an event name, host and location.';
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<=now||end<=start)return 'Choose a future start and an end after it.';
  if(d.eventType==='online'&&!/^https?:\/\/[^\s/]+/i.test(d.locationOrUrl.trim()))return 'Enter a meeting link starting with https:// or http://.';
  if(step===0||d.mode==='baseline_off')return '';
  if(!/^\d{1,10}(\.\d{1,8})?$/.test(d.depositCkb)||Number(d.depositCkb)<=0)return 'Enter a positive deposit with up to eight decimal places.';
  // Match the engine's five-minute settlement window and five-minute safety margin.
  const firstLock=d.mode==='lock_at_rsvp'?now:Math.max(now,start-Number(d.lockWindowHours)*3600000);
  if(end+(Number(d.graceMinutes)+10)*60000-firstLock>7*86400000){
    return d.mode==='lock_at_rsvp'
      ? 'Choose Closer to the event. The seven-day hold must cover check-in plus ten minutes for settlement and safety.'
      : 'Ask for confirmation later or shorten the event. Allow seven days at most through check-in plus ten minutes.';
  }
  if(d.forfeitPolicy==='split'&&Number(d.organiserPct)+Number(d.kickbackPct)+Number(d.donationPct)!==100)return 'The shares must add up to 100%.';
  return '';
}
export function publicationBody(d:Draft,requestId:string){
  const free=d.mode==='baseline_off';
  const split=!free&&d.forfeitPolicy==='split';
  return {
    requestId,flyer:d.flyer??undefined,title:d.title.trim(),description:d.description.trim(),organisationName:d.organisationName.trim(),
    organisationId:d.organisationId||undefined,locationOrUrl:d.locationOrUrl.trim(),demo:d.demo,eventType:d.eventType,
    timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',startsAtIso:new Date(d.start).toISOString(),
    endsAtIso:new Date(d.end).toISOString(),capacity:d.capacity.trim()?Number(d.capacity):null,mode:d.mode,asset:d.asset,
    depositCkb:free?'0':d.depositCkb,lockWindowHours:Number(d.lockWindowHours)||48,
    graceMinutes:Number(d.graceMinutes),cancelCutoffHours:free?0:Number(d.cancelCutoffHours),
    forfeitPolicy:free?'organiser':d.forfeitPolicy,
    forfeitSplitJson:split?{organiserPct:Number(d.organiserPct),donationPct:Number(d.donationPct),kickbackPct:Number(d.kickbackPct)}:undefined,
    donationDestination:!free&&(split||d.forfeitPolicy==='donation')?d.donationDestination.trim():'',
    waiverMinShows:!free&&d.waiverMinShows?Number(d.waiverMinShows):null,recurrenceRule:d.recurrenceRule,
    shardChannelCount:free?1:Number(d.shardChannelCount),creditTowardBill:!free&&d.creditTowardBill,
    experimentEnabled:!free&&d.experimentEnabled,
  }
}
