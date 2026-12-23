// Official SPTrans GPS fallbacks. A timetable, stop coordinate or inferred location is never a vehicle.
import {confirmedSptransPrefix} from './vehicle-identity.js';
import {distance} from './catalog.js';
export const lineKey=value=>String(value??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
export const authBlocked=e=>!!e?.authentication||['TOKEN_MISSING','AUTH_FAILED','ACCESS_BLOCKED'].includes(e?.reason||e?.message);
export function blockedResponse(r){
 if(r?.status!==403)return false;
 const raw=typeof r.data==='string'?r.data:JSON.stringify(r.data||{});
 return /"error_code"\s*:\s*"?1010\b|browser_signature_banned|error 1010/i.test(raw);
}
export function freshRaw(v,now,maxAge=150000){
 const at=Date.parse(v?.ta);
 return !!confirmedSptransPrefix(v?.p)&&typeof v?.ta==='string'&&Number.isFinite(at)&&at<=now+15000&&now-at<=maxAge&&Number.isFinite(v.py)&&Number.isFinite(v.px)&&Math.abs(v.py)<=90&&Math.abs(v.px)<=180&&(v.py!==0||v.px!==0);
}
export function freshVehicle(v,now){return freshRaw({p:v.prefix,ta:v.capturedAt,py:v.lat,px:v.lon},now);}
export function officialLineGroups(rows,code){
 const wanted=lineKey(code),groups=new Map();
 for(const r of Array.isArray(rows)?rows:[]){
  const type=String(r?.tl??'').padStart(2,'0'),c=String(r?.lt??'').trim().toUpperCase()+'-'+type,sl=Number(r?.sl);
  if(!wanted||lineKey(c)!==wanted||!/^\d+$/.test(String(r?.cl))||!/^\d{2}$/.test(type)||![1,2].includes(sl))continue;
  groups.set(String(r.cl),{c,cl:r.cl,sl,lt0:sl===1?r.tp:r.ts,lt1:sl===1?r.ts:r.tp,vs:[]});
 }
 return [...groups.values()];
}
export function predictionGroup(root,group,now){
 if(root?._stale||!Array.isArray(root?.ps))return null;
 const found=new Map();
 for(const p of root.ps)for(const v of Array.isArray(p?.vs)?p.vs:[]){
  if(!freshRaw(v,now))continue;
  const key=confirmedSptransPrefix(v.p),old=found.get(key);
  if(!old||Date.parse(v.ta)>Date.parse(old.ta))found.set(key,v);
 }
 return {...group,vs:[...found.values()]};
}
export function stopPredictionGroups(root,id,stop,wanted,now){
 const p=root?.p;
 if(root?._stale||!p||String(p.cp)!==String(id)||!stop||!Number.isFinite(stop.lat)||!Number.isFinite(stop.lon)||!Number.isFinite(p.py)||!Number.isFinite(p.px)||distance(stop,{lat:p.py,lon:p.px})>25||!Array.isArray(p.l))return null;
 return p.l.filter(g=>wanted.has(lineKey(g.c))&&/^\d+$/.test(String(g.cl))&&[1,2].includes(Number(g.sl))&&Array.isArray(g.vs)).map(g=>({...g,vs:g.vs.filter(v=>freshRaw(v,now))}));
}
export function rawVehicles(groups,now,{fresh=false}={}){
 return (groups||[]).flatMap(g=>(Array.isArray(g.vs)?g.vs:[]).filter(v=>confirmedSptransPrefix(v.p)&&Number.isFinite(v.py)&&Number.isFinite(v.px)&&Math.abs(v.py)<=90&&Math.abs(v.px)<=180&&(!fresh||freshRaw(v,now))).map(v=>({prefix:confirmedSptransPrefix(v.p),line:g.c,destination:g.lt0,direction:g.sl,lat:v.py,lon:v.px,capturedAt:v.ta,...(typeof v.a==='boolean'?{accessible:v.a}:{})})));
}
