import {describe,expect,it} from 'vitest';
import {isScribble,scribbleErase} from './ink';
import {beginStabilization,stabilizePoint} from './stabilization';
import type {Point,Stroke} from './types';

const point=(x:number,y:number,time=0):Point=>({x,y,time,pressure:.5});
const stroke=(id:string,points:Point[]):Stroke=>({id,tool:'pen',color:'#243249',width:.5,opacity:1,penStyle:'ballpoint',points});
const corners=[[0,0],[60,4],[0,8],[60,12],[0,16],[60,20]];
const raw=corners.slice(1).flatMap(([x,y],index)=>{
 const [sx,sy]=corners[index];
 return Array.from({length:30},(_,sample)=>point(sx+(x-sx)*sample/30,sy+(y-sy)*sample/30,(index*30+sample)*11));
}).concat(point(60,20,1650));
const smooth=(points:Point[])=>{
 let state=beginStabilization(points[0]);
 return points.map(p=>{state=stabilizePoint(state,p,1);return state.point;});
};

describe('scribble erase follows actual Pencil contact with stabilization',()=>{
 it('recognizes an uneven five-sweep scratch without requiring perfect full-width retracing',()=>{
  const scratch=[[0,0],[90,7],[17,13],[83,22],[31,17],[76,31]].map(([x,y],i)=>point(x,y,1+i*85));
  const word=stroke('word',[point(40,-10),point(40,40)]),nearby=stroke('nearby',[point(130,-10),point(130,40)]);
  for(const angle of [0,Math.PI/4,Math.PI/2]){
   const rotate=(p:Point)=>({...p,x:p.x*Math.cos(angle)-p.y*Math.sin(angle),y:p.x*Math.sin(angle)+p.y*Math.cos(angle)});
   const targets=[{...word,points:word.points.map(rotate)},{...nearby,points:nearby.points.map(rotate)}];
   expect(scribbleErase(targets,scratch.map(rotate))).toEqual([targets[1]]);
  }
 });
 it('accepts a small repeated scratch across a tiny word but leaves a new empty-page scratch as ink',()=>{
  const scratch=[[0,0],[16,1],[1,2],[15,3],[2,4],[16,5]].map(([x,y],i)=>point(x,y,1+i*28));
  const target=stroke('tiny word',[point(8,-3),point(8,8)]),empty:Stroke[]=[];
  expect(scribbleErase([target],scratch,.8)).toEqual([]);
  expect(scribbleErase(empty,scratch,.8)).toBe(empty);
 });
 it('preserves overlapping circular and spiral writing instead of treating loops as erasing',()=>{
  const target=stroke('word',[point(30,-60),point(30,60)]),nearby=stroke('nearby',[point(160,-60),point(160,60)]);
  const loops=Array.from({length:97},(_,i)=>{const angle=i*Math.PI/24;return point(30+35*Math.cos(angle),24*Math.sin(angle),1+i*19);});
  const spiral=Array.from({length:121},(_,i)=>{const angle=i*Math.PI/24,radius=8+i*.22;return point(30+radius*Math.cos(angle),radius*Math.sin(angle),1+i*15);});
  const crossed=Array.from({length:121},(_,i)=>{const angle=i*Math.PI/24;return point(30+35*Math.sin(angle),22*Math.sin(angle*2),1+i*15);});
  for(const gesture of [loops,spiral,crossed])expect(scribbleErase([target,nearby],gesture)).toEqual([target,nearby]);
 });
 it('preserves short out-and-back letter strokes even when they touch existing writing',()=>{
  const target=stroke('word',[point(30,-20),point(30,20)]);
  const corners=[point(0,0,1),point(70,3,100),point(4,7,230)];
  const dense=[corners[0],...corners.slice(1).flatMap((end,index)=>Array.from({length:40},(_,i)=>{const start=corners[index],t=(i+1)/40;return point(start.x+(end.x-start.x)*t,start.y+(end.y-start.y)*t+Math.sin(t*Math.PI*4)*.5,start.time+(end.time-start.time)*t);} ))];
  for(const gesture of [corners,dense,[point(0,0,1),point(70,3,800),point(4,7,1800)]])expect(scribbleErase([target],gesture)).toEqual([target]);
  const underline=stroke('already written',[point(0,0),point(100,0)]);
  expect(scribbleErase([underline],[point(10,0,1),point(80,1,100),point(15,0,220)],2)).toEqual([underline]);
 });
 it('preserves a single circle and ordinary new writing even when it touches old ink',()=>{
  const original=[stroke('word',[point(30,-80),point(30,80)])];
  const circle=Array.from({length:49},(_,i)=>point(30+35*Math.cos(i*Math.PI/24),25*Math.sin(i*Math.PI/24),1+i*15));
  const checks=[[point(0,0,1),point(20,30,80),point(70,-10,160)],[point(0,0,1),point(70,0,130)]];
  for(const gesture of [circle,...checks])expect(scribbleErase(original,gesture)).toBe(original);
 });
 it('keeps a quick three-sweep stroke because it can be ordinary handwriting',()=>{
  const scratch=[point(0,0,1),point(90,14,100),point(12,-5,190),point(75,24,290)];
  const target=stroke('word',[point(35,-20),point(35,40)]),nearby=stroke('nearby',[point(120,-20),point(120,40)]);
  expect(scribbleErase([target,nearby],scratch)).toEqual([target,nearby]);
 });
 it('preserves short diagonal retracing with sparse and dense Pencil samples',()=>{
  const corners=[point(0,0,1),point(70,24,110),point(9,3,220),point(95,38,340),point(20,14,460)];
  const dense=[corners[0],...corners.slice(1).flatMap((end,index)=>Array.from({length:20},(_,i)=>{const start=corners[index],t=(i+1)/20;return point(start.x+(end.x-start.x)*t,start.y+(end.y-start.y)*t,start.time+(end.time-start.time)*t);} ))];
  const target=stroke('word',[point(40,-20),point(40,60)]);
  expect(scribbleErase([target],corners)).toEqual([target]);expect(scribbleErase([target],dense)).toEqual([target]);
 });
 it('preserves a four-sweep letter-like stroke ending on its original side',()=>{
  const scratch=[point(0,0,1),point(90,8,100),point(12,2,200),point(80,20,300),point(0,15,400)];
  const target=stroke('word',[point(40,-20),point(40,45)]);expect(scribbleErase([target],scratch)).toEqual([target]);
 });
 it('keeps ordinary fast overlapping writing and non-retracing gestures',()=>{
  const target=[stroke('word',[point(30,-100),point(30,150)])];
  const shapes=[[[0,0],[80,0]],[[0,0],[15,20],[80,-20]],[[0,0],[20,40],[40,0],[60,40],[80,0]],[[0,60],[0,0],[20,30],[40,0],[40,60]],[[0,0],[10,60],[20,30],[30,60],[40,0]],[[0,0],[15,60],[30,0],[45,60],[60,0],[75,60],[90,0]]];
  for(const vertices of shapes){const gesture=vertices.map(([x,y],i)=>point(x,y,1+i*70));expect(scribbleErase(target,gesture)).toBe(target);}
  const loops=Array.from({length:193},(_,i)=>point(30+35*Math.cos(i*Math.PI/32),25*Math.sin(i*Math.PI/32),1+i*4));
  const star=Array.from({length:6},(_,i)=>point(30+50*Math.cos(-Math.PI/2+i*4*Math.PI/5),50*Math.sin(-Math.PI/2+i*4*Math.PI/5),1+i*60));
  const cursive=Array.from({length:193},(_,i)=>point(i*15/64+5*Math.sin(i*Math.PI/32),30+30*Math.cos(i*Math.PI/32),1+i*4));
  for(const gesture of [star,cursive])expect(scribbleErase(target,gesture)).toBe(target);
  expect(scribbleErase(target,loops)).toEqual([]);
 });
 it('requires quick measured motion for forgiving scratches and leaves empty-page scribbles as ink',()=>{
  const scratch=[point(0,0,1),point(90,14,100),point(12,-5,190),point(75,24,290)];
  const target=[stroke('word',[point(35,-20),point(35,40)])],empty:Stroke[]=[];
  expect(scribbleErase(target,scratch.map(p=>({...p,time:p.time*15})))).toBe(target);
  expect(scribbleErase(empty,scratch)).toBe(empty);
 });
 it('erases ink touched by raw turnarounds even when maximum stabilization pulls rendered ink away',()=>{
  expect(isScribble(raw)).toBe(true);
  const target=stroke('right-turn',[point(60,3.8),point(60,4.2)]);
  const untouched=stroke('outside',[point(80,0),point(80,30)]);
  expect(scribbleErase([target,untouched],raw,.25,smooth(raw))).toEqual([untouched]);
 });
 it('includes the rendered scratch without connecting disjoint raw and rendered paths',()=>{
  const rendered=raw.map(p=>({...p,y:p.y+40}));
  const rawTarget=stroke('raw',[point(30,0),point(30,20)]);
  const visibleTarget=stroke('visible',[point(30,40),point(30,60)]);
  const gap=stroke('between-paths',[point(30,29),point(30,31)]);
  expect(scribbleErase([rawTarget,visibleTarget,gap],raw,.25,rendered)).toEqual([gap]);
 });
 it('leaves ordinary overlapping writing unchanged and preserves the same array',()=>{
  const original=[stroke('existing',[point(30,-20),point(30,60)])];
  const handwriting=[point(0,0),point(20,40),point(40,0),point(60,40),point(80,0)];
  expect(scribbleErase(original,handwriting,1,smooth(handwriting))).toBe(original);
 });
 it('removes every contacted stroke while preserving nearby ink in empty bounding-box space',()=>{
  const scratch=[point(0,0),point(100,3),point(0,6),point(100,9),point(0,12),point(100,15)];
  const a=stroke('a',[point(20,-10),point(20,25)]),b=stroke('b',[point(80,-10),point(80,25)]);
  const untouched=stroke('between-lines',[point(5,14),point(6,14)]);
  expect(scribbleErase([a,b,untouched],scratch,.25)).toEqual([untouched]);
 });
});
