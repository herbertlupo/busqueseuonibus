import test from 'node:test';
import assert from 'node:assert/strict';
import {trackingPlan,tripPresentation,validPassengerPosition,tripStopInstruction} from '../src/trip-tracking.js';
const p=(name,lat)=>({name,lat,lon:-46.6});
const plan={dest:p('Casa',-23.54),legs:[{line:'4721-10',destination:'Centro',source:'SPTrans',stops:[p('Embarque',-23.5),p('Intermediária',-23.51),p('Desembarque',-23.52)]}]};
test('native plan includes ordered stops but not keys or extra data',()=>{const payload=trackingPlan({...plan,token:'not transmitted'});assert.deepEqual(payload,plan);assert.throws(()=>trackingPlan({...plan,legs:[{line:'x',stops:[p('A',100),p('B',-23.5)]}]}));});
test('waiting allows boarding confirmation and riding shows next stop',()=>{const base={active:true,plan,legIndex:0,last:0,remaining:2};let m=tripPresentation({...base,phase:'waiting'});assert.equal(m.count,'');assert.equal(m.action,'Já embarquei');assert.equal(m.stops[0].next,true);assert.equal(m.stops[0].passed,false);m=tripPresentation({...base,phase:'riding',synced:true,last:1,remaining:1});assert.equal(m.action,'');assert.equal(m.stops[2].next,true);assert.equal(m.stops[2].target,true);assert.match(m.instruction,/próximo ponto/);});
test('alight and final walk do not advance a bus automatically',()=>{const base={active:true,plan,legIndex:0,last:2,remaining:0};assert.equal(tripPresentation({...base,phase:'alight'}).action,'Já desci');assert.equal(tripPresentation({...base,phase:'walking'}).action,'Cheguei');assert.equal(tripPresentation({...base,phase:'walking'}).stops.length,0);assert.equal(tripPresentation({active:false}),null);});

test('lost synchronization freezes presentation without a next-step action',()=>{const s=tripPresentation({active:true,plan,legIndex:0,phase:'riding',synced:false,last:1,remaining:1});assert.equal(s.count,'Acompanhamento pausado');assert.equal(s.action,'');});

test('passenger GPS must be recent, finite and reasonably accurate',()=>{const now=Date.now(),p={timestamp:now,coords:{latitude:-23.5,longitude:-46.6,accuracy:15}};assert.equal(validPassengerPosition(p,now),true);assert.equal(validPassengerPosition({...p,timestamp:now-30000},now),false);assert.equal(validPassengerPosition({...p,coords:{...p.coords,accuracy:200}},now),false);});

test('manual boarding allows GPS stop progress without claiming bus synchronization',()=>{const s=tripPresentation({active:true,plan,legIndex:0,phase:'riding',synced:false,manualBoarded:true,last:1,remaining:1});assert.equal(s.count,'1 parada restante');assert.equal(s.stops[1].passed,true);assert.equal(s.stops[2].next,true);});

test('after boarding, phone GPS continues stop progress without operator synchronization',()=>{const s=tripPresentation({active:true,plan,legIndex:0,phase:'riding',synced:false,gpsFresh:true,last:1,remaining:1});assert.equal(s.count,'1 parada restante');assert.equal(s.passedCount,1);assert.equal(s.total,2);assert.equal(s.stops[1].passed,true);assert.match(s.instruction,/Desça no próximo ponto/);});



test('native progress receives the verified route geometry, not approximate paths',()=>{const leg={...plan.legs[0],points:[[-23.5,-46.6],[-23.51,-46.601],[-23.52,-46.6]]};assert.deepEqual(trackingPlan({...plan,legs:[leg]}).legs[0].points,leg.points);assert.equal(trackingPlan({...plan,legs:[{...leg,approximate:true}]}).legs[0].points,undefined);});

test('routine next-stop text is hidden while next stop and essential instructions remain',()=>{const s={active:true,plan,legIndex:0,phase:'riding',gpsFresh:true,last:0,remaining:2};const model=tripPresentation(s);assert.equal(tripStopInstruction(s,model),'');assert.equal(model.stops[1].next,true);const final={...s,last:1,remaining:1};assert.match(tripStopInstruction(final,tripPresentation(final)),/Desça no próximo ponto/);const lost={...s,gpsFresh:false};assert.match(tripStopInstruction(lost,tripPresentation(lost)),/indisponível/);});

test('native regional tracking is enabled only for an explicitly unique catalog route with direction',()=>{
 const l={...plan.legs[0],source:'ARTESP',direction:'0',regionalVerified:true};
 assert.equal(trackingPlan({...plan,legs:[l]}).legs[0].regionalVerified,true);
 assert.equal(trackingPlan({...plan,legs:[{...l,regionalVerified:false}]}).legs[0].regionalVerified,undefined);
 assert.equal(trackingPlan({...plan,legs:[{...l,approximate:true}]}).legs[0].regionalVerified,undefined);
});
