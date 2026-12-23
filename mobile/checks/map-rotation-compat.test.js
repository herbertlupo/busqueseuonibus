import test from 'node:test';
import assert from 'node:assert/strict';
import {installMapRotationCompatibility} from '../src/map-rotation-compat.js';
test('rotation adapter supplies the map to the Leaflet canvas renderer and installs once',()=>{
 const calls=[],hooks=[];
 class Renderer{onAdd(map){calls.push(map);if(!map)throw Error('map missing');}}
 class Map{setBearing(){} static addInitHook(fn){hooks.push(fn);}}
 const L={Renderer,Map,Marker:class{}};
 installMapRotationCompatibility(L);installMapRotationCompatibility(L);
 const canvas=new Renderer(),map={options:{rotate:true}};canvas._map=map;canvas.onAdd();
 assert.deepEqual(calls,[map]);assert.equal(hooks.length,1);
});
test('rotated popup stays in view by moving only when its screen rectangle overflows',()=>{
 class Renderer{onAdd(){}}
 class Map{setBearing(){} static addInitHook(){}}
 class Popup{_adjustPan(){this.original=true;}}
 const L={Renderer,Map,Popup,Marker:class{},point:p=>({x:p[0],y:p[1]})};
 installMapRotationCompatibility(L);
 const popup=new Popup(),pans=[];
 popup._map={options:{rotate:true},getContainer:()=>({getBoundingClientRect:()=>({left:0,top:0,right:390,bottom:400,width:390,height:400})}),fire(){return this;},panBy(v){pans.push(v);}};
 popup.options={autoPan:true,autoPanPadding:[10,10]};
 popup._container={isConnected:true,getBoundingClientRect:()=>({left:20,top:-40,right:200,bottom:45,width:180,height:85})};
 popup._adjustPan();assert.deepEqual(pans,[[0,-50]]);
 popup._map.options.rotate=false;popup._adjustPan();assert.equal(popup.original,true);
});
test('compass red north tip rotates with the actual map bearing',()=>{
 class Renderer{onAdd(){}}
 class Map{setBearing(){} static addInitHook(){}}
 class Rotate{_updateDisplay(){this.original=true;}}
 const L={Renderer,Map,Control:{Rotate},Marker:class{}};
 installMapRotationCompatibility(L);
 const fills=[],control=new Rotate();
 control.options={behavior:'reset'};
 control._map={getBearing:()=>90};
 control._needle={style:{},querySelectorAll:()=>[0,1].map(i=>({setAttribute:(_,v)=>fills[i]=v}))};
 control._link={setAttribute(){}};
 control._updateDisplay();
 assert.equal(control.original,true);
 assert.equal(control._needle.style.transform,'rotate(90deg)');
 assert.deepEqual(fills,['#b95358','#ebebeb']);
 assert.equal(control._link.title,'Orientar para o norte');
});
