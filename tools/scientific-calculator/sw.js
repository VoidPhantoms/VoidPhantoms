"use strict";
const CACHE_PREFIX="vp-prime-calculator-";
const CACHE_NAME=CACHE_PREFIX+"v1";
const CORE=[
  "./",
  "./calculator.css?v=1",
  "./engine.js?v=1",
  "./modules.js?v=1",
  "./app.js?v=1",
  "./manifest.webmanifest",
  "../../assets/voidphantoms-original-logo.svg"
];
self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    await cache.addAll(CORE);
    await self.skipWaiting();
  })());
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith(CACHE_PREFIX)&&key!==CACHE_NAME).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  const request=event.request;
  if(request.method!=="GET")return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;
  const scope=new URL(self.registration.scope).pathname;
  if(!url.pathname.startsWith(scope))return;
  if(request.mode==="navigate"){
    event.respondWith((async()=>{
      try{
        const response=await fetch(request);
        if(response&&response.ok){
          const cache=await caches.open(CACHE_NAME);
          cache.put("./",response.clone()).catch(()=>{});
        }
        return response;
      }catch(_){
        const cache=await caches.open(CACHE_NAME);
        return (await cache.match("./"))||Response.error();
      }
    })());
    return;
  }
  if(["script","style","image","manifest"].includes(request.destination)){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE_NAME);
      const hit=await cache.match(request);
      if(hit)return hit;
      try{
        const response=await fetch(request);
        if(response&&response.ok)cache.put(request,response.clone()).catch(()=>{});
        return response;
      }catch(_){return Response.error();}
    })());
  }
});
