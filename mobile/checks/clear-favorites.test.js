import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const app=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8');
const ui=readFileSync(new URL('../scripts/redesign.py',import.meta.url),'utf8');
test('clear all favorite records after confirmation without touching other settings',()=>{
 const values=new Map([['appearance','dark']]);let refreshed=0;
 const empty={},button={};
 const context=vm.createContext({savedLines:[{id:'1'}],recentQueries:['279'],favoriteStops:[{id:'2'}],FAVORITE_KEY:'busqueseuonibus.favoriteStops.v1',$:id=>id==='noFavorites'?empty:button,storeLocal:(key,value)=>values.set(key,JSON.stringify(value)),renderQuickLinks:()=>{refreshed++},renderFavorites:()=>{refreshed++}});
 vm.runInContext(app.slice(app.indexOf('function updateFavoriteControls('),app.indexOf('function renderQuickLinks(')),context);
 context.updateFavoriteControls();assert.equal(button.disabled,false);assert.equal(empty.hidden,true);
 context.clearFavoriteRecords();context.updateFavoriteControls();
 for(const key of ['bso.lines','bso.recent','busqueseuonibus.favoriteStops.v1'])assert.equal(values.get(key),'[]');
 assert.equal(values.get('appearance'),'dark');assert.equal(refreshed,2);assert.equal(button.disabled,true);assert.equal(empty.hidden,false);
 assert.match(ui,/clearFavoriteRecords'\)\.onclick=\(\)=>\{\$\('clearFavoritesDialog'\)\.showModal/);
 assert.match(ui,/confirmClearFavorites'\)\.onclick=\(\)=>\{clearFavoriteRecords\(\)/);
});

test('remove one or clear only recent searches without modifying favorite lines and stops',()=>{
 const values=new Map();let refreshed=0;
 const context=vm.createContext({recentQueries:['477P-10','280'],savedLines:[{id:'1'}],favoriteStops:[{id:'2'}],storeLocal:(key,value)=>values.set(key,JSON.stringify(value)),renderQuickLinks:()=>refreshed++});
 vm.runInContext(app.slice(app.indexOf('function removeRecentQuery('),app.indexOf('function updateFavoriteControls(')),context);
 context.removeRecentQuery('477P-10');assert.equal(values.get('bso.recent'),'["280"]');
 context.clearRecentQueries();assert.equal(values.get('bso.recent'),'[]');assert.equal(context.savedLines.length,1);assert.equal(context.favoriteStops.length,1);assert.equal(values.size,1);assert.equal(refreshed,2);
});

test('favorite captions keep the address number without altering the saved destination or transfers',async()=>{
 const {shortPlace,savedItinerary}=await import('../src/planner-ui.js');
 const origin={name:'Minha localização',lat:-23.6,lon:-46.65};
 const dest={name:'Rua Fonseca da Costa 22, Vila Santo Estéfano, São Paulo - SP, 04151-100, Brasil',lat:-23.62,lon:-46.66};
 const item=savedItinerary({origin,dest,legs:['477P-10','4732-31'].map(line=>({line,from:origin,to:dest}))});
 assert.equal(shortPlace(item.dest.name),'Rua Fonseca da Costa 22');
 assert.equal(shortPlace('Av. 9 de Julho, 120 - Bela Vista, São Paulo - SP'),'Av. 9 de Julho, 120');
 assert.equal(shortPlace(item.origin.name),origin.name);
 assert.deepEqual(item.dest,dest);
 assert.equal(item.lines,'477P-10 → 4732-31');
});
