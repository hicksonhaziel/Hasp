// The API returns one result per submitted scan, in order. Only discard
// acknowledged entries. New scans may have arrived while sending the batch.
export function remainingScans<T>(current:T[], submitted:T[], results:{ok:boolean}[]) {
  const accepted = new Set(submitted.filter((_,index)=>results[index]?.ok===true));
  return current.filter(item=>!accepted.has(item));
}

// Hosts can share a full scanner link or just the code from it.
export function staffCode(value:string) {
  const input=value.trim();
  let code=input;
  if (/^https?:\/\//i.test(input)) {
    try {
      const url=new URL(input);
      if(url.pathname!=='/organiser/staff')return '';
      code=url.searchParams.get('token')??'';
    } catch { return ''; }
  }
  return /^[a-f0-9]{40}$/.test(code)?code:'';
}
