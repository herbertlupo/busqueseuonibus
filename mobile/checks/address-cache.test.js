import test from 'node:test';import assert from 'node:assert/strict';
import {createAddressLookup,createAddressHistory,createLocalAddressIndex,ADDRESS_TTL} from '../src/address-cache.js';
import {addressBias,autocompleteQuery} from '../src/geoapify.js';
const p={name:'Rua São João, 12',lat:-23.5,lon:-46.6};
test('normalized lookup coalesces simultaneous requests and persists across instances',async()=>{
 const data=new Map();let calls=0;const store={get:async k=>data.get(k),put:async r=>data.set(r.key,r)};
 const options={store,remote:async()=>{calls++;return [p];},now:()=>1000};
 const lookup=createAddressLookup(options);
 const [a,b]=await Promise.all([lookup('Rua São João, 12',true),lookup(' rua sao joao 12 ',true)]);
 assert.deepEqual(a,b);assert.equal(calls,1);
 assert.deepEqual(await createAddressLookup(options)('Rua Sao Joao 12',true),[p]);assert.equal(calls,1);
});
test('expiration and distinct geographical biases require fresh queries',async()=>{
 let now=0,calls=0;const data=new Map(),store={get:async k=>data.get(k),put:async r=>data.set(r.key,r)};
 const lookup=createAddressLookup({store,remote:async()=>{calls++;return [p]},now:()=>now});
 await lookup('São João',true);now=ADDRESS_TTL+1;await lookup('São João',true);await lookup('São João',true,{lat:-23.7,lon:-46.7});assert.equal(calls,3);
 assert.equal(autocompleteQuery('abc','key',{lat:-23.7123,lon:-46.7123}).get('bias'),'proximity:-46.71,-23.71');
 assert.equal(addressBias(null),'proximity:-46.6333,-23.5505');
});
test('network failure never poisons cache and history persists locally',async()=>{
 let calls=0;const lookup=createAddressLookup({store:{get:async()=>null,put:async()=>{}},remote:async()=>{if(++calls===1)throw Error('offline');return [p]}});
 await assert.rejects(lookup('Rua São João',true));assert.deepEqual(await lookup('Rua São João',true),[p]);
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 createAddressHistory(storage).add(p);assert.deepEqual(createAddressHistory(storage).list('sao jo'),[p]);
});
test('offline index matches accents and exact house numbers without inventing addresses',()=>{
 const search=createLocalAddressIndex({stops:{a:p,b:{...p,name:'Rua São João, 123'},c:{...p,name:'Rua Outra, 12'}}});
 assert.equal(search('sao jo 12').length,1);assert.equal(search('sao jo 12')[0].title,p.name);assert.equal(search('sao jo 999').length,0);
});
