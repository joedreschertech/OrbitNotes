import {useEffect,useRef,type RefObject} from 'react';
import {isPenContact} from './pen-contact';
import {createMotionFrame} from './motion-frame';
import {createTouchShortcuts} from './touch-shortcuts';
type Touch={x:number;y:number;startX:number;startY:number;time:number};
type ZoomOptions={zoom:number;getZoom?:()=>number;onZoom:(zoom:number,anchor:{x:number;y:number})=>void};
/** One gesture owner spans the paper and margins, even across page canvases. */
export function useMarginPan(ref:RefObject<HTMLElement|null>,onOverscroll:(distance:number,active:boolean)=>void,options:ZoomOptions){
 const live=useRef({onOverscroll,...options});live.current={onOverscroll,...options};
 useEffect(()=>{
  const root=ref.current;if(!root)return;
  const touches=new Map<number,Touch>(),pens=new Set<number>(),nativePens=new Set<number>(),palms=new Set<number>();
  const shortcuts=createTouchShortcuts();
  let tapCenter:{x:number;y:number}|null=null,chordStarted=0;
  let pan:{id:number;x:number;y:number;overscroll:number;time:number;vx:number;vy:number;lastMotion:number}|null=null;
  let pinch:{distance:number;zoom:number;center:{x:number;y:number}}|null=null,maxTouches=0,moved=false;
  let momentum:number|undefined;
  const motion=createMotionFrame(callback=>requestAnimationFrame(callback),handle=>cancelAnimationFrame(handle));
  const stopMomentum=()=>{if(momentum!==undefined)cancelAnimationFrame(momentum);momentum=undefined;};
  const coast=(vx:number,vy:number)=>{
   stopMomentum();let previous=performance.now(),started=previous;
   const tick=(now:number)=>{
    const dt=Math.min(32,Math.max(0,now-previous));previous=now;
    // A frame timestamp can precede the release handler within that frame.
    if(dt<1){momentum=requestAnimationFrame(tick);return;}
    const decay=Math.exp(-dt/260),dx=vx*260*(1-decay),dy=vy*260*(1-decay);
    const left=root.scrollLeft,top=root.scrollTop;root.scrollBy({left:dx,top:dy});
    vx=Math.abs(root.scrollLeft-left)<.1?0:vx*decay;vy=Math.abs(root.scrollTop-top)<.1?0:vy*decay;
    if(now-started<1800&&Math.hypot(vx,vy)>.025)momentum=requestAnimationFrame(tick);else momentum=undefined;
   };
   if(Math.hypot(vx,vy)>.12)momentum=requestAnimationFrame(tick);
  };
  const stopPull=()=>live.current.onOverscroll(0,false);
  const release=(id:number)=>{try{if(root.hasPointerCapture(id))root.releasePointerCapture(id);}catch{}};
  const reset=()=>{motion.cancel();tapCenter=null;const ids=[...touches.keys()];touches.clear();pan=null;pinch=null;maxTouches=0;moved=false;stopPull();ids.filter(id=>!palms.has(id)).forEach(release);};
  const baseline=()=>{
   if(touches.size>=2){const [a,b]=[...touches.values()];tapCenter={x:(a.x+b.x)/2,y:(a.y+b.y)/2};pan=null;pinch={distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),zoom:live.current.getZoom?.()??live.current.zoom,center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}};stopPull();}
   else{pinch=null;const entry=touches.entries().next().value;pan=entry?{id:entry[0],x:entry[1].x,y:entry[1].y,overscroll:0,time:performance.now(),vx:0,vy:0,lastMotion:0}:null;}
  };
  const consume=(event:PointerEvent)=>{event.preventDefault();event.stopPropagation();};
  const start=(event:PointerEvent)=>{
   stopMomentum();
   if(event.pointerType==='pen'){shortcuts.cancel();palms.delete(event.pointerId);pens.clear();nativePens.forEach(id=>pens.add(id));pens.add(event.pointerId);touches.forEach((_,id)=>palms.add(id));reset();return;}
   if(event.pointerType!=='touch')return;
   if((event.target as HTMLElement).closest('button,input,select,textarea,[contenteditable="true"]')){shortcuts.cancel();return;}
   // Pointer capture is optional: Safari may reject capture during a rapid
   // recontact while the native stream is still writing. Only a real pen end,
   // hover, or lifecycle reset releases Pencil priority.
   // A resting palm stays rejected through its own lift; a fresh finger needs no Pencil cooldown.
   if(palms.has(event.pointerId)||pens.size||event.width>45||event.height>45){palms.add(event.pointerId);try{root.setPointerCapture(event.pointerId);}catch{}consume(event);return;}
   motion.flush();consume(event);if(!touches.size){maxTouches=0;moved=false;chordStarted=event.timeStamp;}
   touches.set(event.pointerId,{x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,time:event.timeStamp});maxTouches=Math.max(maxTouches,touches.size);
   try{root.setPointerCapture(event.pointerId);}catch{}
   baseline();
  };
  const applyMotion=()=>{
   if(pinch&&touches.size>=2){const [a,b]=[...touches.values()],distance=Math.hypot(a.x-b.x,a.y-b.y),center={x:(a.x+b.x)/2,y:(a.y+b.y)/2};if(Math.abs(distance-pinch.distance)>Math.min(2,pinch.distance*.025)){moved=true;shortcuts.cancel();}tapCenter=center;root.scrollBy({left:pinch.center.x-center.x,top:pinch.center.y-center.y});pinch={...pinch,center};live.current.onZoom(Math.max(.35,Math.min(2.5,pinch.zoom*distance/pinch.distance)),center);return;}
   if(!pan)return;const touch=touches.get(pan.id);if(!touch)return;
   const now=performance.now(),dt=Math.max(4,now-pan.time),dx=pan.x-touch.x,dy=pan.y-touch.y;
   const top=root.scrollTop+pan.overscroll+dy,max=Math.max(0,root.scrollHeight-root.clientHeight);
   root.scrollTo({left:root.scrollLeft+dx,top});
   const clamp=(value:number)=>Math.max(-3.5,Math.min(3.5,value));
   pan={...pan,x:touch.x,y:touch.y,overscroll:Math.max(0,top-max),time:now,vx:clamp(dx/dt)*.75+pan.vx*.25,vy:clamp(dy/dt)*.75+pan.vy*.25,lastMotion:now};live.current.onOverscroll(pan.overscroll,pan.overscroll>0);
  };
  const move=(event:PointerEvent)=>{
   if(event.pointerType==='touch'&&palms.has(event.pointerId)){consume(event);return;}
   if(event.pointerType==='pen'){if(isPenContact(event))pens.add(event.pointerId);else pens.delete(event.pointerId);}
   const touch=touches.get(event.pointerId);if(!touch)return;consume(event);
   if(Math.hypot(event.clientX-touch.startX,event.clientY-touch.startY)>8){moved=true;shortcuts.cancel();}
   touches.set(event.pointerId,{...touch,x:event.clientX,y:event.clientY});
   motion.schedule(applyMotion);
  };
  const end=(event:PointerEvent)=>{
   if(event.pointerType==='pen'){if(event.type!=='lostpointercapture'&&!nativePens.has(event.pointerId))pens.delete(event.pointerId);return;}
   if(palms.has(event.pointerId)){consume(event);return;}
   const previous=touches.get(event.pointerId);if(!previous)return;
   if(event.type==='lostpointercapture'&&root.hasPointerCapture(event.pointerId))return;
   const canceled=event.type==='pointercancel'||event.type==='lostpointercapture';
   if(canceled)motion.cancel();else motion.flush();
   consume(event);touches.delete(event.pointerId);release(event.pointerId);stopPull();
   if(canceled){moved=true;shortcuts.cancel();}
   if(touches.size){baseline();return;}
   if(!canceled&&!moved&&event.timeStamp-chordStarted<=350){
    const command=shortcuts.tap(maxTouches,event.timeStamp,tapCenter??previous);
    if(command)window.dispatchEvent(new CustomEvent('joewrites-command',{detail:command}));
   }else shortcuts.cancel();
   const fling=!canceled&&moved&&pan&&pan.overscroll===0&&performance.now()-pan.lastMotion<90?{vx:pan.vx,vy:pan.vy}:null;
   reset();if(fling)coast(fling.vx,fling.vy);
  };
  const penEnd=(event:PointerEvent)=>{if(event.pointerType==='pen'){if(nativePens.has(event.pointerId))return;pens.delete(event.pointerId);}else if(palms.delete(event.pointerId)){consume(event);release(event.pointerId);}};
  const penActivity=(event:Event)=>{const detail=(event as CustomEvent<{active:boolean;pointerId:number}>).detail;if(!detail||!Number.isFinite(detail.pointerId))return;if(detail.active){shortcuts.cancel();nativePens.add(detail.pointerId);stopMomentum();palms.delete(detail.pointerId);pens.add(detail.pointerId);touches.forEach((_,id)=>palms.add(id));reset();}else{nativePens.delete(detail.pointerId);pens.delete(detail.pointerId);}};
  const clear=()=>{shortcuts.cancel();stopMomentum();pens.clear();nativePens.clear();const ids=[...palms];palms.clear();reset();ids.forEach(release);};const visibility=()=>{if(document.hidden)clear();};
  const opts={capture:true,passive:false};
  root.addEventListener('pointerdown',start,opts);root.addEventListener('pointermove',move,opts);root.addEventListener('pointerup',end,opts);root.addEventListener('pointercancel',end,opts);root.addEventListener('lostpointercapture',end,opts);
  window.addEventListener('pointerup',penEnd,true);window.addEventListener('pointercancel',penEnd,true);window.addEventListener('blur',clear);document.addEventListener('visibilitychange',visibility);
  document.addEventListener('joenotes-pen-activity',penActivity);
  window.addEventListener('pointerdown',stopMomentum,true);window.addEventListener('wheel',stopMomentum,{capture:true,passive:true});window.addEventListener('keydown',stopMomentum,true);
  return()=>{clear();root.removeEventListener('pointerdown',start,true);root.removeEventListener('pointermove',move,true);root.removeEventListener('pointerup',end,true);root.removeEventListener('pointercancel',end,true);root.removeEventListener('lostpointercapture',end,true);window.removeEventListener('pointerdown',stopMomentum,true);window.removeEventListener('wheel',stopMomentum,true);window.removeEventListener('keydown',stopMomentum,true);window.removeEventListener('pointerup',penEnd,true);window.removeEventListener('pointercancel',penEnd,true);window.removeEventListener('blur',clear);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('joenotes-pen-activity',penActivity);};
 },[ref]);
}
