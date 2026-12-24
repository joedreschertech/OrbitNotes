import {describe,it,expect} from 'vitest';
import {createTouchShortcuts} from './touch-shortcuts';
import {isCircleSelectionLoop,CIRCLE_HOLD_MS,circleHoldProgress} from './circle-selection';
import {scribbleErase} from './ink';
import type {Point,Stroke} from './types';
const p=(x:number,y:number,time=0):Point=>({x,y,time,pressure:.5});
const ink=(id:string,points:Point[]):Stroke=>({id,tool:'pen',penStyle:'ballpoint',color:'#123456',width:1,opacity:1,points});
describe('deliberate selection and undo intent',()=>{
 it('rejects small handwritten o and Q tails while accepting a genuine enclosing loop',()=>{
  const ellipse=(rx:number,ry:number)=>Array.from({length:65},(_,i)=>p(200+rx*Math.cos(i/32*Math.PI),200+ry*Math.sin(i/32*Math.PI),i*5));
  expect(isCircleSelectionLoop(ellipse(10,16))).toBe(false);
  expect(isCircleSelectionLoop([...ellipse(30,35),p(241,245)])).toBe(false);
  expect(isCircleSelectionLoop(ellipse(80,55))).toBe(true);
  expect(isCircleSelectionLoop([...ellipse(80,55),...ellipse(80,55)])).toBe(false);
 });
 it('requires a longer stationary dwell before circle selection and delays its indicator',()=>{
  expect(CIRCLE_HOLD_MS).toBeGreaterThanOrEqual(900);
  expect(circleHoldProgress(100,250)).toBeNull();expect(circleHoldProgress(100,500)).toBeGreaterThan(0);
 });
 it('undoes exactly on the second completed two-finger tap and consumes the pair',()=>{
  const shortcut=createTouchShortcuts();
  expect(shortcut.tap(2,100,{x:200,y:200})).toBeNull();
  expect(shortcut.tap(2,350,{x:206,y:204})).toBe('undo');
  expect(shortcut.tap(2,550,{x:206,y:204})).toBeNull();
  expect(shortcut.tap(2,800,{x:204,y:201})).toBe('undo');
 });
 it('does not join unrelated taps, movement, cancellation or different finger counts',()=>{
  const shortcut=createTouchShortcuts();
  shortcut.tap(2,100,{x:0,y:0});expect(shortcut.tap(2,1000,{x:0,y:0})).toBeNull();
  expect(shortcut.tap(2,1150,{x:150,y:0})).toBeNull();shortcut.cancel();
  expect(shortcut.tap(2,1250,{x:150,y:0})).toBeNull();expect(shortcut.tap(1,1300,{x:150,y:0})).toBeNull();
  expect(shortcut.tap(2,1350,{x:150,y:0})).toBeNull();expect(shortcut.tap(3,1450,{x:150,y:0})).toBe('redo');
 });
});
describe('scratch-out letter accessories',()=>{
 it('cleans separated i dots and small letter pieces attached to erased words while retaining nearby writing',()=>{
  const old=[ink('stem-a',[p(130,95),p(130,132)]),ink('stem-b',[p(155,95),p(155,132)]),ink('i-dot',[p(130,86)]),ink('small-r',[p(145,111),p(149,108),p(148,119)]),ink('neighbor-line',[p(130,55),p(130,70)]),ink('unrelated-dot',[p(104,114)])];
  const scratch=[[110,100],[180,106],[110,112],[180,118],[110,124],[180,130]].map(([x,y],i)=>p(x,y,1+i*70));
  expect(scribbleErase(old,scratch).map(s=>s.id)).toEqual(['neighbor-line','unrelated-dot']);
 });
});
