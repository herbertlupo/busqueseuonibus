import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lockSettings} from '../src/update-ui.js';
test('OTA no longer requires removed SPTrans form; settings restore original state',()=>{
 const src=readFileSync(new URL('../src/updater.js',import.meta.url),'utf8');
 assert.doesNotMatch(src,/mobileTokenForm|mobileToken/);
 assert.match(src,/lockSettings\(el\('mobileSettings'\)\)/);
 const controls=[{disabled:false},{disabled:true},{disabled:false}];
 const restore=lockSettings({querySelectorAll(){return controls;}});
 assert.deepEqual(controls.map(c=>c.disabled),[true,true,true]);
 restore();
 assert.deepEqual(controls.map(c=>c.disabled),[false,true,false]);
});
