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

test('OTA: manual and automatic checks both show persistent verified update notice',()=>{
 const src=readFileSync(new URL('../src/updater.js',import.meta.url),'utf8');
 assert.match(src,/\n   banner\('Nova versão '\+m.version\+' disponível'\);/);
 assert.doesNotMatch(src,/if\(!manual\)banner/);
 assert.match(src,/el\('openUpdate'\)\.onclick=\(\)=>window\.BSO_MOBILE\.settings\(\);/);
 assert.match(src,/nextCheck=Date\.now\(\)\+60000/);
 assert.match(src,/setInterval\(checkWhenDue,15000\)/);
 const css=readFileSync(new URL('../src/redesign.css',import.meta.url),'utf8');
 assert.match(css,/\.update-banner\[hidden\]\{display:none!important\}/);
});
