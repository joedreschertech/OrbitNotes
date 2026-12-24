import {describe,expect,it} from 'vitest';
import {resizeRecognizedShape} from './shape-recognition';
import type {Point,Stroke} from './types';
const point=(x:number,y:number):Point=>({x,y,pressure:.5,time:1});
const shape:Stroke={id:'shape',tool:'pen',color:'#123456',width:2,opacity:1,penStyle:'ballpoint',shape:'rectangle',points:[point(100,100),point(300,100),point(300,200),point(100,200),point(100,100)]};
describe('recognized shape resize',()=>{
 it('keeps a held closed shape proportional when Shift is held',()=>{
  const next=resizeRecognizedShape(shape,point(380,210),point(300,200),true);
  expect(next.points[2].x).toBeCloseTo(380);expect(next.points[2].y).toBeCloseTo(240);
  expect(next.points[0]).toEqual(shape.points[0]);expect(shape.points[2]).toEqual(point(300,200));
 });
 it('retains independent shape stretching without Shift and uniform minimum sizes with Shift',()=>{
  const next=resizeRecognizedShape(shape,point(380,210),point(300,200));
  expect(next.points[2]).toEqual(point(380,210));
  const small=resizeRecognizedShape(shape,point(-1000,-1000),point(300,200),true);
  expect(small.points[2]).toEqual(point(108,104));
 });
 it('keeps open-line movement and degenerate closed shapes finite',()=>{
  const line={...shape,shape:'line' as const,points:[point(100,100),point(200,200)]};
  expect(resizeRecognizedShape(line,point(300,250),undefined,true).points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))).toBe(true);
  const zero={...shape,points:[point(100,100),point(100,200)]};
  expect(resizeRecognizedShape(zero,point(200,300),undefined,true).points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))).toBe(true);
 });
});
