import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const app=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8');
test('arrival cards keep route action and do not offer five-minute alerts',()=>{assert.doesNotMatch(app,/Avisar em 5 min|Cancelar aviso|data-alert-key|arrivalAlert/);assert.match(app,/Ver trajeto no mapa/);assert.match(app,/data-route-key/);});
