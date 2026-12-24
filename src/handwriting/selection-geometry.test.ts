import {describe,expect,it} from 'vitest';
import {selectionHandles,hitSelection,resizeSelection,type SelectionCorner} from './selection-geometry';
import type {Point,Stroke} from './types';
const p=(x:number,y:number):Point=>({x,y,pressure:.5,time:1});
const stroke:Stroke={id:'selected',tool:'pen',color:'#123456',width:2,opacity:1,penStyle:'ballpoint',points:[p(100,100),p(200,200)]};
const box={x:100,y:100,width:100,height:100};
describe('selection geometry',()=>{
 it('offers all four corner handles',()=>{expect(selectionHandles(box).map(handle=>handle.corner)).toEqual(['nw','ne','se','sw']);});
 it('keeps corner capture generous at every zoom level',()=>{
  for(const zoom of [.4,1,2.5])for(const handle of selectionHandles(box))expect(hitSelection(p(handle.x+15/zoom,handle.y),box,zoom)).toEqual({kind:'resize',corner:handle.corner});
 });
 it('moves the body and starts a new selection only well outside its padded box',()=>{
  expect(hitSelection(p(150,150),box,1)).toEqual({kind:'move'});
  expect(hitSelection(p(80,150),box,1)).toEqual({kind:'move'});
  expect(hitSelection(p(30,150),box,1)).toBeNull();
 });
 it.each<SelectionCorner>(['nw','ne','se','sw'])('resizes from %s with the opposite corner fixed',corner=>{
  const handle=selectionHandles(box).find(handle=>handle.corner===corner)!;
  const right=corner.includes('e'),bottom=corner.includes('s');
  const result=resizeSelection([stroke],['selected'],box,corner,handle,p(handle.x+(right?50:-50),handle.y+(bottom?100:-100)));
  const [a,b]=result[0].points;
  expect(Math.abs(b.x-a.x)).toBe(150);expect(Math.abs(b.y-a.y)).toBe(200);
  expect(right?a.x:b.x).toBe(right?100:200);expect(bottom?a.y:b.y).toBe(bottom?100:200);
  expect(stroke.points).toEqual([p(100,100),p(200,200)]);
 });
 it('does not change unselected ink and handles zero-width selections',()=>{
  const line={...stroke,points:[p(100,100),p(100,200)]},other={...stroke,id:'other'};
  const result=resizeSelection([line,other],['selected'],{...box,width:0},'se',p(109,209),p(140,250));
  expect(result[1]).toBe(other);expect(result[0].points.every(point=>Number.isFinite(point.x)&&Number.isFinite(point.y))).toBe(true);
 });
 it.each<SelectionCorner>(['nw','ne','se','sw'])('locks the original aspect ratio from %s while keeping its opposite corner fixed',corner=>{
  const wide={x:100,y:100,width:200,height:100};
  const selected={...stroke,points:[p(100,100),p(300,200)]};
  const handle=selectionHandles(wide).find(item=>item.corner===corner)!;
  const right=corner.includes('e'),bottom=corner.includes('s');
  const result=resizeSelection([selected],['selected'],wide,corner,handle,p(handle.x+(right?80:-80),handle.y+(bottom?10:-10)),true)[0];
  const[a,b]=result.points;
  expect((b.x-a.x)/(b.y-a.y)).toBeCloseTo(2);
  expect(b.x-a.x).toBeCloseTo(280);expect(b.y-a.y).toBeCloseTo(140);
  expect(right?a.x:b.x).toBe(right?100:300);expect(bottom?a.y:b.y).toBe(bottom?100:200);
 });
 it('shrinks proportionally to one uniform minimum scale and stays finite for degenerate selections',()=>{
  const wide={x:100,y:100,width:200,height:100};
  const selected={...stroke,points:[p(100,100),p(300,200)]};
  const [a,b]=resizeSelection([selected],['selected'],wide,'se',p(309,209),p(-1000,-1000),true)[0].points;
  expect(b.x-a.x).toBeCloseTo(4);expect(b.y-a.y).toBeCloseTo(2);
  const line={...stroke,points:[p(100,100),p(100,200)]};
  expect(resizeSelection([line],['selected'],{...box,width:0},'se',p(109,209),p(140,250),true)[0].points.every(point=>Number.isFinite(point.x)&&Number.isFinite(point.y))).toBe(true);
 });
});
