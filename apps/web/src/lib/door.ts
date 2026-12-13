// The API returns one result per submitted scan, in order. Only discard
// acknowledged entries. New scans may have arrived while sending the batch.
export function remainingScans<T>(current:T[], submitted:T[], results:{ok:boolean}[]) {
  const accepted = new Set(submitted.filter((_,index)=>results[index]?.ok===true));
  return current.filter(item=>!accepted.has(item));
}
