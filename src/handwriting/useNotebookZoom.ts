import {useEffect,useLayoutEffect,useRef,type RefObject} from 'react';
import {clampNotebookZoom,createZoomAnimator,type ZoomAnchor as Anchor} from './zoom-animation';
/** Anchor to paper coordinates, including its centered margins and page gaps. */
export function useNotebookZoom(ref:RefObject<HTMLElement|null>,zoom:number,onChange:(zoom:number)=>void){
 const live=useRef({zoom,onChange});live.current={zoom,onChange};
 const pending=useRef<{paper:HTMLElement;point:Anchor;anchor:Anchor}|null>(null);
 const request=useRef<{value:number;anchor?:Anchor}|null>(null),frame=useRef<number|undefined>(undefined);
 const animator=useRef<ReturnType<typeof createZoomAnimator>|null>(null);
 const desired=useRef(zoom),observed=useRef(zoom);
 if(observed.current!==zoom){observed.current=zoom;if(!animator.current?.running())desired.current=request.current?.value??zoom;}
 useEffect(()=>()=>{if(frame.current!==undefined)cancelAnimationFrame(frame.current);frame.current=undefined;request.current=null;animator.current?.cancel();},[]);
 useLayoutEffect(()=>{
  const root=ref.current,target=pending.current;pending.current=null;
  if(!root||!target||!target.paper.isConnected)return;
  const rect=target.paper.getBoundingClientRect();
  root.scrollTo({left:root.scrollLeft+rect.left+target.point.x*zoom-target.anchor.x,top:root.scrollTop+rect.top+target.point.y*zoom-target.anchor.y});
 },[zoom,ref]);
 const apply=(value:number,anchor?:Anchor)=>{
  const root=ref.current,next=clampNotebookZoom(value);
  if(Math.abs(next-live.current.zoom)<.0001)return;
  if(root&&anchor){
   const papers=[...root.querySelectorAll<HTMLElement>('.paper')];
   const paper=papers.find(el=>{const box=el.getBoundingClientRect();return anchor.y>=box.top&&anchor.y<=box.bottom;})||papers.reduce<HTMLElement|undefined>((best,el)=>!best||Math.abs(el.getBoundingClientRect().top-anchor.y)<Math.abs(best.getBoundingClientRect().top-anchor.y)?el:best,undefined);
   if(paper){const rect=paper.getBoundingClientRect();pending.current={paper,point:{x:(anchor.x-rect.left)/live.current.zoom,y:(anchor.y-rect.top)/live.current.zoom},anchor};}
  }else pending.current=null;
  live.current.onChange(next);
 };
 if(!animator.current)animator.current=createZoomAnimator({read:()=>live.current.zoom,apply,now:()=>performance.now(),requestFrame:callback=>requestAnimationFrame(callback),cancelFrame:handle=>cancelAnimationFrame(handle),reducedMotion:()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false});
 const cancelAnimation=()=>{
  // A fresh gesture must retain any direct pinch request queued before paint.
  // Only button animation is interrupted by contact; its own frame is separate.
  if(!animator.current?.running())return;
  animator.current.cancel();desired.current=live.current.zoom;
 };
 useLayoutEffect(()=>{
  const root=ref.current;if(!root)return;
  // Capture before the pen starts. Never prevent or redirect the contact itself.
  root.addEventListener('pointerdown',cancelAnimation,true);
  root.addEventListener('touchstart',cancelAnimation,{capture:true,passive:true});
  return()=>{root.removeEventListener('pointerdown',cancelAnimation,true);root.removeEventListener('touchstart',cancelAnimation,true);};
 },[ref]);
 const update=(value:number,anchor?:Anchor)=>{
  if(!Number.isFinite(value))return;
  animator.current?.cancel();desired.current=clampNotebookZoom(value);request.current={value:desired.current,anchor};if(frame.current!==undefined)return;
  frame.current=requestAnimationFrame(()=>{frame.current=undefined;const latest=request.current;request.current=null;if(latest)apply(latest.value,latest.anchor);});
 };
 const animateTo=(value:number,anchor?:Anchor)=>{
  if(!Number.isFinite(value))return;
  if(frame.current!==undefined)cancelAnimationFrame(frame.current);
  frame.current=undefined;request.current=null;
  const rect=ref.current?.getBoundingClientRect();
  const center=rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:undefined;
  desired.current=clampNotebookZoom(value);animator.current?.animateTo(desired.current,anchor??center);
 };
 return Object.assign(update,{currentZoom:()=>desired.current,animateTo,step:(delta:number,anchor?:Anchor)=>animateTo(desired.current+delta,anchor),cancelAnimation});
}
