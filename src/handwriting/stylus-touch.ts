/** Safari exposes Apple Pencil contacts through both Touch Events and Pointer Events.
 * Strict native touchType evidence supplies a second transport without treating
 * pressure-bearing fingers as ink or dispatching fabricated browser events.
 */
export type StylusTouchHandlers={
 start:(sample:PointerEvent)=>void;
 move:(sample:PointerEvent)=>void;
 end:(sample:PointerEvent)=>void;
 cancel:(sample:PointerEvent)=>void;
 getActivePointer:()=>number|null;
};
type NativeStylus=Touch&{touchType?:string};
type Contact={identifier:number;pointerId:number;nativePointerId:number|null;nativeDownTime:number;started:number;last:PointerEvent};
type PointerContact={pointerId:number;time:number;x:number;y:number;end?:number};
let syntheticPointer=-1;

function stylus(touch:Touch):touch is NativeStylus{return (touch as NativeStylus).touchType==='stylus';}
function sample(touch:Touch,event:TouchEvent,pointerId:number,type:string,last?:PointerEvent):PointerEvent{
 const ending=type==='pointerup'||type==='pointercancel';
 // This is an internal callback sample, never a dispatched PointerEvent. The
 // callback uses only these fields; native cancellation stays on TouchEvent.
 return {
  type,pointerType:'pen',pointerId,isPrimary:true,button:type==='pointerdown'?0:-1,
  buttons:ending?0:1,pressure:ending?0:Number.isFinite(touch.force)&&touch.force>0?touch.force:.5,
  clientX:last?.clientX??touch.clientX,clientY:last?.clientY??touch.clientY,
  tiltX:0,tiltY:0,width:1,height:1,timeStamp:event.timeStamp,
  target:touch.target,cancelable:event.cancelable,preventDefault:()=>event.preventDefault(),
  getCoalescedEvents:()=>[],
 } as unknown as PointerEvent;
}

