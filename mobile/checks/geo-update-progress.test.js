import test from 'node:test';
import assert from 'node:assert/strict';
import {downloadProgress} from '../src/update-progress.js';
import {normalizeGeoKey,geoQuery,geoResults} from '../src/geoapify.js';
test('OTA reports bytes and percentage',()=>{
 assert.equal(downloadProgress({downloadedBytes:2500000,totalBytes:5000000}).percent,50);
 assert.equal(downloadProgress({progress:0.65}).percent,65);
 assert.equal(downloadProgress({}).percent,null);
 assert.equal(downloadProgress({downloadedBytes:600,totalBytes:500}).percent,100);
});
test('Geoapify accepts key and URL and maps addresses',()=>{
 const key='1234567890abcdef1234567890abcdef';
 assert.equal(normalizeGeoKey(key),key);
 assert.equal(normalizeGeoKey('https://api.geoapify.com/v1/geocode/search?apiKey='+key),key);
 assert.equal(normalizeGeoKey('https://example.org/?apiKey='+key),'');
 assert.equal(geoQuery('Praça da Sé',key).get('filter'),'countrycode:br');
 assert.equal(geoResults({results:[{lat:-23.5,lon:-46.6,formatted:'Sé'},{lat:null,lon:0}]}).length,1);
});
