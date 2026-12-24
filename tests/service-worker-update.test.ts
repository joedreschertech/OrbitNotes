import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
function serviceWorker(){
 const handlers:Record<string,(event:any)=>void>={};
 const active={match:vi.fn(async()=>new Response('current build')),put:vi.fn()},caches={open:vi.fn(async()=>active),match:vi.fn(async()=>new Response('old build'))};
 const self={location:{href:'https://notes.example/sw.js'},addEventListener:(type:string,callback:(event:any)=>void)=>{handlers[type]=callback;},skipWaiting:vi.fn(async()=>{})};
 const code=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8').replace("['__JOENOTES_ASSETS__']",JSON.stringify(['index.html','notebook.html','icons/icon-192.png']));
 vm.runInNewContext(code,{self,caches,URL,Response,Request,fetch:vi.fn(async()=>{throw Error('Offline');})});
 const request=async(path:string,mode='cors')=>{let result:Promise<Response>|undefined;handlers.fetch({request:{url:`https://notes.example${path}`,mode,method:'GET'},respondWith:(response:Promise<Response>)=>{result=response;}});return result;};
 return{handlers,self,caches,active,request};
}
describe('service worker updates',()=>{
 it('opens active-build HTML offline even while older caches still exist',async()=>{
  const worker=serviceWorker();expect(await(await worker.request('/','navigate'))?.text()).toBe('current build');expect(await(await worker.request('/notebook.html','navigate'))?.text()).toBe('current build');expect(worker.caches.match).not.toHaveBeenCalled();
 });
 it('prefers current stable assets but can still load an old window hashed module',async()=>{
  const worker=serviceWorker();expect(await(await worker.request('/icons/icon-192.png'))?.text()).toBe('current build');worker.active.match.mockResolvedValueOnce(undefined as never);expect(await(await worker.request('/assets/old-window-hash.js'))?.text()).toBe('old build');
 });
 it('never serves a cached release manifest or API response',async()=>{
  const worker=serviceWorker();expect(await worker.request('/release.json')).toBeUndefined();expect(await worker.request('/api/access')).toBeUndefined();expect(worker.caches.match).not.toHaveBeenCalled();
 });
 it('activates only on the explicit saved update message',()=>{
  const worker=serviceWorker(),waitUntil=vi.fn();worker.handlers.message({data:{type:'unknown'},waitUntil});expect(worker.self.skipWaiting).not.toHaveBeenCalled();worker.handlers.message({data:{type:'JOENOTES_ACTIVATE_UPDATE'},waitUntil});expect(worker.self.skipWaiting).toHaveBeenCalledOnce();expect(waitUntil).toHaveBeenCalledOnce();
 });
});
