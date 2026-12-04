import test from 'node:test';
import assert from 'node:assert/strict';
import {validateManifest,latestIosTag} from '../src/update-policy.js';
const abi='a'.repeat(64),sha256='b'.repeat(64);
const m={schema:1,platform:'ios',sequence:2,version:'1.0.2',tag:'bso-ios-2',abi,sha256};
test('iOS manifest isolated from Android and native ABI mismatch',()=>{
 assert.equal(validateManifest(m,{platform:'ios',sequence:1,abi}),'ota');
 assert.equal(validateManifest(m,{platform:'ios',sequence:1,abi:'c'.repeat(64)}),'native');
 assert.throws(()=>validateManifest(m,{sequence:1,abi}));
 assert.throws(()=>validateManifest({...m,tag:'bso-mobile-2'},{platform:'ios',sequence:1,abi}));
 assert.equal(validateManifest(m,{platform:'ios',sequence:2,abi}),'current');
});
test('iOS release selection numeric and ignores Android/drafts',()=>{
 assert.equal(latestIosTag([{tag_name:'bso-ios-9'},{tag_name:'bso-ios-10'},{tag_name:'bso-mobile-50'},{tag_name:'bso-ios-11',draft:true}]),'bso-ios-10');
 assert.equal(latestIosTag([{tag_name:'bso-mobile-50'}]),null);
});
