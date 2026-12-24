import {afterEach,describe,expect,it,vi} from 'vitest';
import {createImageCache} from './image-cache';

class FakeImage {
 naturalWidth=0;naturalHeight=0;src='';onload:(()=>void)|null=null;onerror:(()=>void)|null=null;
 removeAttribute=vi.fn();
 load(width=100,height=100){this.naturalWidth=width;this.naturalHeight=height;this.onload?.();}
 fail(){this.onerror?.();}
}
function setup(maxPixels=20_000_000,maxEntries=8){
 const images:FakeImage[]=[];
 const cache=createImageCache({maxPixels,maxEntries,createImage:()=>{const image=new FakeImage();images.push(image);return image as unknown as HTMLImageElement;}});
 return {cache,images};
}
afterEach(()=>vi.useRealTimers());
describe('decoded notebook image cache',()=>{
 it('deduplicates simultaneous loads and exposes only ready images',async()=>{
  vi.useFakeTimers();const {cache,images}=setup();
  const first=cache.prepareImages(['a','a']),second=cache.prepareImages(['a']);
  expect(images).toHaveLength(1);expect(cache.readyImage('a')).toBeUndefined();
  images[0].load();await Promise.all([first,second]);
  expect(cache.readyImage('a')).toBe(images[0]);expect(cache.size).toBe(1);
 });
 it('evicts least recently used decoded images by entry count',async()=>{
  vi.useFakeTimers();const {cache,images}=setup(20_000_000,2);
  for(const source of ['a','b']){const ready=cache.prepareImages([source]);images.at(-1)!.load();await ready;await vi.runAllTimersAsync();}
  cache.readyImage('a');const third=cache.prepareImages(['c']);images[2].load();await third;await vi.runAllTimersAsync();
  expect(cache.readyImage('a')).toBe(images[0]);expect(cache.readyImage('b')).toBeUndefined();expect(cache.readyImage('c')).toBe(images[2]);
  expect(images[1].removeAttribute).toHaveBeenCalledWith('src');expect(cache.size).toBe(2);
 });
 it('bounds a long PDF to the decoded pixel budget',async()=>{
  vi.useFakeTimers();const {cache,images}=setup();
  for(let page=0;page<30;page++){
   const ready=cache.prepareImages([`page-${page}`]);images.at(-1)!.load(1632,2688);await ready;await vi.runAllTimersAsync();
   expect(cache.decodedPixels).toBeLessThanOrEqual(20_000_000);expect(cache.size).toBeLessThanOrEqual(8);
  }
  expect(cache.size).toBe(4);expect(cache.readyImage('page-0')).toBeUndefined();expect(cache.readyImage('page-29')).toBe(images[29]);
 });
 it('protects every image in one prepared draw even when it exceeds the soft budget',async()=>{
  vi.useFakeTimers();const {cache,images}=setup(10_000,1);
  const ready=cache.prepareImages(['a','b']);images[0].load();images[1].load();await ready;
  expect(cache.readyImage('a')).toBe(images[0]);expect(cache.readyImage('b')).toBe(images[1]);
  await vi.runAllTimersAsync();expect(cache.size).toBe(1);
 });
 it('keeps visible pages pinned until their last owner releases them',async()=>{
  vi.useFakeTimers();const {cache,images}=setup(10_000,1),releaseFirst=cache.retainImages(['visible']),releaseSecond=cache.retainImages(['visible']);
  let ready=cache.prepareImages(['visible']);images[0].load();await ready;await vi.runAllTimersAsync();
  ready=cache.prepareImages(['other']);images[1].load();await ready;await vi.runAllTimersAsync();
  expect(cache.readyImage('visible')).toBe(images[0]);releaseFirst();expect(cache.readyImage('visible')).toBe(images[0]);
  releaseSecond();releaseSecond();expect(cache.size).toBe(1);
 });
 it('does not evict in-flight loads and allows retry after decode failure',async()=>{
  vi.useFakeTimers();const {cache,images}=setup(10_000,1);
  const broken=cache.prepareImages(['broken']);images[0].fail();await expect(broken).rejects.toThrow('could not be decoded');await vi.runAllTimersAsync();expect(cache.size).toBe(0);
  const retry=cache.prepareImages(['broken']),other=cache.prepareImages(['other']);images[2].load();await other;await vi.runAllTimersAsync();
  expect(cache.size).toBe(1);expect(images[1].removeAttribute).not.toHaveBeenCalled();images[1].load();await retry;expect(cache.readyImage('broken')).toBe(images[1]);await vi.runAllTimersAsync();expect(cache.size).toBe(1);
 });
});
