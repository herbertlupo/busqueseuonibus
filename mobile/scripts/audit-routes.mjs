import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {planTrips} from '../src/planner.js';
const c=JSON.parse(gunzipSync(fs.readFileSync(new URL('../www/catalog.bin',import.meta.url))));
const codes=['574J-10','051','279','446','4734-10','477P-10','6414-10','6338-10','709A-10','5106-21','4732-31','502J-10','607C-21'];
const counts=new Map(),trips=new Map();
for(const t of Object.values(c.trips)){counts.set(t[0],(counts.get(t[0])||0)+1);if(!trips.has(t[0]))trips.set(t[0],new Set());trips.get(t[0]).add(t[4]);}
const wanted=Object.values(c.lines).filter(l=>codes.includes(l.code));
for(const code of codes){const rows=wanted.filter(l=>l.code===code).map(l=>({provider:l.source||'SPTrans',id:l.id,color:l.color,patterns:counts.get(l.id)||0,calendar:[...(trips.get(l.id)||[])].map(s=>c.services[s]?.slice(0,2)||'exceptions')}));console.log('ROUTE_AUDIT '+code+' '+JSON.stringify(rows));}
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const stops=Object.values(c.stops),o=stops.find(s=>/elisa silveira/.test(norm(s.name+' '+s.description))&&/209/.test(s.name+' '+s.description)),d=stops.find(s=>/berrini/.test(norm(s.name+' '+s.description))&&/(1376|1400)/.test(s.name+' '+s.description));
if(o&&d){const start=performance.now(),plans=planTrips(c,o,d,Date.parse('2026-11-30T20:12:00Z'),{limit:18});console.log('ROUTE_PROXY public stop to public stop; not the passenger origin, offline estimates only '+JSON.stringify({from:o.name,to:d.name,ms:Math.round(performance.now()-start),plans:plans.slice(0,8).map(p=>({minutes:p.minutes,lines:p.legs.map(l=>l.line),walking:p.walking}))}));}
else console.log('ROUTE_PROXY unavailable: exact public stop labels not present in catalog');
