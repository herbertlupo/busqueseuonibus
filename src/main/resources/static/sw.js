'use strict';
const CACHE='bso-shell-v1';
const SHELL=['/','/style.css','/app.js','/realtime.js','/manifest.webmanifest','/icons/app-192.png','/icons/app-512.png','/offline.html'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('bso-shell-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/api/'))return;
 if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>caches.match('/offline.html')));return;}
 if(!SHELL.includes(u.pathname))return;
 e.respondWith(fetch(e.request).catch(()=>caches.match(u.pathname)));
});