
'use strict';
const CACHE='rewriteai-web-release-v283';
const ASSETS=['./','./index.html','./styles.css?v=283','./app.js?v=283','./pdf-lib.min.js','./jszip.min.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(ASSETS.map(a=>new Request(a,{cache:'reload'})));await self.skipWaiting();})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('rewriteai-web-')&&k!==CACHE)await caches.delete(k);await self.clients.claim();})()));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==self.location.origin||!u.pathname.startsWith(new URL(self.registration.scope).pathname))return;if(r.mode==='navigate'){e.respondWith(fetch(r,{cache:'no-cache'}).catch(()=>caches.open(CACHE).then(c=>c.match('./index.html'))));return;}if(!ASSETS.some(a=>new URL(a,self.registration.scope).href===u.href))return;e.respondWith(caches.open(CACHE).then(async c=>(await c.match(r))||fetch(r)));});
