'use strict';
const key='srl7-stale-fixture-v1';
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(key).then(cache=>cache.put('/srl7-sw-fixture',new Response('CACHE_STALE_V1',{headers:{'Content-Type':'text/plain; charset=UTF-8'}}))));
});
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(url.origin===self.location.origin&&url.pathname==='/srl7-sw-fixture'){
    event.respondWith(caches.open(key).then(cache=>cache.match('/srl7-sw-fixture')).then(cached=>cached||fetch(event.request)));
  }
});
