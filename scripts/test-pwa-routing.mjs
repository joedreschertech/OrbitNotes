import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const listeners=new Map(),matches=[],assetMatches=[];
const context={
 self:{location:{href:'https://notes.example/local/sw.js'},addEventListener:(type,handler)=>listeners.set(type,handler)},
 URL,Request,Response,
 caches:{match:async url=>{matches.push(url);return new Response('cached');},open:async()=>({match:async(request,options)=>{assetMatches.push([request.url,options.ignoreSearch]);return new Response('cached font');}})},
 fetch:async()=>{throw new Error('offline');},
};
const source=await fs.readFile(fileURLToPath(new URL('../public/sw.js',import.meta.url)),'utf8');
vm.runInNewContext(source.replace("['__JOENOTES_ASSETS__']",JSON.stringify(['index.html','notebook.html','assets/alternative.ttf'])),context);
const handle=listeners.get('fetch');
for(const [url,method] of [
 ['https://project.supabase.co/rest/v1/notes','GET'],
 ['https://notes.example/local/auth/token','GET'],
 ['https://notes.example/local/rest/notes','GET'],
 ['https://notes.example/local/storage/files','GET'],
 ['https://notes.example/local/functions/sync','GET'],
 ['https://notes.example/local/api/ai/status','GET'],
 ['https://notes.example/local/api/ai/usage','GET'],
 ['https://notes.example/local/api/ai/request','POST'],
 ['https://notes.example/local/index.html','POST'],
 ['https://notes.example/outside/index.html','GET'],
 ['https://notes.example/local/unknown.json','GET'],
]){
 let intercepted=false;
 handle({request:{url,method,mode:'cors'},respondWith:()=>{intercepted=true;}});
 assert.equal(intercepted,false,`${method} ${url} must use the normal network path`);
}
for(const relative of ['api/ai/status','api/ai/usage','auth/callback']){
 let intercepted=false;
 handle({request:{url:`https://notes.example/local/${relative}`,method:'GET',mode:'navigate'},respondWith:()=>{intercepted=true;}});
 assert.equal(intercepted,false,`Navigation to ${relative} must never fall back to a cached app page`);
}
for(const entry of ['index.html','notebook.html']){
 let response;
 handle({request:{url:`https://notes.example/local/${entry}`,method:'GET',mode:'navigate'},respondWith:promise=>{response=promise;}});
 assert.equal(await(await response).text(),'cached');
 assert.equal(matches.at(-1),`https://notes.example/local/${entry}`);
}
let fontResponse;
handle({request:{url:'https://notes.example/local/assets/alternative.ttf?v=1',method:'GET',mode:'cors'},respondWith:promise=>{fontResponse=promise;}});
assert.equal(await(await fontResponse).text(),'cached font');
assert.deepEqual(assetMatches,[['https://notes.example/local/assets/alternative.ttf?v=1',true]]);
console.log('PWA routing passed: Supabase/API/write requests bypass caching; both entry points recover offline.');
