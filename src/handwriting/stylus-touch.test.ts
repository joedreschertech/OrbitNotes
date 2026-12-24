import {describe,expect,it,vi} from 'vitest';
import {bindStylusTouch} from './stylus-touch';

type Contact={identifier:number;clientX:number;clientY:number;touchType?:string;force?:number;target?:EventTarget};
function setup(){
 const view=new EventTarget(),doc=new EventTarget() as EventTarget&{defaultView:EventTarget;hidden:boolean};
 const canvas=new EventTarget() as EventTarget&{ownerDocument:typeof doc};
 doc.defaultView=view;doc.hidden=false;canvas.ownerDocument=doc;
 let active:number|null=null;
 const start=vi.fn((event:PointerEvent)=>{active=event.pointerId;}),move=vi.fn();
 const end=vi.fn((_event:PointerEvent)=>{active=null;}),cancel=vi.fn((_event:PointerEvent)=>{active=null;});
 const binding=bindStylusTouch(canvas as unknown as HTMLCanvasElement,{start,move,end,cancel,getActivePointer:()=>active});
 const touch=(type:string,contacts:Contact[],time=10,target:EventTarget=canvas)=>{
  const event=new Event(type,{bubbles:true,cancelable:true});
  Object.defineProperties(event,{changedTouches:{value:contacts.map(contact=>({target:canvas,...contact}))},timeStamp:{value:time}});
  target.dispatchEvent(event);return event;
 };
 const pointer=(type:string,id:number,time:number,x=100,y=200)=>{
  const event=new Event(type,{bubbles:true,cancelable:true});
  Object.defineProperties(event,{pointerType:{value:'pen'},pointerId:{value:id},clientX:{value:x},clientY:{value:y},timeStamp:{value:time}});
  if(type==='pointerdown')active=id;
  else active=null;
  (type==='pointerdown'?canvas:view).dispatchEvent(event);
 };
 const pen=(identifier=1,x=100,y=200,force=.4):Contact=>({identifier,clientX:x,clientY:y,touchType:'stylus',force});
 return {binding,touch,pointer,pen,start,move,end,cancel,canvas,view,doc,setActive:(id:number|null)=>{active=id;}};
}

