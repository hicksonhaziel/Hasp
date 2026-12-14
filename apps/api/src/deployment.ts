// A local configuration check. Never include configured values in output.
export function deploymentIssues(env:NodeJS.ProcessEnv):string[] {
  const issues:string[]=[];
  function address(key:string,protocols:string[]){
    try {
      const value=new URL(env[key]??'');
      if(!protocols.includes(value.protocol)||!value.hostname)throw new Error();
      return value;
    }catch{
      issues.push(key+' needs a valid '+protocols.join(' or ')+' URL');
      return null;
    }
  }
  if(env.HASP_HOSTED!=='true')issues.push('HASP_HOSTED must be true for startup checks');
  if(env.NODE_ENV!=='production')issues.push('NODE_ENV must be production');
  for(const key of ['ENABLE_DEV_ROUTES','ENABLE_SANDBOX_AUTH','ENABLE_SANDBOX','ENABLE_REFUND_FALLBACK']){
    if(env[key] && env[key]!=='false')issues.push(key+' must be off for the hosted build');
  }
  const web=address('PUBLIC_WEB_URL',['https:']);
  const api=address('NEXT_PUBLIC_API_URL',['https:']);
  for(const [key,url] of [['PUBLIC_WEB_URL',web],['NEXT_PUBLIC_API_URL',api]] as const){
    if(!url)continue;
    if(url.origin!==env[key]||['localhost','127.0.0.1','[::1]'].includes(url.hostname))
      issues.push(key+' must be a hosted origin with no path or trailing slash');
  }
  if(!/^[1-9][0-9]{0,8}$/.test(env.HASP_PAYOUT_LIMIT_HUSD??''))
    issues.push('HASP_PAYOUT_LIMIT_HUSD needs a positive whole HUSD amount for each organisation per 24 hours');
  if(env.HASP_LOOPBACK_PROXY==='true' && !['127.0.0.1','::1'].includes(env.HOST??'127.0.0.1'))
    issues.push('Bind HOST to loopback when using HASP_LOOPBACK_PROXY');
  address('DATABASE_URL',['postgres:','postgresql:']);
  for(const key of ['FIBER_HUB_RPC_URL','FIBER_ORGANISER_RPC_URL','FIBER_ATTENDEE_RPC_URL']){
    const endpoint=address(key,['http:','https:']);
    if(endpoint && (endpoint.origin===web?.origin||endpoint.origin===api?.origin))
      issues.push(key+' needs a separate private endpoint');
  }
  if(!/^(?:0x)?[a-fA-F0-9]{64}$/.test(env.HASP_PREIMAGE_KEY_HEX??''))issues.push('HASP_PREIMAGE_KEY_HEX needs a persistent 32-byte hex key');
  for(const key of ['HASP_SESSION_SECRET','HASP_CHECKIN_HMAC_SECRET']){
    if((env[key]?.trim().length??0)<32)issues.push(key+' needs a persistent secret of at least 32 characters');
  }
  const secrets=[env.HASP_PREIMAGE_KEY_HEX?.replace(/^0x/,''),env.HASP_SESSION_SECRET,env.HASP_CHECKIN_HMAC_SECRET]
    .map(value=>value?.trim()).filter(Boolean);
  if(new Set(secrets).size!==secrets.length)issues.push('Use separate secrets for deposits, sign-in and check-in');
  address('SMTP_URL',['smtp:','smtps:']);
  if(!env.SMTP_FROM?.includes('@')||env.SMTP_FROM.includes('@hasp.local'))issues.push('SMTP_FROM needs a delivery address');
  if(env.TELEGRAM_BOT_TOKEN&&!env.TELEGRAM_WEBHOOK_SECRET)issues.push('Set TELEGRAM_WEBHOOK_SECRET when Telegram is enabled');
  if(!env.HASP_EVIDENCE_DIR?.trim())issues.push('Choose a persistent private HASP_EVIDENCE_DIR');
  return issues;
}