export function bindStylusTouch(canvas:HTMLCanvasElement,handlers:StylusTouchHandlers){
 const doc=canvas.ownerDocument,view=doc.defaultView;
 let active:Contact|null=null,ignored:{identifier:number;end:number}|null=null,disposed=false;
 let pointer:PointerContact|null=null;
 let completed:PointerContact[]=[];
 const cancelActive=()=>{const previous=active;active=null;if(previous)handlers.cancel(previous.last);};
 const reset=()=>{cancelActive();ignored=null;pointer=null;completed=[];};
 const hidden=()=>{if(doc.hidden)reset();};
 const downPointer=(event:PointerEvent)=>{
  if(event.pointerType!=='pen'||event.target!==canvas)return;
  const previous=active;
  if(previous){
   if(event.timeStamp<previous.started)return;
   const firstPair=previous.nativePointerId===null&&previous.last.timeStamp===previous.started&&Math.hypot(event.clientX-previous.last.clientX,event.clientY-previous.last.clientY)<=1;
   if(firstPair)active={...previous,nativePointerId:event.pointerId,nativeDownTime:event.timeStamp};
   else if(previous.nativePointerId!==null&&event.timeStamp<=previous.nativeDownTime)return;
   else cancelActive();
  }
  pointer={pointerId:event.pointerId,time:event.timeStamp,x:event.clientX,y:event.clientY};
 };
 const endPointer=(event:PointerEvent)=>{
  if(event.pointerType!=='pen'||!pointer||pointer.pointerId!==event.pointerId)return;
  if(event.type==='pointerup')completed=[...completed.slice(-15),{...pointer,end:event.timeStamp}];
  pointer=null;
 };
 const suppress=(event:TouchEvent)=>{if(event.cancelable)event.preventDefault();};
 const start=(event:TouchEvent)=>{
  const contact=Array.from(event.changedTouches).find(touch=>stylus(touch)&&touch.target===canvas);if(!contact)return;
  suppress(event);
  // A very short pointer sequence can finish before Safari delivers its paired
  // touch sequence. Dedup only within that exact contact's timestamp interval
  // and start location; there is no writing cooldown between letters.
  const duplicate=completed.findIndex(item=>item.end!==undefined&&event.timeStamp>=item.time&&event.timeStamp<=item.end&&Math.hypot(contact.clientX-item.x,contact.clientY-item.y)<=1);
  if(duplicate>=0){ignored={identifier:contact.identifier,end:completed[duplicate].end!};completed=completed.filter((_,index)=>index!==duplicate);return;}
  if(active&&event.timeStamp<active.started||active?.identifier===contact.identifier&&event.timeStamp===active.started||ignored?.identifier===contact.identifier&&event.timeStamp<=ignored.end)return;
  cancelActive();ignored=null;
  const pointerId=handlers.getActivePointer();
  const id=pointerId??syntheticPointer--;
  const first=sample(contact,event,id,'pointerdown');active={identifier:contact.identifier,pointerId:id,nativePointerId:pointerId,nativeDownTime:pointer?.time??event.timeStamp,started:event.timeStamp,last:first};
  if(pointerId===null)handlers.start(first);
 };
 const move=(event:TouchEvent)=>{
  const previous=active;
  const contact=Array.from(event.changedTouches).find(item=>item.identifier===previous?.identifier);
  if(!contact&&Array.from(event.changedTouches).some(item=>item.identifier===ignored?.identifier)){suppress(event);return;}
  if(!contact)return;suppress(event);if(!previous||event.timeStamp<previous.last.timeStamp)return;
  const next=sample(contact,event,previous.pointerId,'pointermove');active={...previous,last:next};handlers.move(next);
 };
 const finish=(event:TouchEvent)=>{
  const previous=active;
  const contact=Array.from(event.changedTouches).find(item=>item.identifier===previous?.identifier);
  if(!contact&&Array.from(event.changedTouches).some(item=>item.identifier===ignored?.identifier)){suppress(event);ignored=null;return;}
  if(!contact)return;suppress(event);
  if(!previous){ignored=null;return;}
  if(event.timeStamp<previous.started)return;
  active=null;
  const canceled=event.type==='touchcancel';
  const last=sample(contact,event,previous.pointerId,canceled?'pointercancel':'pointerup',canceled?previous.last:undefined);
  if(canceled)handlers.cancel(last);else handlers.end(last);
 };
 const options={passive:false};
 canvas.addEventListener('touchstart',start,options);
 canvas.addEventListener('pointerdown',downPointer);
 view?.addEventListener('touchmove',move,{capture:true,passive:false});
 view?.addEventListener('touchend',finish,{capture:true,passive:false});
 view?.addEventListener('touchcancel',finish,{capture:true,passive:false});
 view?.addEventListener('pointerup',endPointer,true);view?.addEventListener('pointercancel',endPointer,true);
 view?.addEventListener('blur',reset);view?.addEventListener('pagehide',reset);doc.addEventListener('visibilitychange',hidden);
 return {
  isActive:()=>active!==null,
  activePointerId:()=>active?.pointerId??null,
  ownsPointer:(pointerId:number)=>active?.pointerId===pointerId,
  mapPointer:(event:PointerEvent):PointerEvent=>{
   const id=active?.pointerId;
   if(id===undefined||event.pointerType!=='pen'||id===event.pointerId)return event;
   // Forward through an empty target: native/test event fields can be own,
   // non-configurable properties that a proxy of the event cannot override.
   const map=(source:PointerEvent):PointerEvent=>{
    const read=(key:PropertyKey)=>{
     if(key==='pointerId')return id;
     if(key==='getCoalescedEvents')return ()=>source.getCoalescedEvents?.().map(map)??[];
     const value=Reflect.get(source,key,source);return typeof value==='function'?value.bind(source):value;
    };
    return new Proxy({} as PointerEvent,{
     get:(_target,key)=>read(key),has:(_target,key)=>key in source,
     ownKeys:()=>Reflect.ownKeys(source),getPrototypeOf:()=>Reflect.getPrototypeOf(source),
     getOwnPropertyDescriptor:(_target,key)=>{
      const descriptor=Reflect.getOwnPropertyDescriptor(source,key);
      return descriptor?{configurable:true,enumerable:descriptor.enumerable,get:()=>read(key)}:undefined;
     },
    });
   };
   return map(event);
  },
  dispose:()=>{
   if(disposed)return;disposed=true;
   canvas.removeEventListener('touchstart',start);canvas.removeEventListener('pointerdown',downPointer);
   view?.removeEventListener('touchmove',move,true);view?.removeEventListener('touchend',finish,true);view?.removeEventListener('touchcancel',finish,true);
   view?.removeEventListener('pointerup',endPointer,true);view?.removeEventListener('pointercancel',endPointer,true);
   view?.removeEventListener('blur',reset);view?.removeEventListener('pagehide',reset);doc.removeEventListener('visibilitychange',hidden);
   reset();
  },
 };
}
