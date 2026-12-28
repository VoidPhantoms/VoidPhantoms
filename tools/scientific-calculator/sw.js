"use strict";
const CACHE_PREFIX="vp-prime-calculator-";
const CACHE_NAME=CACHE_PREFIX+"v12";
const THREE_URL="https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js";
const CORE=[
  "./",
  "./calculator.css?v=7",
  "./assistant.css?v=1",
  "./assistant.js?v=1",
  "./engine.js?v=4",
  "./modules.js?v=4",
  "./app.js?v=7",
  "./cosmic-background-loader.js",
  "./manifest.webmanifest",
  "./portfolio-styles.css",
  "./portfolio-prime.css",
  "./portfolio-cosmic-bg.js",
  "./portfolio-cosmic-bg.css",
  "./portfolio-motion.css",
  "./portfolio-brand-identity.css",
  "./calculator-logo.svg"
];
self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    await cache.addAll(CORE);
    const threeController=new AbortController();
    const threeTimeout=setTimeout(()=>threeController.abort(),3500);
    try{
      const three=await fetch(THREE_URL,{mode:"cors",cache:"no-cache",signal:threeController.signal});
      if(three.ok)await cache.put(THREE_URL,three.clone());
    }catch(_){/* The calculator remains functional without the optional 3D background. */}
    finally{clearTimeout(threeTimeout);}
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
  if(url.href===THREE_URL){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE_NAME),cached=await cache.match(THREE_URL);
      if(cached)return cached;
      try{const response=await fetch(request);if(response&&response.ok)cache.put(THREE_URL,response.clone()).catch(()=>{});return response;}
      catch(_){return Response.error();}
    })());
    return;
  }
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
      try{
        const response=await fetch(request);
        if(response&&response.ok)cache.put(request,response.clone()).catch(()=>{});
        return response;
      }catch(_){return (await cache.match(request))||Response.error();}
    })());
  }
});
