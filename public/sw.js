const BUILD='__JOENOTES_BUILD__';
const CACHE=`joenotes-offline-${BUILD}`;
const PREPARED_ASSETS=['__JOENOTES_ASSETS__'];
const scope=new URL('./',self.location.href);
const assetPaths=new Set(PREPARED_ASSETS.map(asset=>new URL(asset,scope).pathname));
const appURL=new URL('index.html',scope).href;
const notebookURL=new URL('notebook.html',scope).href;

self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  const assets=PREPARED_ASSETS.filter(asset=>!asset.startsWith('__'));
  if(!assets.length)throw new Error('Build OrbitNotes before preparing offline use.');
  await cache.addAll(assets.map(asset=>new Request(new URL(asset,scope),{cache:'reload'})));
 })());
 // Wait for writing windows to close unless the saved update action requests activation.
});
self.addEventListener('message',event=>{
 // Activation is requested only after the visible update action saves the vault.
 if(event.data?.type==='JOENOTES_ACTIVATE_UPDATE')event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const names=await caches.keys();
  // Other open writing windows can still need their previous hashed modules.
  const old=names.filter(name=>name.startsWith('joenotes-offline-')&&name!==CACHE);
  await Promise.all(old.slice(0,-3).map(name=>caches.delete(name)));
  await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 // Hosted AI and Supabase requests always use the network, including direct navigations.
 if(request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 const relative=url.pathname.slice(scope.pathname.length);
 if(relative==='release.json'||relative.startsWith('api/')||relative.startsWith('rest/')||relative.startsWith('auth/')||relative.startsWith('storage/')||relative.startsWith('functions/'))return;
 if(request.mode==='navigate'){
  event.respondWith((async()=>{
   try{const response=await fetch(request);if(response.ok)return response;}catch{}
   const cache=await caches.open(CACHE),cached=await cache.match(relative==='notebook.html'?notebookURL:appURL);
   return cached||new Response('Open OrbitNotes once while online to prepare offline writing.',{status:503,headers:{'Content-Type':'text/plain'}});
  })());
  return;
 }
 if(!assetPaths.has(url.pathname)&&!relative.startsWith('assets/'))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE),cached=await cache.match(request,{ignoreSearch:true})||(relative.startsWith('assets/')?await caches.match(request,{ignoreSearch:true}):undefined);
  if(cached)return cached;
  const response=await fetch(request);
  if(response.ok&&response.type!=='opaque')await cache.put(request,response.clone());
  return response;
 })());
});
