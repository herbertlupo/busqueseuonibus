import test from 'node:test';
import assert from 'node:assert/strict';
import {nearestSnap,sortJourneys} from '../src/journey-sheet.js';
test('sheet snaps to accessible heights',()=>{assert.equal(nearestSnap(.29),.27);assert.equal(nearestSnap(.55),.48);assert.equal(nearestSnap(.8),.72);});
test('sort alternatives without mutating original',()=>{const a={minutes:40,walking:900,transfers:1},b={minutes:50,walking:300,transfers:1},c={minutes:60,walking:500,transfers:0},p=[c,b,a];assert.equal(sortJourneys(p,'fastest')[0],a);assert.equal(sortJourneys(p,'walk')[0],b);assert.equal(sortJourneys(p,'transfers')[0],c);assert.equal(p[0],c);});
