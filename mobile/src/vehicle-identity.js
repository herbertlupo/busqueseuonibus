// Normalize physical fleet identity at ingestion.
export const canonicalPrefix=value=>String(value??'').normalize('NFKC').trim().toUpperCase().replace(/\s+/g,'');
export function deduplicateFleet(rows){
 const out=new Map();
 for(const v of rows||[]){
  const prefix=canonicalPrefix(v.prefix);if(!prefix||!Number.isFinite(v.lat)||!Number.isFinite(v.lon)||Math.abs(v.lat)>90||Math.abs(v.lon)>180)continue;
  const key=JSON.stringify([String(v.source||'SPTrans').toUpperCase(),prefix]),old=out.get(key),stamp=Date.parse(v.capturedAt),prior=Date.parse(old?.capturedAt);
  if(!old||Number.isFinite(stamp)&&(!Number.isFinite(prior)||stamp>prior)||stamp===prior&&old.lastKnown&&!v.lastKnown)out.set(key,{...v,prefix});
 }
 return [...out.values()];
}
