import {describe,it,expect} from 'vitest';
import {canvasViewport} from './canvas-resolution';
import {PAGE_WIDTH,PAGE_HEIGHT} from './types';
describe('visible ink backing surface',()=>{
 it('retains retina detail at maximum zoom without allocating a whole-page bitmap',()=>{
  const size=canvasViewport({left:-800,top:-1700,width:PAGE_WIDTH*2.5,height:PAGE_HEIGHT*2.5},{left:0,top:0,width:834,height:1000},2);
  expect(size.pixelWidth/size.cssWidth).toBeCloseTo(2,2);
  expect(size.pixelHeight/size.cssHeight).toBeCloseTo(2,2);
  expect(size.pixelWidth*size.pixelHeight).toBeLessThanOrEqual(6_000_000);
  expect(size.left).toBeLessThanOrEqual(800);expect(size.top).toBeLessThanOrEqual(1700);
  expect(size.left+size.cssWidth).toBeGreaterThanOrEqual(1634);
  expect(size.top+size.cssHeight).toBeGreaterThanOrEqual(2700);
 });
 it('keeps page-coordinate translation exact while clipping the visible surface',()=>{
  const size=canvasViewport({left:-400,top:-1000,width:PAGE_WIDTH*2,height:PAGE_HEIGHT*2},{left:0,top:100,width:700,height:800},2);
  expect(size.x).toBe(size.left/2);expect(size.y).toBe(size.top/2);
  expect(size.width).toBe(size.cssWidth/2);expect(size.height).toBe(size.cssHeight/2);
 });
 it('bounds retina surfaces on large screens and supports offscreen pages cheaply',()=>{
  const huge=canvasViewport({left:0,top:0,width:4000,height:7000},{left:0,top:0,width:4000,height:7000},4);
  expect(huge.pixelWidth*huge.pixelHeight).toBeLessThanOrEqual(6_000_000);expect(huge.pixelHeight).toBeLessThanOrEqual(4096);
  const hidden=canvasViewport({left:0,top:5000,width:816,height:1344},{left:0,top:0,width:834,height:1000},2);
  expect(hidden.pixelWidth*hidden.pixelHeight).toBeLessThan(10);
 });
});
