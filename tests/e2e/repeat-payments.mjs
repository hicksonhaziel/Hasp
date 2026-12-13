import {rehearse} from './rehearsal.mjs';

await rehearse(async ({verify})=>{
  const stamp=Date.now();
  for(let i=1;i<=3;i++){
    console.log('HUSD rehearsal',i);
    process.env.HASP_SCENARIO_FILE='husd-'+stamp+'-'+i+'.json';
    await import('./walking-skeleton.mjs?run='+i);
    if(i<3)await verify();
  }
});
