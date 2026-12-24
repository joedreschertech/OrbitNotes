import {describe,expect,it} from 'vitest';
import {wheelNotebookZoom} from './zoom-input';
import {canvasViewport} from './canvas-resolution';
import {PAGE_WIDTH,PAGE_HEIGHT} from './types';
describe('smooth notebook wheel input',()=>{
 it('accumulates burst events from the requested scale rather than a stale render',()=>{
  let target=1;for(let i=0;i<10;i++)target=wheelNotebookZoom(target,5,0);
  expect(target).toBeCloseTo(Math.exp(-.1));
  expect(target).toBeLessThan(wheelNotebookZoom(1,5,0));
 });
 it('normalizes line/page deltas and bounds large wheel jumps',()=>{
  expect(wheelNotebookZoom(1,1,1)).toBeCloseTo(wheelNotebookZoom(1,16,0));
  expect(wheelNotebookZoom(1,1,2,800)).toBeCloseTo(wheelNotebookZoom(1,100,0));
  expect(wheelNotebookZoom(1,10000,0)).toBeGreaterThan(.8);
  expect(wheelNotebookZoom(.35,10,0)).toBe(.35);expect(wheelNotebookZoom(2.5,-10,0)).toBe(2.5);
 });
 it('ignores invalid deltas and never returns an invalid zoom',()=>{
  expect(wheelNotebookZoom(1,NaN,0)).toBe(1);expect(wheelNotebookZoom(NaN,20,0)).toBe(1);
 });
});
describe('scrolling backing-surface reuse',()=>{
 it('keeps the same raster crop through small scroll steps instead of reallocating per pixel',()=>{
  const root={left:0,top:0,width:834,height:900},page={left:0,top:-500,width:PAGE_WIDTH,height:PAGE_HEIGHT};
  const before=canvasViewport(page,root,2),after=canvasViewport({...page,top:-501},root,2);
  expect(after).toEqual(before);
 });
 it('reduces canvas reallocations during a long scroll while always covering the viewport',()=>{
  const root={left:0,top:0,width:834,height:900};let changes=0,previous='';
  for(let offset=400;offset<700;offset++){
   const page={left:0,top:-offset,width:PAGE_WIDTH*2,height:PAGE_HEIGHT*2};const viewport=canvasViewport(page,root,2);
   const raster=JSON.stringify(viewport);if(raster!==previous)changes++;previous=raster;
   expect(viewport.top).toBeLessThanOrEqual(offset);expect(viewport.top+viewport.cssHeight).toBeGreaterThanOrEqual(offset+root.height);
  }
  expect(changes).toBeLessThan(20);
 });
});