describe('strict native stylus touch transport',()=>{
 it('retains a complete short contact with no pointer events',()=>{
  const s=setup();const down=s.touch('touchstart',[s.pen()],10);
  expect(down.defaultPrevented).toBe(true);expect(s.start).toHaveBeenCalledTimes(1);
  const id=s.binding.activePointerId();expect(id).toBeLessThan(0);expect(s.binding.ownsPointer(id!)).toBe(true);
  const moved=s.touch('touchmove',[s.pen(1,110,210)],11,s.view);
  expect(moved.defaultPrevented).toBe(true);expect(s.move.mock.calls[0][0]).toMatchObject({type:'pointermove',pointerType:'pen',pointerId:id,clientX:110,clientY:210,buttons:1,pressure:.4,timeStamp:11});
  const up=s.touch('touchend',[s.pen(1,120,220,0)],12,s.view);
  expect(up.defaultPrevented).toBe(true);expect(s.end).toHaveBeenCalledTimes(1);
  expect(s.binding.isActive()).toBe(false);expect(s.binding.activePointerId()).toBeNull();expect(s.binding.ownsPointer(id!)).toBe(false);
 });
 it('adopts a pointer that started first and does not duplicate its down',()=>{
  const s=setup();s.pointer('pointerdown',81,10);s.touch('touchstart',[s.pen()],10);
  expect(s.start).not.toHaveBeenCalled();expect(s.binding.activePointerId()).toBe(81);expect(s.binding.ownsPointer(81)).toBe(true);
  s.touch('touchmove',[s.pen(1,115)],12,s.view);expect(s.move.mock.calls[0][0].pointerId).toBe(81);
  s.touch('touchend',[s.pen(1,125)],15,s.view);expect(s.end).toHaveBeenCalledTimes(1);
 });
 it('remains authoritative through pointer cancellation and zero touch force',()=>{
  const s=setup();s.pointer('pointerdown',81,10);s.touch('touchstart',[s.pen()],10);
  s.pointer('pointercancel',81,12);s.touch('touchmove',[s.pen(1,115,220,0)],13,s.view);
  expect(s.binding.isActive()).toBe(true);expect(s.move.mock.calls[0][0]).toMatchObject({pointerId:81,buttons:1,pressure:.5});
  s.touch('touchend',[s.pen(1,125,220,0)],15,s.view);expect(s.end).toHaveBeenCalledTimes(1);expect(s.cancel).not.toHaveBeenCalled();
 });
 it('does not lose rapid native contacts when the pointer channel misses alternating letters',()=>{
  const s=setup();
  for(let i=0;i<100;i++){
   const time=10+i*3;if(i%2===0)s.pointer('pointerdown',81,time,100+i,200);
   s.touch('touchstart',[s.pen(i,100+i)],time);s.touch('touchend',[s.pen(i,101+i)],time+1,s.view);
  }
  expect(s.start).toHaveBeenCalledTimes(50);expect(s.end).toHaveBeenCalledTimes(100);expect(s.cancel).not.toHaveBeenCalled();
 });
 it('uses native identifiers so an older end cannot close the next letter',()=>{
  const s=setup();s.touch('touchstart',[s.pen(1)],10);s.touch('touchstart',[s.pen(2,130)],11);
  expect(s.cancel).toHaveBeenCalledTimes(1);expect(s.start).toHaveBeenCalledTimes(2);
  const id=s.binding.activePointerId();s.touch('touchend',[s.pen(1)],12,s.view);
  expect(s.binding.activePointerId()).toBe(id);expect(s.end).not.toHaveBeenCalled();
  s.touch('touchend',[s.pen(2,140)],13,s.view);expect(s.end).toHaveBeenCalledTimes(1);
 });
 it('never cancels ordinary fingers even when they report positive force',()=>{
  const s=setup();
  for(const type of ['touchstart','touchmove','touchend','touchcancel']){
   const event=s.touch(type,[{identifier:1,clientX:100,clientY:200,force:1}],10,type==='touchstart'?s.canvas:s.view);
   expect(event.defaultPrevented).toBe(false);
  }
  expect(s.start).not.toHaveBeenCalled();expect(s.move).not.toHaveBeenCalled();expect(s.end).not.toHaveBeenCalled();expect(s.cancel).not.toHaveBeenCalled();
 });
 it('does not finish a stylus when an unrelated finger lifts',()=>{
  const s=setup();s.touch('touchstart',[s.pen()],10);
  const event=s.touch('touchend',[{identifier:2,clientX:150,clientY:220}],11,s.view);
  expect(event.defaultPrevented).toBe(false);expect(s.binding.isActive()).toBe(true);expect(s.end).not.toHaveBeenCalled();
 });
 it('cancels a native interrupted contact using its last real sample',()=>{
  const s=setup();s.touch('touchstart',[s.pen()],10);s.touch('touchmove',[s.pen(1,110)],11,s.view);
  s.touch('touchcancel',[s.pen(1,800)],12,s.view);
  expect(s.cancel.mock.calls[0][0]).toMatchObject({type:'pointercancel',clientX:110,timeStamp:12});expect(s.binding.isActive()).toBe(false);
 });
 it('flushes on disposal and removes every native listener',()=>{
  const s=setup();s.touch('touchstart',[s.pen()],10);s.binding.dispose();
  expect(s.cancel).toHaveBeenCalledTimes(1);expect(s.binding.isActive()).toBe(false);
  expect(s.touch('touchstart',[s.pen(2)],20).defaultPrevented).toBe(false);
  s.touch('touchmove',[s.pen()],21,s.view);s.touch('touchend',[s.pen()],22,s.view);
  expect(s.start).toHaveBeenCalledTimes(1);expect(s.move).not.toHaveBeenCalled();expect(s.end).not.toHaveBeenCalled();
 });
 it('deduplicates a delayed touch channel only within the actual completed pointer contact',()=>{
  const s=setup();s.pointer('pointerdown',81,10);s.pointer('pointerup',81,12);
  s.touch('touchstart',[s.pen()],10);s.touch('touchmove',[s.pen(1,110)],11,s.view);s.touch('touchend',[s.pen(1,115)],12,s.view);
  expect(s.start).not.toHaveBeenCalled();expect(s.move).not.toHaveBeenCalled();expect(s.end).not.toHaveBeenCalled();
  // The next contact at the same position has its own timestamp; no cooldown.
  s.touch('touchstart',[s.pen(2)],12.1);s.touch('touchend',[s.pen(2,120)],12.2,s.view);
  expect(s.start).toHaveBeenCalledTimes(1);expect(s.end).toHaveBeenCalledTimes(1);
 });
 it('does not mistake a different contact location for a delayed duplicate',()=>{
  const s=setup();s.pointer('pointerdown',81,10);s.pointer('pointerup',81,12);
  s.touch('touchstart',[s.pen(2,130)],11);expect(s.start).toHaveBeenCalledTimes(1);
 });
 it('does not discard native touch motion after the pointer transport was canceled first',()=>{
  const s=setup();s.pointer('pointerdown',81,10);s.pointer('pointercancel',81,12);
  s.touch('touchstart',[s.pen()],10);s.touch('touchmove',[s.pen(1,150)],13,s.view);s.touch('touchend',[s.pen(1,170)],14,s.view);
  expect(s.start).toHaveBeenCalledTimes(1);expect(s.move).toHaveBeenCalledTimes(1);expect(s.end).toHaveBeenCalledTimes(1);
 });
 it('ignores repeated starts for one native identifier and converts coordinates without mutation',()=>{
  const s=setup(),contact=s.pen();Object.freeze(contact);
  s.touch('touchstart',[contact],10);s.touch('touchstart',[contact],10);
  expect(s.start).toHaveBeenCalledTimes(1);expect(s.start.mock.calls[0][0].getCoalescedEvents()).toEqual([]);
 });
 it('recognizes a fresh contact even if Safari reuses an identifier after a missing end',()=>{
  const s=setup();s.touch('touchstart',[s.pen(1)],10);s.touch('touchmove',[s.pen(1,110)],11,s.view);
  s.touch('touchstart',[s.pen(1,140)],15);
  expect(s.cancel).toHaveBeenCalledTimes(1);expect(s.start).toHaveBeenCalledTimes(2);
  s.touch('touchend',[s.pen(1,110)],12,s.view);expect(s.binding.isActive()).toBe(true);
  s.touch('touchend',[s.pen(1,150)],16,s.view);expect(s.end).toHaveBeenCalledTimes(1);
 });
 it('maps a later pointer transport onto the native touch contact without losing coalesced samples',()=>{
  const s=setup();s.touch('touchstart',[s.pen()],10);const preventDefault=vi.fn();
  const event={pointerId:81,pointerType:'pen',clientX:120,timeStamp:12,buttons:1,pressure:.4,preventDefault,getCoalescedEvents:()=>[{pointerId:81,pointerType:'pen',clientX:115,timeStamp:11}]} as unknown as PointerEvent;
  const mapped=s.binding.mapPointer(event);
  expect(mapped.pointerId).toBe(s.binding.activePointerId());expect(mapped.clientX).toBe(120);expect(mapped.timeStamp).toBe(12);
  expect(mapped.getCoalescedEvents()[0]).toMatchObject({pointerId:s.binding.activePointerId(),clientX:115,timeStamp:11});
  mapped.preventDefault();expect(preventDefault).toHaveBeenCalledTimes(1);expect(event.pointerId).toBe(81);
  expect(s.binding.mapPointer({...event,pointerType:'touch'})).toMatchObject({pointerId:81});
 });
 it.each(['blur','pagehide','hidden'])('flushes %s without leaving a stuck native contact',reason=>{
  const s=setup();s.touch('touchstart',[s.pen()],10);
  if(reason==='hidden'){s.doc.hidden=true;s.doc.dispatchEvent(new Event('visibilitychange'));}
  else s.view.dispatchEvent(new Event(reason));
  expect(s.cancel).toHaveBeenCalledTimes(1);expect(s.binding.isActive()).toBe(false);
  s.touch('touchstart',[s.pen(2)],20);expect(s.start).toHaveBeenCalledTimes(2);
 });
 it('leaves a native touch targeting another surface alone',()=>{
  const s=setup(),other=new EventTarget();
  const event=s.touch('touchstart',[{...s.pen(),target:other}],10);
  expect(event.defaultPrevented).toBe(false);expect(s.start).not.toHaveBeenCalled();
 });
 it('ignores a completed old touch stream without adopting or ending a newer pointer',()=>{
  const s=setup();s.pointer('pointerdown',81,10);s.pointer('pointerup',81,12);
  s.pointer('pointerdown',81,20,140,200);
  s.touch('touchstart',[s.pen(1)],10);s.touch('touchmove',[s.pen(1,110)],11,s.view);s.touch('touchend',[s.pen(1,120)],12,s.view);
  expect(s.binding.isActive()).toBe(false);expect(s.start).not.toHaveBeenCalled();expect(s.end).not.toHaveBeenCalled();expect(s.cancel).not.toHaveBeenCalled();
 });
 it('does not cancel a current native touch when the completed prior contact arrives late',()=>{
  const s=setup();s.pointer('pointerdown',81,10);s.pointer('pointerup',81,12);
  s.pointer('pointerdown',82,20,140);s.touch('touchstart',[s.pen(2,140)],20);
  s.touch('touchstart',[s.pen(1)],10);s.touch('touchend',[s.pen(1,120)],12,s.view);
  expect(s.binding.activePointerId()).toBe(82);expect(s.cancel).not.toHaveBeenCalled();expect(s.end).not.toHaveBeenCalled();
 });
 it('binds the first paired pointer down but releases a stale native touch for the next letter',()=>{
  const s=setup();s.touch('touchstart',[s.pen(1)],10);s.pointer('pointerdown',81,10);
  expect(s.binding.isActive()).toBe(true);expect(s.cancel).not.toHaveBeenCalled();
  s.touch('touchmove',[s.pen(1,115)],11,s.view);
  // No touchend is delivered. A fresh pointerdown must reach the root writer.
  s.pointer('pointerdown',81,20,140);
  expect(s.binding.isActive()).toBe(false);expect(s.cancel).toHaveBeenCalledTimes(1);
 });
 it('releases an adopted pointer-backed contact when its native end is omitted',()=>{
  const s=setup();s.pointer('pointerdown',81,10);s.touch('touchstart',[s.pen(1)],10);
  s.pointer('pointerdown',81,20,140);
  expect(s.binding.isActive()).toBe(false);expect(s.cancel).toHaveBeenCalledTimes(1);
 });
 it('does not bind a different next contact as the first missing pointer transport',()=>{
  const s=setup();s.touch('touchstart',[s.pen(1)],10);s.touch('touchmove',[s.pen(1,115)],11,s.view);
  s.pointer('pointerdown',81,20,140);
  expect(s.binding.isActive()).toBe(false);expect(s.cancel).toHaveBeenCalledTimes(1);
 });
 it('does not release a native contact for a stale pointerdown',()=>{
  const s=setup();s.pointer('pointerdown',81,20,140);s.touch('touchstart',[s.pen(2,140)],20);
  s.pointer('pointerdown',81,10);
  expect(s.binding.isActive()).toBe(true);expect(s.cancel).not.toHaveBeenCalled();
 });
 it('maps coalesced samples even if native fields were defined readonly and non-configurable',()=>{
  const s=setup();s.touch('touchstart',[s.pen()],10);
  const event={pointerType:'pen',clientX:150,timeStamp:15,preventDefault:vi.fn()} as unknown as PointerEvent;
  Object.defineProperties(event,{pointerId:{value:81},getCoalescedEvents:{value:()=>[{pointerId:81,pointerType:'pen',clientX:154,timeStamp:14}]}});
  const mapped=s.binding.mapPointer(event);
  expect(mapped.pointerId).toBe(s.binding.activePointerId());expect(mapped.getCoalescedEvents()[0]).toMatchObject({pointerId:s.binding.activePointerId(),clientX:154,timeStamp:14});
 });
 it('allows the next native touch to reuse a delayed duplicate identifier without a prior touchend',()=>{
  const s=setup();s.pointer('pointerdown',81,10);s.pointer('pointerup',81,12);
  s.touch('touchstart',[s.pen(1)],10);
  s.touch('touchstart',[s.pen(1,140)],20);s.touch('touchend',[s.pen(1,150)],22,s.view);
  expect(s.start).toHaveBeenCalledTimes(1);expect(s.end).toHaveBeenCalledTimes(1);
 });
});
