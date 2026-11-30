import test from 'node:test';
import assert from 'node:assert/strict';
import {retimePlan,liveBoarding,refinePlans,distinctOptions} from '../src/journey-timing.js';
const now=Date.parse('2026-11-30T19:59:00Z');
const a={id:'a',name:'A',lat:-23.5,lon:-46.6},b={id:'b',name:'B',lat:-23.51,lon:-46.61};
const l={tripId:'t',departureOffset:0,line:'574J-10',source:'SPTrans',destination:'Centro',from:a,to:b,minutes:20,wait:1,stops:[a,b]};
const c={trips:{t:['R','Centro','0','S','WK']},services:{WK:['20260101','20261231',1,1,1,1,1,1]},frequencies:{t:[[17*3600,19*3600,600,1]]}};
const p={origin:a,dest:b,legs:[l],connections:[],transfers:0,walkStart:150,walkEnd:0,walkStartMinutes:2,walkEndMinutes:0,walkRoutes:{'walk-start':{meters:600,minutes:12},'walk-end':{meters:0,minutes:0}}};
test('real walking misses departure and waits for next scheduled bus',()=>{const r=retimePlan(c,p,now);assert.equal(r.walkStartMinutes,12);assert.equal(r.legs[0].wait,9);assert.equal(r.minutes,41);assert.equal(r.walking,600);});
test('live prediction must match destination, be recent and catchable',()=>{const data={status:'ONLINE',reference:'16:59',arrivals:[{code:l.line,destination:'Centro',time:'17:14',capturedAt:new Date(now).toISOString()}]};assert.equal(liveBoarding(data,l,now+12*60000,now),3);assert.equal(retimePlan(c,p,now,data).minutes,35);assert.equal(liveBoarding(data,{...l,destination:'Outro'},now,now),null);assert.equal(liveBoarding({...data,reference:'16:40'},l,now,now),null);assert.equal(liveBoarding(data,l,now+16*60000,now),null);});
test('candidate selection uses corrected arrival time and bounded stop lookups',async()=>{let calls=0;const q={...p,walkRoutes:undefined};const r=await refinePlans(c,[q,q],now,{walkingRouter:async()=>p.walkRoutes,key:'test',arrivals:async()=>{calls++;return null;}});assert.equal(r[0].minutes,41);assert.equal(calls,1);});

test('deduplicates variants only after timing, retains eight distinct options',()=>{const list=Array.from({length:10},(_,i)=>({...p,minutes:40+i,walking:600,legs:[{...l,line:String(i)}]}));list.push({...list[0],minutes:30});const r=distinctOptions(list);assert.equal(r.length,8);assert.equal(r[0].minutes,30);});
