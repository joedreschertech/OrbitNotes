import {describe,it,expect} from 'vitest';
import {canvasResolution} from './canvas-resolution';
import {PAGE_WIDTH,PAGE_HEIGHT} from './types';
describe('retina canvas backing resolution',()=>{
 it('uses physical pixel density and increases it when zoomed',()=>{
  expect(canvasResolution(PAGE_WIDTH,2)).toEqual({width:PAGE_WIDTH*2,height:PAGE_HEIGHT*2});
  expect(canvasResolution(PAGE_WIDTH*1.4,2).width).toBeGreaterThan(PAGE_WIDTH*2);
 });
 it('bounds large iPad canvases and invalid sizes',()=>{
  expect(canvasResolution(PAGE_WIDTH*8,3).height).toBeLessThanOrEqual(4096);
  const maximum=canvasResolution(PAGE_WIDTH*8,3);expect(maximum.width*maximum.height).toBeLessThanOrEqual(6_000_000);
  expect(canvasResolution(NaN,NaN)).toEqual({width:PAGE_WIDTH,height:PAGE_HEIGHT});
 });
});
