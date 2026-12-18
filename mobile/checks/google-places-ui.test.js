import test from 'node:test';
import assert from 'node:assert/strict';
import {googlePlacePoint,googlePointFresh,GOOGLE_COORDINATE_TTL,normalizePlacesKey,googleBias,makePlacesLoader,initGooglePlacesSearch,GOOGLE_PLACES_KEY} from '../src/google-places-ui.js';
import {createAddressHistory} from '../src/address-cache.js';
import {geoResults} from '../src/geoapify.js';
const fakeKey='test_key_not_a_real_secret_1234';
const place={id:'abc',location:{lat:()=>-23.5,lng:()=>-46.6}};
test('Google result uses the selected point, user query label, and expiry date',()=>{
 const p=googlePlacePoint(place,' Vivo Faria Lima ',1000);
 assert.equal(p.name,'Vivo Faria Lima');assert.equal(p.lat,-23.5);assert.equal(p.lon,-46.6);assert.equal(p.googlePlaceId,'abc');
 assert.equal(googlePointFresh(p,1000+GOOGLE_COORDINATE_TTL-1),true);
 assert.equal(googlePointFresh(p,1000+GOOGLE_COORDINATE_TTL),false);
 assert.equal(googlePointFresh({lat:-23.5}),true);
 assert.equal(googlePlacePoint({id:'a',location:{lat:91,lng:2}},'foo'),null);
 assert.equal(googlePlacePoint({id:'a'},'foo'),null);
 assert.equal(googlePlacePoint({location:{lat:2,lng:2}},'foo'),null);
 assert.equal(googlePlacePoint({id:'a',location:{lat:2,lng:2}},'foo').lon,2);
});
test('Google key and location bias validation',()=>{
 assert.equal(normalizePlacesKey(' '+fakeKey+' '),fakeKey);
 assert.equal(normalizePlacesKey('https://google.com/?key=secret'),'');
 assert.deepEqual(googleBias({lat:-23.5678,lon:-46.6789}),{lat:-23.57,lng:-46.68});
 assert.deepEqual(googleBias(null),{lat:-23.55,lng:-46.63});
});
test('lazy loader requests only the official Maps script, shares callers, rejects changed key',async()=>{
 const lib={PlaceSearchElement:class{},PlaceTextSearchRequestElement:class{}};
 const win={google:{maps:{importLibrary:async name=>{assert.equal(name,'places');return lib}}}};
 const loads=[],doc={head:{append:s=>loads.push(s)},createElement:()=>({remove(){}})};
 const load=makePlacesLoader(win,doc,1000);
 const a=load(fakeKey),b=load(fakeKey);
 assert.equal(a,b);assert.equal(loads.length,1);
 const url=new URL(loads[0].src);assert.equal(url.hostname,'maps.googleapis.com');assert.equal(url.searchParams.get('key'),fakeKey);
 await win.__bsoGooglePlacesReady();
 assert.equal(await a,lib);
 await assert.rejects(load(fakeKey+'different'),/Feche e abra/);
});
test('Google coordinate selections do not enter persistent address history',()=>{
 const rows=new Map();const storage={getItem:k=>rows.get(k),setItem:(k,v)=>rows.set(k,v)};
 const history=createAddressHistory(storage);
 history.add(googlePlacePoint(place,'Vivo Faria Lima'));assert.deepEqual(history.list(),[]);assert.equal(rows.size,0);
});
test('named establishments with more matching terms rank above unrelated locations',()=>{
 const other={formatted:'Vivo, Rua Outra, São Paulo',name:'Vivo',result_type:'amenity',lat:-23.4,lon:-46.6};
 const match={formatted:'Vivo, Avenida Faria Lima, São Paulo',name:'Vivo Faria Lima',result_type:'amenity',lat:-23.5,lon:-46.7};
 const street={formatted:'Rua Lima Faria, São Paulo',address_line1:'Rua Lima Faria',lat:-23.6,lon:-46.8};
 const data={results:[street,other,match]};
 assert.equal(geoResults(data,'Vivo Faria Lima')[0].title,'Vivo Faria Lima');
 assert.equal(geoResults(data,'Rua Lima Faria')[0].title,'Rua Lima Faria');
});
