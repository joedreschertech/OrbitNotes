import {describe,expect,it,vi} from 'vitest';
import {createZoomAnimator} from './zoom-animation';

function harness(reducedMotion=false){
 let value=1,time=0,id=0;const frames=new Map<number,(time:number)=>void>();
 const apply=vi.fn((next:number,_anchor?:{x:number;y:number})=>{value=next;});
 const animator=createZoomAnimator({read:()=>value,apply,now:()=>time,reducedMotion:()=>reducedMotion,requestFrame:callback=>{frames.set(++id,callback);return id;},cancelFrame:frame=>{frames.delete(frame);}});
 const advance=(elapsed:number)=>{time+=elapsed;const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(time));};
 return {animator,apply,advance,frames,value:()=>value};
}
describe('button zoom animation',()=>{
 it('interpolates through intermediate scales and ends exactly at the target',()=>{
  const h=harness();h.animator.animateTo(1.5);expect(h.value()).toBe(1);
  h.advance(90);expect(h.value()).toBeGreaterThan(1);expect(h.value()).toBeLessThan(1.5);
  h.advance(90);expect(h.value()).toBe(1.5);expect(h.frames.size).toBe(0);
 });
 it('accumulates rapid button taps against the destination without jumping',()=>{
  const h=harness();h.animator.step(.1);h.advance(45);const visible=h.value();
  h.animator.step(.1);h.animator.step(.1);expect(h.value()).toBe(visible);expect(h.animator.target()).toBeCloseTo(1.3);
  h.advance(180);expect(h.value()).toBeCloseTo(1.3);
 });
 it('can reverse direction and clamps destinations to the supported zoom range',()=>{
  const h=harness();h.animator.animateTo(99);expect(h.animator.target()).toBe(2.5);
  h.advance(90);h.animator.animateTo(-9);expect(h.animator.target()).toBe(.35);
  h.advance(180);expect(h.value()).toBe(.35);
 });
 it('cancels without applying another frame or changing the current paper position',()=>{
  const h=harness();h.animator.animateTo(2);h.advance(30);const visible=h.value();
  h.animator.cancel();h.advance(1000);expect(h.value()).toBe(visible);expect(h.frames.size).toBe(0);expect(h.animator.target()).toBe(visible);
 });
 it('honors reduced motion and ignores nonfinite requests',()=>{
  const h=harness(true);h.animator.animateTo(1.4);expect(h.value()).toBe(1.4);expect(h.frames.size).toBe(0);
  h.animator.animateTo(Number.NaN);h.animator.step(Number.POSITIVE_INFINITY);expect(h.value()).toBe(1.4);
 });
 it('carries the same viewport anchor through each frame',()=>{
  const h=harness(),anchor={x:400,y:320};h.animator.animateTo(1.3,anchor);h.advance(40);h.advance(140);
  expect(h.apply).toHaveBeenCalledWith(expect.any(Number),anchor);expect(h.apply.mock.calls.every(call=>call[1]===anchor)).toBe(true);
 });
});
