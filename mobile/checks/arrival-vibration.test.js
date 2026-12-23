import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const service=readFileSync(new URL('../native/android/TripService.java',import.meta.url),'utf8');
const permissions=readFileSync(new URL('../scripts/native_permissions.py',import.meta.url),'utf8');
test('native foreground service creates a versioned vibration-enabled channel for arrival',()=>{
 assert.match(service,/NEXT_STOP_ALERT="bso_next_stop_v2"/);
 assert.match(service,/nextStop\.enableVibration\(true\);nextStop\.setVibrationPattern\(ARRIVAL_VIBRATION\)/);
 assert.match(service,/setVibrate\(ARRIVAL_VIBRATION\)/);
 assert.match(permissions,/'VIBRATE'/);
 assert.match(service,/startForeground\(ONGOING,notification\(\)/);
 assert.doesNotMatch(service,/vibrator\.vibrate\(/); // one OS-managed signal
});
test('one warning per bus leg and close consecutive arrival alerts are not repeated',()=>{
 assert.match(service,/if\(warned>=2\|\|!phase\.equals\("riding"\)\)return;\s*warned=2/);
 assert.match(service,/now-lastArrivalVibration<8000/);
 assert.match(service,/setOnlyAlertOnce\(repeatTooSoon\)/);
 assert.match(service,/warned=0;arrivalHits=0;lastArrivalVibration=-1/);
 assert.match(service,/phase\.equals\("riding"\)&&warned<2&&progress\.approachingDestination\(a,b,l\.getAccuracy\(\)\)/);
 assert.match(service,/arrivalCue\("Seu ponto de desembarque!"/);
 assert.match(service,/if\(completed\)arrivalCue\("Viagem concluída"/);
});
