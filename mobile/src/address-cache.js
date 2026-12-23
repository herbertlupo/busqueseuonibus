import {addressBias} from './geoapify.js';
import {isLegacyGooglePoint} from './legacy-address.js';
export const ADDRESS_CACHE_LIMIT=2000,ADDRESS_TTL=30*86400000;
export const normalizeAddress=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[.,;]+/g,' ').replace(/\s+/g,' ').trim();
const valid=p=>p&&typeof p.name==='string'&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
const pointKey=p=>normalizeAddress(p.name)+'|'+p.lat.toFixed(5)+'|'+p.lon.toFixed(5);
export function mergeAddressResults(...lists){const seen=new Set();return lists.flat().filter(p=>{if(!valid(p))return false;const k=pointKey(p);if(seen.has(k))return false;seen.add(k);return true;}).slice(0,7);}
export function indexedAddressStore(factory=typeof indexedDB==='undefined'?null:indexedDB){
 let pending;
 const open=()=>pending??=new Promise((resolve,reject)=>{if(!factory)return reject(Error('no database'));const req=factory.open('bso-address-cache-v1',1);req.onupgradeneeded=()=>{const s=req.result.createObjectStore('queries',{keyPath:'key'});s.createIndex('at','at');};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('database blocked'));});
 async function run(mode,work){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('queries',mode);let result;tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(tx.error);work(tx.objectStore('queries'),v=>result=v);});}
 return {get:key=>run('readonly',(s,done)=>{const q=s.get(key);q.onsuccess=()=>done(q.result);}),put:row=>run('readwrite',s=>{s.put(row);const count=s.count();count.onsuccess=()=>{let extra=count.result-ADDRESS_CACHE_LIMIT;if(extra<=0)return;const q=s.index('at').openCursor();q.onsuccess=()=>{const c=q.result;if(c&&extra-->0){c.delete();c.continue();}};};})};
}
export function createAddressLookup({remote,store=indexedAddressStore(),now=()=>Date.now(),limit=ADDRESS_CACHE_LIMIT}){
 const memory=new Map(),pending=new Map();
 function remember(k,row){memory.delete(k);memory.set(k,row);while(memory.size>limit)memory.delete(memory.keys().next().value);}
 return function lookup(value,autocomplete,position){
  const k=JSON.stringify(['v2',autocomplete?'a':'s',normalizeAddress(value),addressBias(position)]);
  if(pending.has(k))return pending.get(k);
  const work=(async()=>{
   let row=memory.get(k);if(!row){try{row=await store.get(k);}catch{}}
   if(row&&Array.isArray(row.items)&&now()-row.at>=0&&now()-row.at<(row.items.length?ADDRESS_TTL:120000)){remember(k,row);return row.items;}
   const items=mergeAddressResults(await remote(value,autocomplete,position));
   const entry={key:k,at:now(),items};remember(k,entry);
   try{await store.put(entry);}catch{}
   return items;
  })();
  pending.set(k,work);work.finally(()=>{if(pending.get(k)===work)pending.delete(k);}).catch(()=>{});return work;
 };
}
export function createAddressHistory(storage){
 const key='bso.address.history.v1';let rows=[];
 try{const data=JSON.parse(storage.getItem(key)||'[]');if(Array.isArray(data))rows=data.filter(p=>valid(p)&&!isLegacyGooglePoint(p)).slice(0,30);}catch{}
 return {list(q=''){const terms=normalizeAddress(q).split(' ').filter(Boolean);return rows.filter(p=>terms.every(t=>normalizeAddress(p.name).includes(t))).slice(0,7);},add(p){if(!valid(p)||isLegacyGooglePoint(p))return;rows=[p,...rows.filter(x=>pointKey(x)!==pointKey(p))].slice(0,30);try{storage.setItem(key,JSON.stringify(rows));}catch{}}};
}
export function createLocalAddressIndex(catalog){
 const rows=[],index=new Map();
 for(const s of Object.values(catalog.stops||{})){
  if(!valid(s))continue;
  const title=s.name,subtitle=String(s.description||''),name=subtitle&&subtitle!==title?title+' · '+subtitle:title;
  const normalized=normalizeAddress(name),words=[...new Set(normalized.split(/[^a-z0-9]+/).filter(Boolean))],i=rows.length;
  rows.push({point:{name,title,subtitle:subtitle?subtitle+' · Ponto de ônibus':'Ponto de ônibus',lat:s.lat,lon:s.lon},normalized,words});
  for(const k of new Set(words.map(w=>w.slice(0,3)))){if(!index.has(k))index.set(k,[]);index.get(k).push(i);}
 }
 return (query,position)=>{
  const q=normalizeAddress(query),terms=q.split(/[^a-z0-9]+/).filter(Boolean);if(q.length<3||!terms.some(t=>t.length>=3))return [];
  const lists=terms.filter(t=>t.length>=3).map(t=>index.get(t.slice(0,3))||[]).sort((a,b)=>a.length-b.length);
  const ranked=[];
  for(const i of lists[0]){const r=rows[i];if(!terms.every(t=>r.words.some(w=>/^\d+$/.test(t)?w===t:w.startsWith(t))))continue;
   const d=position?Math.hypot(r.point.lat-position.lat,(r.point.lon-position.lon)*.92):0;
   ranked.push({p:r.point,score:(r.normalized.startsWith(q)?0:r.normalized.includes(q)?1:2),d});
  }
  ranked.sort((a,b)=>a.score-b.score||a.d-b.d);return mergeAddressResults(ranked.slice(0,20).map(x=>x.p));
 };
}
