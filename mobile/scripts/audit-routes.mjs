import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {planTrips,roundPlanTrips} from '../src/planner.js';
const c=JSON.parse(gunzipSync(fs.readFileSync(new URL('../www/catalog.bin',import.meta.url))));
const codes=['574J-10','051','279','446','579','4734-10','477P-10','6414-10','6338-10','709A-10','5106-21','4732-31','502J-10','607C-21'];
const counts=new Map(),trips=new Map();
for(const t of Object.values(c.trips)){counts.set(t[0],(counts.get(t[0])||0)+1);if(!trips.has(t[0]))trips.set(t[0],new Set());trips.get(t[0]).add(t[4]);}
const wanted=Object.values(c.lines).filter(l=>codes.includes(l.code));
for(const code of codes){const rows=wanted.filter(l=>l.code===code).map(l=>({provider:l.source||'SPTrans',id:l.id,color:l.color,patterns:counts.get(l.id)||0,calendar:[...(trips.get(l.id)||[])].map(s=>c.services[s]?.slice(0,2)||'exceptions')}));console.log('ROUTE_AUDIT '+code+' '+JSON.stringify(rows));}
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const stops=Object.values(c.stops),o=stops.find(s=>/elisa silveira/.test(norm(s.name+' '+s.description))&&/209/.test(s.name+' '+s.description)),d=stops.find(s=>/berrini/.test(norm(s.name+' '+s.description))&&/(1376|1400)/.test(s.name+' '+s.description));
if(o&&d){const start=performance.now(),plans=planTrips(c,o,d,Date.parse('2026-11-30T20:12:00Z'),{limit:18});console.log('ROUTE_PROXY public stop to public stop; not the passenger origin, offline estimates only '+JSON.stringify({from:o.name,to:d.name,ms:Math.round(performance.now()-start),plans:plans.slice(0,8).map(p=>({minutes:p.minutes,lines:p.legs.map(l=>l.line),walking:p.walking}))}));}
else console.log('ROUTE_PROXY unavailable: exact public stop labels not present in catalog');

 const routeCodes=['574J-10','5106-21'];
 const ids=new Set(Object.values(c.lines).filter(l=>routeCodes.includes(l.code)&&(l.source||'SPTrans')==='SPTrans').map(l=>l.id));
 const patterns=new Map();
 for(const [sid,calls] of Object.entries(c.byStop))for(const [tid,offset,sequence,departure] of calls){
  const t=c.trips[tid];if(!t||!ids.has(t[0]))continue;
  if(!patterns.has(tid))patterns.set(tid,[]);
  patterns.get(tid).push({sid,offset,sequence:sequence??offset,departure:departure??offset});
 }
 for(const [tid,calls] of patterns){
  calls.sort((a,b)=>a.sequence-b.sequence);
  const t=c.trips[tid],l=c.lines[t[0]];
  const named=calls.filter(x=>/mangueiras|berrini|agua espraiada/.test(norm(c.stops[x.sid].name+' '+c.stops[x.sid].description)));
  console.log('ROUTE_PAIR_PATTERN '+JSON.stringify({line:l.code,tid,destination:t[1],direction:t[2],stops:calls.length,frequencies:c.frequencies[tid]||[],matches:named.map(x=>({id:x.sid,name:c.stops[x.sid].name,description:c.stops[x.sid].description,offset:x.offset}))}));
 }
 const {distance}=await import('../src/catalog.js');
 const pairs=[];
 for(const [a,aa] of patterns)for(const [b,bb] of patterns){
  if(c.lines[c.trips[a][0]].code!=='574J-10'||c.lines[c.trips[b][0]].code!=='5106-21')continue;
  const board=aa.find(x=>/mangueiras/.test(norm(c.stops[x.sid].name+' '+c.stops[x.sid].description))&&/1955/.test(c.stops[x.sid].name+' '+c.stops[x.sid].description));
  if(!board)continue;
  for(const x of aa.filter(x=>x.sequence>board.sequence))for(const y of bb.slice(0,-1)){
   const m=distance(c.stops[x.sid],c.stops[y.sid]);if(m<=650)pairs.push({from:c.stops[x.sid].name,to:c.stops[y.sid].name,meters:Math.round(m),firstDirection:c.trips[a][1],secondDirection:c.trips[b][1]});
  }
 }
 console.log('ROUTE_PAIR_CONNECTIONS '+JSON.stringify({count:pairs.length,nearest:pairs.sort((a,b)=>a.meters-b.meters).slice(0,12)}));

 for(const code of ['574J-10','5106-21']){
  const line=Object.values(c.lines).find(l=>l.code===code&&(l.source||'SPTrans')==='SPTrans');
  const tid=Object.keys(c.trips).find(id=>c.trips[id][0]===line?.id);
  if(!tid)continue;
  const stops=Object.entries(c.byStop).flatMap(([sid,calls])=>calls.filter(x=>x[0]===tid).map(x=>({sid,seq:x[2]??x[1]}))).sort((a,b)=>a.seq-b.seq);
  if(stops.length<4)continue;
  const o=c.stops[stops[0].sid],d=c.stops[stops[Math.floor(stops.length*.75)].sid],at=Date.parse('2026-11-30T20:12:00Z');
  const t=performance.now(),r=roundPlanTrips(c,o,d,at),roundMs=Math.round(performance.now()-t),u=performance.now(),old=planTrips(c,o,d,at,{limit:24});
  console.log('ROUND_AUDIT '+JSON.stringify({code,from:o.name,to:d.name,roundMs,legacyMs:Math.round(performance.now()-u),operations:r.operations,truncated:r.truncated,newCount:r.plans.length,oldCount:old.length,newBest:r.plans[0]?.minutes,oldBest:old[0]?.minutes}));
 }

for(const l of Object.values(c.lines).filter(l=>String(l.code).trim()==='579'&&l.source==='ARTESP')){
 const ps=Object.values(c.trips).filter(t=>t[0]===l.id);
 const shapes=new Set(ps.map(t=>t[3]));
 console.log('REGIONAL_ROUTE_579 '+JSON.stringify({id:l.id,code:l.code,name:l.name,scheduleAvailable:l.scheduleAvailable,patterns:ps.length,shapes:[...shapes].map(s=>c.shapes[s]?.length||0),routeOnly:c.routeOnlyPaths?.[l.id]?.length||0}));
}
