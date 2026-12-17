import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const app=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8'),bridge=readFileSync(new URL('../src/bridge.js',import.meta.url),'utf8');
test('radar checks line membership across providers and clears on selection changes',()=>{assert.match(bridge,/boundedMap\(regionalStops,3/);assert.match(bridge,/regionalLive\.arrivals\(id,undefined,\{allLines:true\}\)/);assert.doesNotMatch(bridge,/boundedMap\(regional,3,async l=>regionalLive\.api/);assert.match(bridge,/codes.has\(String\(v.line\)/);assert.match(app,/if\(radar&&\$\('fleet'\).checked\)return loadRadar\(\)/);assert.match(app,/uniqueVehicles\(data\.vehicles\)/);assert.match(app,/vehicleIdentity\(v\)/);assert.match(app,/function clearRadar\(/);});
test('stop selection enables radar without extra button or camera movement',()=>{
 const fields={results:{replaceChildren(){}},only:{checked:true},fleet:{checked:false}};
 let loads=0;const c=vm.createContext({window:{BSO_MOBILE:{stopFleet(){}}},map:{},routeSeq:0,vehicleSeq:0,searchSeq:0,selectedLine:{},lineMapSelection:{},routeLayer:{clearLayers(){}},clearRadar(){},clearArrivalRoute(){},clearVehicles(){},fleetLine:null,fleetFailed:false,radar:null,$:id=>fields[id],loadRadar(){loads++;}});
 vm.runInContext(app.slice(app.indexOf('function activateStopRadar('),app.indexOf('const stopActions =')),c);
 const stop={id:'1'};c.activateStopRadar(stop);assert.equal(fields.fleet.checked,true);assert.equal(fields.only.checked,false);assert.equal(c.radar.stop,stop);assert.equal(loads,1);assert.equal(c.selectedLine,null);
 assert.match(app,/activateStopRadar\(d.stop\)/);
 assert.doesNotMatch(app,/id="stopRadar"|id="stopWidget"|Consultar avisos oficiais|renderLineStops|publishWidgetSnapshot/);
 assert.doesNotMatch(bridge,/saveWidget/);
});
test('map stop glyph has no numeric counter',()=>{const glyph=app.match(/const STOP_PIN_SVG='([^']+)'/)[1];assert.match(glyph,/<rect/);assert.doesNotMatch(glyph,/<text|<tspan/);});
