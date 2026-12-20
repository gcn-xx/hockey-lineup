var CACHE='liney-v18.1';
var ASSETS=['./','./index.html','./drills.js','./drills.css','./manifest.json','./icon-180.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install',function(e){
 e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(ASSETS);}).then(function(){return self.skipWaiting();}));
});
self.addEventListener('activate',function(e){
 e.waitUntil(caches.keys().then(function(ks){
  return Promise.all(ks.filter(function(k){return k!==CACHE && k.indexOf('liney-')===0;}).map(function(k){return caches.delete(k);}));
 }).then(function(){return self.clients.claim();}));
});
/* Navigations: network-first (updates apply on next open), cache fallback for offline.
   /api/*: always network, never cached (live sync data).
   Everything else: cache-first. */
self.addEventListener('fetch',function(e){
 if(e.request.method!=='GET')return;
 if(new URL(e.request.url).pathname.indexOf('/api/')===0)return;
 if(e.request.mode==='navigate'){
  e.respondWith(
   fetch(e.request).then(function(res){
    var cp=res.clone();
    caches.open(CACHE).then(function(c){c.put('./index.html',cp);});
    return res;
   }).catch(function(){return caches.match('./index.html');})
  );
  return;
 }
 e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(function(r){
  if(r)return r;
  return fetch(e.request).then(function(res){
   var cp=res.clone();
   caches.open(CACHE).then(function(c){c.put(e.request,cp);});
   return res;
  });
 }));
});