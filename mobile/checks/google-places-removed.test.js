import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {isLegacyGooglePoint,legacyPointFresh,LEGACY_COORDINATE_TTL} from '../src/legacy-address.js';
import {createAddressHistory} from '../src/address-cache.js';
import {geoResults} from '../src/geoapify.js';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const legacy={name:'Local salvo',lat:-23.5,lon:-46.6,provider:'GOOGLE_PLACES_UI_KIT',googlePlaceId:'abc',googleFetchedAt:1000};
test('no Google search UI or network SDK remains; manual and automatic address lookup still use Geoapify',()=>{
 const planner=read('../src/planner-ui.js'),bridge=read('../src/bridge.js'),css=read('../src/redesign.css');
 assert.equal(existsSync(new URL('../src/google-places-ui.js',import.meta.url)),false);
 assert.doesNotMatch(planner+bridge+css,/initGooglePlacesSearch|googlePlaces\.open|maps\.googleapis\.com|google-places-dialog|google-search-link|Buscar no Google Maps|Configurar Google Maps/);
 assert.match(planner,/api\.geoapify\.com\/v1\/geocode/);
 assert.match(planner,/manualAddress=\(\)=>addressSearch\.search\(true\)/);
 assert.match(planner,/manualSearch=\(\)=>tripSuggestions\[which\]\.search\(true\)/);
 assert.match(bridge,/Preferences\.remove\(\{key:'google-places-ui-key'\}\)/);
});
test('previously saved Google locations retain their original expiry without any new Google search',()=>{
 assert.equal(isLegacyGooglePoint(legacy),true);
 assert.equal(legacyPointFresh(legacy,1000+LEGACY_COORDINATE_TTL-1),true);
 assert.equal(legacyPointFresh(legacy,1000+LEGACY_COORDINATE_TTL),false);
 assert.equal(legacyPointFresh({lat:-23.5}),true);
 const rows=new Map(),storage={getItem:k=>rows.get(k),setItem:(k,v)=>rows.set(k,v)};
 const history=createAddressHistory(storage);
 history.add(legacy);assert.deepEqual(history.list(),[]);assert.equal(rows.size,0);
});
test('named establishments with more matching terms rank above unrelated locations',()=>{
 const other={formatted:'Vivo, Rua Outra, São Paulo',name:'Vivo',result_type:'amenity',lat:-23.4,lon:-46.6};
 const match={formatted:'Vivo, Avenida Faria Lima, São Paulo',name:'Vivo Faria Lima',result_type:'amenity',lat:-23.5,lon:-46.7};
 const street={formatted:'Rua Lima Faria, São Paulo',address_line1:'Rua Lima Faria',lat:-23.6,lon:-46.8};
 const data={results:[street,other,match]};
 assert.equal(geoResults(data,'Vivo Faria Lima')[0].title,'Vivo Faria Lima');
 assert.equal(geoResults(data,'Rua Lima Faria')[0].title,'Rua Lima Faria');
});
