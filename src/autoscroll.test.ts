import {describe,it,expect} from 'vitest';
import {autoscrollVelocity} from './autoscroll';

describe('autoscroll velocity',()=>{
 it('keeps the ten pixel resting zone still',()=>{
  for(const distance of [-10,-2,0,2,10])expect(autoscrollVelocity(distance)).toBe(0);
 });
 it('moves in the pointer direction and increases with distance',()=>{
  expect(autoscrollVelocity(30)).toBeGreaterThan(0);
  expect(autoscrollVelocity(-30)).toBe(-autoscrollVelocity(30));
  expect(autoscrollVelocity(150)).toBeGreaterThan(autoscrollVelocity(30));
 });
 it('bounds extreme distances and ignores nonfinite coordinates',()=>{
  expect(autoscrollVelocity(100000)).toBe(12000);
  expect(autoscrollVelocity(-100000)).toBe(-12000);
  expect(autoscrollVelocity(NaN)).toBe(0);
  expect(autoscrollVelocity(Infinity)).toBe(0);
 });
 it('accelerates strongly farther away while keeping near-anchor control',()=>{
  expect(autoscrollVelocity(250)).toBeGreaterThan(6000);
  expect(autoscrollVelocity(250)).toBeGreaterThan(autoscrollVelocity(75)*6);
  expect(autoscrollVelocity(30)).toBeLessThan(200);
 });
});
