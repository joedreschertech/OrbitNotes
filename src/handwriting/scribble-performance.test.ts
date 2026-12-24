import {describe,expect,it} from 'vitest';
import {eraseStrokes,scribbleErase} from './ink';
import type {Point,Stroke} from './types';
const point=(x:number,y:number,time=1):Point=>({x,y,time,pressure:.5});
function scribble():Point[]{return Array.from({length:161},(_,i)=>{const angle=i/32*Math.PI*2;return point(250+i/32*20+(24+2*Math.sin(angle*1.7))*Math.cos(angle),270+22*Math.sin(angle)+2*Math.sin(angle*2.3),i*5);});}
function stroke(id:string,points:Point[],overrides:Partial<Stroke>={}):Stroke{return{id,tool:'pen',penStyle:'ballpoint',width:2,color:'#123456',opacity:1,points,...overrides};}
describe('scribble contact broad phase',()=>{
 it('erases on a dense 2,000-stroke page without a perceptible completion pause',()=>{
  const ink=Array.from({length:2000},(_,i)=>stroke(`word-${i}`,Array.from({length:30},(_,j)=>point(20+i%40*18+j*.5,80+Math.floor(i/40)*25+Math.sin(j)*4,j))));
  const start=performance.now(),result=scribbleErase(ink,scribble(),1.2),elapsed=performance.now()-start;
  expect(result.length).toBeLessThan(ink.length);expect(result.length).toBeGreaterThan(1950);
  expect(elapsed).toBeLessThan(150);
 });
 it('matches exact swept-contact erasing for pressure, tilted graphite, curves, dots and shapes',()=>{
  const contact=scribble(),swept=contact.map(p=>({...p,x:p.x+120}));
  const ink=Array.from({length:80},(_,i)=>stroke(`stroke-${i}`,Array.from({length:8},(_,j)=>({...point(200+i%16*17+j*2,210+Math.floor(i/16)*27+Math.sin(j)*12,j),pressure:j%2?1:.05,tiltX:j%2?0:85,tiltY:j%2?85:0})),{tool:i%4===0?'pencil':i%4===1?'highlighter':i%4===2?'shape':'pen',width:1+i%9,penStyle:i%3===0?'brush':i%3===1?'fountain':'ballpoint',lineStyle:i%5===0?'dotted':'solid'}));
  const raw=eraseStrokes(ink,contact,1.2,'stroke'),painted=eraseStrokes(ink,swept,1.2,'stroke'),remaining=new Set(raw.filter(item=>painted.includes(item)));
  expect(scribbleErase(ink,contact,1.2,swept).map(item=>item.id)).toEqual(ink.filter(item=>remaining.has(item)).map(item=>item.id));
 });
 it('preserves ink between separate raw and stabilized paths and returns the original array when no ink touches',()=>{
  const contact=scribble(),painted=contact.map(p=>({...p,x:p.x+400})),untouched=stroke('gap',[point(470,250),point(470,290)]),tape=stroke('tape',[point(300,250),point(300,290)],{tool:'tape',width:30});
  const ink=[untouched,tape];expect(scribbleErase(ink,contact,1.2,painted)).toBe(ink);
 });
});
