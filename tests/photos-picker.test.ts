import {describe,it,expect,vi} from 'vitest';
import {createRequire} from 'node:module';
const {createPhotosPicker}=createRequire(import.meta.url)('../desktop/photos-picker.cjs');
const image={src:'data:image/jpeg;base64,/9j/AA==',alt:'Photo'};
describe('native Photos picker boundary',()=>{
 it('rejects a batch that would overflow the existing vault before insertion',async()=>{
  const run=async()=>({stdout:JSON.stringify({ok:true,images:[image]})});
  const full=createPhotosPicker({executable:'/app/PhotosPicker',run,platform:'darwin',availableBytes:()=>100});
  expect(await full.pick()).toEqual({ok:false,error:expect.stringContaining('too large to save')});
  const space=createPhotosPicker({executable:'/app/PhotosPicker',run,platform:'darwin',availableBytes:()=>10000});
  expect((await space.pick()).ok).toBe(true);
 });
 it('only launches the bundled helper and validates selected embedded images',async()=>{
  const run=vi.fn(async()=>({stdout:JSON.stringify({ok:true,images:[image]})}));
  const picker=createPhotosPicker({executable:'/app/PhotosPicker',run,platform:'darwin'});
  expect(await picker.pick()).toEqual({ok:true,images:[image]});
  expect(run).toHaveBeenCalledWith('/app/PhotosPicker',[],expect.objectContaining({maxBuffer:15_000_000}));
 });
 it('treats user cancellation as a normal empty result',async()=>{
  const picker=createPhotosPicker({executable:'/app/PhotosPicker',run:async()=>({stdout:JSON.stringify({ok:true,canceled:true,images:[]})}),platform:'darwin'});
  expect(await picker.pick()).toEqual({ok:true,canceled:true,images:[]});
 });
 it('returns a clear permission message while keeping arbitrary helper output private',async()=>{
  const make=(result:unknown)=>createPhotosPicker({executable:'/app/PhotosPicker',platform:'darwin',run:async()=>({stdout:JSON.stringify(result)})});
  expect(await make({ok:false,error:'Allow Photos access in System Settings.'}).pick()).toEqual({ok:false,error:'Allow Photos access in System Settings.'});
  for(const result of [{ok:true,images:[{src:'file:///private',alt:'bad'}]},{ok:true,images:new Array(6).fill(image)},{ok:true,images:[{...image,alt:'a'.repeat(501)}]},null,{ok:true,images:[{src:'data:image/jpeg;base64,'+'A'.repeat(2_800_001),alt:''}]}]){
   expect((await make(result).pick()).ok).toBe(false);
  }
 });
 it('coalesces concurrent requests into one native picker',async()=>{
  let finish!:(value:unknown)=>void;
  const run=vi.fn(()=>new Promise(resolve=>{finish=resolve;}));
  const picker=createPhotosPicker({executable:'/app/PhotosPicker',run,platform:'darwin'});
  const a=picker.pick(),b=picker.pick();
  expect(run).toHaveBeenCalledTimes(1);
  finish({stdout:JSON.stringify({ok:true,images:[image]})});
  expect(await a).toEqual(await b);
 });
 it('handles missing helpers and unsupported platforms without exposing process errors',async()=>{
  const picker=createPhotosPicker({executable:'/app/PhotosPicker',platform:'darwin',run:async()=>{throw Error('private details');}});
  const result=await picker.pick();expect(result.ok).toBe(false);expect(result.error).not.toContain('private details');
  expect((await createPhotosPicker({platform:'linux'}).pick()).ok).toBe(false);
 });
 it('rejects malformed output safely and allows reopening after failure',async()=>{
  const run=vi.fn().mockResolvedValueOnce({stdout:'broken'}).mockResolvedValueOnce({stdout:JSON.stringify({ok:true,images:[]})});
  const picker=createPhotosPicker({executable:'/app/PhotosPicker',run,platform:'darwin'});
  expect((await picker.pick()).ok).toBe(false);expect((await picker.pick()).ok).toBe(true);
 });
});
