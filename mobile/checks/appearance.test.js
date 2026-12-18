import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveTheme} from '../src/appearance.js';
test('night mode begins at 18:00 and ends at 06:00',()=>{
 for(const h of [0,5,18,23])assert.equal(resolveTheme('auto',h),'dark');
 for(const h of [6,12,17])assert.equal(resolveTheme('auto',h),'light');
});
test('manual theme overrides schedule',()=>{
 assert.equal(resolveTheme('light',23),'light');
 assert.equal(resolveTheme('dark',12),'dark');
 assert.equal(resolveTheme('invalid',18),'dark');
});
