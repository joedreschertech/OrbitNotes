import {describe,expect,it} from 'vitest';
import {isScribble,scribbleErase} from './ink';
import type {Point,Stroke} from './types';

const p=(x:number,y:number,time=0):Point=>({x,y,time,pressure:.5});
const scratch=[p(0,0),p(60,4),p(0,8),p(60,12),p(0,16),p(60,20)];
const rotate=(points:Point[],angle:number)=>points.map(point=>({...point,x:point.x*Math.cos(angle)-point.y*Math.sin(angle),y:point.x*Math.sin(angle)+point.y*Math.cos(angle)}));
const star=Array.from({length:6},(_,i)=>p(200+100*Math.cos(-Math.PI/2+i*4*Math.PI/5),200+100*Math.sin(-Math.PI/2+i*4*Math.PI/5)));
const loops=Array.from({length:193},(_,i)=>p(200+60*Math.cos(i*Math.PI/32),200+20*Math.sin(i*Math.PI/32)));
const spiral=Array.from({length:257},(_,i)=>{const angle=i*Math.PI/32,radius=5+i*.3;return p(200+radius*Math.cos(angle),200+radius*Math.sin(angle));});

describe('deliberate scratch-out recognition preserves ordinary drawing',()=>{
 it('keeps stars, repeated loops and spirals',()=>{for(const shape of [star,loops,spiral])expect(isScribble(shape)).toBe(false);});
 it('preserves existing ink under an ordinary star',()=>{
  const original:Stroke={id:'existing',tool:'pen',color:'#243249',width:2,opacity:1,penStyle:'ballpoint',points:[p(170,100),p(170,300)]};
  expect(scribbleErase([original],star)).toEqual([original]);
 });
 it('rejects progressing cursive humps, wavy loops and broad hatching',()=>{
  const cursive=Array.from({length:193},(_,i)=>p(i*.5,50*Math.sin(i*Math.PI/32)));
  const wave=Array.from({length:193},(_,i)=>p(i,24*Math.sin(i*Math.PI/16)));
  const hatch=[p(0,0),p(15,60),p(30,0),p(45,60),p(60,0),p(75,60),p(90,0)];
  for(const shape of [cursive,wave,hatch])expect(isScribble(shape)).toBe(false);
 });
 it('preserves narrow tall cursive loop letters',()=>{
  const letters=Array.from({length:193},(_,i)=>p(i*15/64+5*Math.sin(i*Math.PI/32),30+30*Math.cos(i*Math.PI/32)));
  expect(isScribble(letters)).toBe(false);
 });
 it('keeps slow deliberate shading',()=>{expect(isScribble(scratch.map((point,i)=>({...point,time:i*900})))).toBe(false);});
 it('recognizes horizontal, vertical and diagonal retracing',()=>{for(const angle of [0,Math.PI/2,Math.PI/4,-Math.PI/3])expect(isScribble(rotate(scratch,angle))).toBe(true);});
 it('recognizes fast scratching but not an interrupted retrace',()=>{
  expect(isScribble(scratch.map((point,i)=>({...point,time:i*70})))).toBe(true);
  expect(isScribble(scratch.map((point,i)=>({...point,time:i*70+(i>2?2000:0)})))).toBe(false);
 });
 it('accepts rounded hand-drawn reversals',()=>{
  const rounded=Array.from({length:161},(_,i)=>{const angle=i*Math.PI/32;return p(100+40*Math.cos(angle),100+angle*1.5+7*Math.sin(angle*2),i*8);});
  for(const angle of [0,Math.PI/2,Math.PI/4])expect(isScribble(rotate(rounded,angle))).toBe(true);
 });
 it('accepts uneven scratches with small hand jitter at comfortable speed',()=>{
  const corners=[p(0,0),p(64,6),p(7,13),p(57,19),p(3,27),p(60,34)];
  const noisy=corners.slice(1).flatMap((end,index)=>{const start=corners[index];return Array.from({length:30},(_,i)=>{const t=i/30;return p(start.x+(end.x-start.x)*t+Math.sin(i*1.3)*.8,start.y+(end.y-start.y)*t+Math.sin(i*1.7)*1.1,(index*30+i)*11);});});
  expect(isScribble(noisy)).toBe(true);
 });
 it('accepts moderate-speed scratching without accepting slow shading',()=>{expect(isScribble(scratch.map((point,i)=>({...point,time:i*330})))).toBe(true);});
});
