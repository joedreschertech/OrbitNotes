import {describe,it,expect} from 'vitest';
import {scribbleErase} from './ink';
import type {Point,Stroke} from './types';

const p=(x:number,y:number,time=0):Point=>({x,y,time,pressure:.5});
const ink=(id:string,x:number):Stroke=>({id,tool:'pen',penStyle:'ballpoint',color:'#243249',width:1,opacity:1,points:[p(x,-35),p(x,35)]});
function loops(count:number,step=0,samples=32,distortion=0):Point[]{
 return Array.from({length:count*samples+1},(_,i)=>{const angle=i/samples*Math.PI*2,r=20+distortion*Math.sin(angle*1.7);return p(i/samples*step+r*Math.cos(angle),14*Math.sin(angle)+distortion*Math.sin(angle*2.3),1+i*9);});
}
const rotate=(points:Point[],angle:number)=>points.map(point=>({...point,x:point.x*Math.cos(angle)-point.y*Math.sin(angle),y:point.x*Math.sin(angle)+point.y*Math.cos(angle)}));

describe('connected circular scratch-out',()=>{
 it('erases every contacted old stroke under three or more overlapping circles',()=>{
  for(const count of [3,4,6])for(const step of [0,12,24])for(const samples of [8,32,96]){
   const gesture=loops(count,step,samples),old=[ink('a',0),ink('b',24),ink('nearby',180)];
   const expected=step===0?[old[1],old[2]]:[old[2]];
   expect(scribbleErase(old,gesture,.8),`loops=${count}, advance=${step}, samples=${samples}`).toEqual(expected);
  }
 });
 it('accepts imperfect circular scrubbing in any orientation',()=>{
  const gesture=loops(5,14,32,3),old=[ink('a',10),ink('b',40),ink('nearby',180)];
  for(const angle of [0,Math.PI/4,Math.PI/2,-Math.PI/3]){
   const rotated=old.map(stroke=>({...stroke,points:rotate(stroke.points,angle)}));
   expect(scribbleErase(rotated,rotate(gesture,angle),1)).toEqual([rotated[2]]);
  }
 });
 it('accepts a continuous row of adjacent broad circles across words',()=>{
  for(const step of [40,48,52]){
   const old=[ink('a',12),ink('b',60),ink('far',600)];
   expect(scribbleErase(old,loops(4,step),.8)).toEqual([old[2]]);
  }
 });
 it('keeps a new empty-page circular scribble as ink and preserves the source when nothing is touched',()=>{
  const empty:Stroke[]=[],far=[ink('far',180)];
  expect(scribbleErase(empty,loops(5,15))).toBe(empty);
  expect(scribbleErase(far,loops(5,15))).toBe(far);
 });
 it('keeps single and double circles, narrow cursive loops and widely separated circles as writing',()=>{
  const old=[ink('old',0)];
  for(const count of [1,2])expect(scribbleErase(old,loops(count))).toBe(old);
  const cursive=Array.from({length:193},(_,i)=>p(i*15/64+5*Math.sin(i*Math.PI/32),30+30*Math.cos(i*Math.PI/32),1+i*4));
  expect(scribbleErase(old,cursive)).toBe(old);
  expect(scribbleErase(old,loops(4,160))).toBe(old);
  const incomplete=Array.from({length:97},(_,i)=>{const angle=i/96*Math.PI*5.5;return p(30+(58+8*Math.sin(angle*1.7))*Math.cos(angle),(30+5*Math.cos(angle*2.1))*Math.sin(angle),1+i*12);});
  expect(scribbleErase(old,incomplete)).toBe(old);
 });
 it('does not convert slow looping or a long paused drawing into an erase gesture',()=>{
  const old=[ink('old',0)],gesture=loops(4,12);
  expect(scribbleErase(old,gesture.map(point=>({...point,time:point.time*20})))).toBe(old);
  expect(scribbleErase(old,gesture.map((point,index)=>({...point,time:point.time+(index>50?1800:0)})))).toBe(old);
 });
});
