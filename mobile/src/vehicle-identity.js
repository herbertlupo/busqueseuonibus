// Normalize physical fleet identity at ingestion.
export const canonicalPrefix=value=>String(value??'').trim();
// Olho Vivo documents p as an integer, even when serialized as a string.
// Do not change opaque IDs belonging to other providers.
export const sptransPrefix=value=>canonicalPrefix(value).replace(/^0+(?=\d+$)/,'');
// Strictly validate the identifier at official SPTrans ingestion. Regional
// providers still have opaque identifiers and are intentionally not affected.
export const confirmedSptransPrefix=value=>{
 if(typeof value!=='string'&&(typeof value!=='number'||!Number.isSafeInteger(value)||value<=0))return '';
 const prefix=sptransPrefix(value);return /^[1-9]\d*$/.test(prefix)?prefix:'';
};
export function deduplicateFleet(rows){
 const out=new Map();
 for(const v of rows||[]){
  const source=String(v.source||'SPTrans').trim().toUpperCase(),prefix=source==='SPTRANS'?sptransPrefix(v.prefix):canonicalPrefix(v.prefix);if(!prefix||!Number.isFinite(v.lat)||!Number.isFinite(v.lon)||Math.abs(v.lat)>90||Math.abs(v.lon)>180)continue;
  const key=JSON.stringify([source,prefix]),old=out.get(key),stamp=Date.parse(v.capturedAt),prior=Date.parse(old?.capturedAt);
  if(!old||Number.isFinite(stamp)&&(!Number.isFinite(prior)||stamp>prior)||stamp===prior&&old.lastKnown&&!v.lastKnown)out.set(key,{...v,prefix});
 }
 return [...out.values()];
}
