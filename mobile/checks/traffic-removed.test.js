import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('retired traffic and incident alerts have no UI, endpoint, polling or map hooks',()=>{
 const sources=['../src/bridge.js','../src/planner-ui.js','../src/live.js','../src/redesign.css','../scripts/prepare.py','../../src/main/resources/static/app.js'].map(read).join('\n');
 assert.doesNotMatch(sources,/installTraffic|BSO_(?:ALERT|TRAFFIC)|bso-alert-|bso-traffic-|api\.tomtom|\/KMZ|publishAlertContext/);
 for(const name of ['traffic','traffic-ui','traffic-key','route-traffic','alerts','alert-presentation'])assert.equal(existsSync(new URL('../src/'+name+'.js',import.meta.url)),false);
 assert.match(sources,/BSO_TRIP_LOCATION/);assert.match(sources,/BSO_TRIP_PROGRESS/);assert.match(sources,/stopFleet/);
 assert.match(sources,/snapStopToRoute/);
});
