export type ZoomAnchor={x:number;y:number};
type Options={
 read:()=>number;
 apply:(value:number,anchor?:ZoomAnchor)=>void;
 now:()=>number;
 requestFrame:(callback:(time:number)=>void)=>number;
 cancelFrame:(frame:number)=>void;
 reducedMotion:()=>boolean;
};
export const clampNotebookZoom=(value:number)=>Math.max(.35,Math.min(2.5,value));

/** Only toolbar zoom animates. Direct manipulation can cancel without moving ink. */
export function createZoomAnimator(options:Options){
 let frame:number|undefined;
 let animation:{from:number;to:number;started:number;anchor?:ZoomAnchor}|null=null;
 const cancel=()=>{
  if(frame!==undefined)options.cancelFrame(frame);
  frame=undefined;animation=null;
 };
 const target=()=>animation?.to??options.read();
 const tick=(time:number)=>{
  frame=undefined;const current=animation;if(!current)return;
  const progress=Math.max(0,Math.min(1,(time-current.started)/180));
  const eased=1-Math.pow(1-progress,3);
  options.apply(progress===1?current.to:current.from+(current.to-current.from)*eased,current.anchor);
  if(progress===1)animation=null;
  else frame=options.requestFrame(tick);
 };
 const animateTo=(value:number,anchor?:ZoomAnchor)=>{
  if(!Number.isFinite(value))return;
  cancel();const next=clampNotebookZoom(value),from=options.read();
  if(Math.abs(next-from)<.0001)return;
  if(options.reducedMotion()){options.apply(next,anchor);return;}
  animation={from,to:next,started:options.now(),anchor};frame=options.requestFrame(tick);
 };
 const step=(delta:number,anchor?:ZoomAnchor)=>{
  if(Number.isFinite(delta))animateTo(target()+delta,anchor);
 };
 return {animateTo,step,cancel,target,running:()=>animation!==null};
}
