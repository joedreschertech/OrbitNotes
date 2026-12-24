import {useEffect,useLayoutEffect,useRef} from 'react';
import {bounds,eraseStrokes,scribbleErase,isClosedLoop,selectInPolygon,transformStrokes,recognizeShape,resizeRecognizedShape,hitStroke} from './ink';
import {effectiveInkRadius} from './ink-width';
import {canvasViewport} from './canvas-resolution';
import {isPenContact} from './pen-contact';
import {bindStylusTouch} from './stylus-touch';
import {flattenInkPoints} from './ink-path';
import {hitSelection,resizeSelection,selectionHandles,type SelectionBox,type SelectionCorner} from './selection-geometry';
import {beginPageSession,commitSessionPage,receiveSessionPage} from './page-session';
import {shapeHoldProgress,SHAPE_HOLD_MS,SHAPE_STILL_RADIUS} from './shape-hold';
import {isCircleSelectionLoop,CIRCLE_HOLD_MS,CIRCLE_STILL_RADIUS,circleHoldProgress} from './circle-selection';
import {createTouchShortcuts} from './touch-shortcuts';
import {beginStabilization,stabilizePoint,finishStabilizedPoints,type StabilizationState} from './stabilization';
import {drawPage,drawStroke,prepareBackground,strokeInView} from './render';
import {imageCache} from './image-cache';
import {PAGE_HEIGHT,PAGE_WIDTH,type Page,type PageImage,type Point,type Settings,type Stroke,type Tool} from './types';

export type InkCanvasProps={page:Page;historyRevision?:number;readPage?:()=>{page?:Page;historyRevision:number};settings:Settings;onChange:(page:Page)=>void;onSelect?:(ids:string[])=>void;selectedIds?:string[];temporarySelection?:boolean;onActivity?:(message:string)=>void;onToolChange?:(tool:Tool)=>void;onTemporarySelection?:(tool:Tool)=>void;onSelectionActionComplete?:()=>boolean;onOverscroll?:(distance:number,active:boolean)=>void;onZoom?:(zoom:number,anchorClient?:{x:number;y:number})=>void};
type Interaction={pointer:number;pointerType:string;revision:number;start:Point;points:Point[];rawPoints:Point[];filter:StabilizationState;base:Page;preview:Page;kind:'draw'|'erase'|'lasso'|'move'|'resize'|'pan'|'laser'|'reveal';selectionBox?:SelectionBox;selectionCorner?:SelectionCorner;selectionIds?:string[];stroke?:Stroke;snapped?:boolean;snappedBase?:Stroke;snappedAnchor?:Point;circleSelected?:boolean;circleCandidate?:Circle;revealId?:string;revealMoved?:boolean;scroll?:HTMLElement;scrollStart?:{x:number;y:number};clientStart?:{x:number;y:number}};
type Circle={id:string;polygon:Point[]};

function scrollParent(element:HTMLElement):HTMLElement {
  let parent=element.parentElement;
  while(parent){if(/auto|scroll/.test(getComputedStyle(parent).overflowY))return parent;parent=parent.parentElement;}
  return document.scrollingElement as HTMLElement||document.documentElement;
}

function inBounds(point:Point,box:{x:number;y:number;width:number;height:number},margin=0){return point.x>=box.x-margin&&point.x<=box.x+box.width+margin&&point.y>=box.y-margin&&point.y<=box.y+box.height+margin;}
function eraseWithFilter(strokes:Stroke[],points:Point[],settings:Settings){const filter=settings.eraserFilter==='tape'?'all':settings.eraserFilter;return strokes.flatMap(stroke=>filter==='all'||stroke.tool===filter?eraseStrokes([stroke],points,settings.eraserSize,settings.eraserMode,false):[stroke]);}
function rectangle(start:Point,end:Point):Point[]{return[start,{...end,y:start.y},end,{...start,y:end.y},start];}

export function InkCanvas(props:InkCanvasProps) {
  const base=useRef<HTMLCanvasElement>(null),overlay=useRef<HTMLCanvasElement>(null),input=useRef<HTMLCanvasElement>(null);
  const surface=useRef<ReturnType<typeof canvasViewport>|null>(null);
  const paintedPage=useRef<Page|null>(null);
  const imagePreview=useRef<{pageId:string;images:PageImage[]}|null>(null);
  const live=useRef(props);live.current=props;
  const received=props.readPage?.();
  const session=useRef(beginPageSession(props.page,props.historyRevision));session.current=receiveSessionPage(session.current,received?.page||props.page,received?.historyRevision??props.historyRevision);
  const currentPage=()=>{const snapshot=live.current.readPage?.();if(snapshot)session.current=receiveSessionPage(session.current,snapshot.page||live.current.page,snapshot.historyRevision);return session.current.page;};
  const publish=(page:Page)=>{session.current=commitSessionPage(session.current,page);live.current.onChange(page);};
  const interaction=useRef<Interaction|null>(null),circle=useRef<Circle|null>(null);
  const lastPointer=useRef<PointerEvent|null>(null);
  const lastCompletedAt=useRef(-Infinity);
  const dismissedPointer=useRef<number|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),frame=useRef<number|undefined>(undefined),laserFrame=useRef<number|undefined>(undefined);
  const previousTool=useRef<Tool>('pen'),cursor=useRef<Point|null>(null),lastPenAt=useRef(-Infinity);
  const hold=useRef<{kind:'shape'|'circle';point:Point;started:number;duration:number}|null>(null);
  const pinch=useRef<{distance:number;zoom:number}|null>(null);
  const touchShortcuts=useRef(createTouchShortcuts()),touchCenter=useRef({x:0,y:0});
  const touches=useRef(new Map<number,{x:number;y:number;time:number;startX:number;startY:number}>()),touchCount=useRef(0),touchMoved=useRef(false);

  function context(canvas:HTMLCanvasElement|null){if(!canvas)return null;const ctx=canvas.getContext('2d'),view=surface.current;if(!ctx||!view)return null;const sx=canvas.width/view.width,sy=canvas.height/view.height;ctx.setTransform(sx,0,0,sy,-view.x*sx,-view.y*sy);return ctx;}
  function clearOverlay(){const ctx=context(overlay.current);ctx?.clearRect(0,0,PAGE_WIDTH,PAGE_HEIGHT);return ctx;}
  function selectionBounds(){const selected=currentPage().strokes.filter(s=>live.current.selectedIds?.includes(s.id));return selected.length?bounds(selected.flatMap(s=>s.points)):null;}
  function renderOverlay(){
    const ctx=clearOverlay();if(!ctx)return;
    const active=interaction.current;
    // Only a stationary selection attempt suppresses the contact dot. A moving
    // pen must show ink even while a potential circle hold is being tracked.
    if(active?.stroke&&active.kind==='draw'&&(hold.current?.kind!=='circle'||active.rawPoints.length>1))drawStroke(ctx,active.stroke);
    if(active?.kind==='lasso'&&active.points.length){ctx.save();ctx.strokeStyle='#47786f';ctx.fillStyle='#47786f12';ctx.lineWidth=1.5;ctx.setLineDash([6,5]);ctx.beginPath();active.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke();ctx.restore();}
    const selected=active&&(active.kind==='move'||active.kind==='resize')?active.preview.strokes.filter(s=>active.selectionIds?.includes(s.id)):currentPage().strokes.filter(s=>live.current.selectedIds?.includes(s.id));
    if(selected.length){const box=bounds(selected.flatMap(s=>s.points));ctx.save();ctx.strokeStyle='#47786f';ctx.fillStyle='#47786f09';ctx.lineWidth=1.2;ctx.setLineDash([5,4]);ctx.fillRect(box.x-9,box.y-9,box.width+18,box.height+18);ctx.strokeRect(box.x-9,box.y-9,box.width+18,box.height+18);ctx.setLineDash([]);for(const {x,y} of selectionHandles(box)){ctx.fillStyle='#fff';ctx.fillRect(x-4,y-4,8,8);ctx.strokeRect(x-4,y-4,8,8);}ctx.restore();}
    if(cursor.current&&(live.current.settings.tool==='eraser'||active?.kind==='erase')){ctx.save();ctx.strokeStyle='#69727b';ctx.fillStyle='#ffffff55';ctx.lineWidth=1;ctx.beginPath();ctx.arc(cursor.current.x,cursor.current.y,live.current.settings.eraserSize,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore();}
    if(hold.current){const h=hold.current,progress=h.kind==='shape'?shapeHoldProgress(h.started,performance.now()):circleHoldProgress(h.started,performance.now());if(progress!==null){ctx.save();ctx.lineWidth=2;ctx.strokeStyle='#47786f35';ctx.beginPath();ctx.arc(h.point.x,h.point.y,15,0,Math.PI*2);ctx.stroke();ctx.strokeStyle='#47786f';ctx.beginPath();ctx.arc(h.point.x,h.point.y,15,-Math.PI/2,-Math.PI/2+Math.PI*2*progress);ctx.stroke();ctx.restore();}}
  }
  function renderBase(page:Page){
    if(imagePreview.current?.pageId===page.id)page={...page,images:imagePreview.current.images};
    const ctx=context(base.current),view=surface.current;if(!ctx||!view)return;
    const previous=paintedPage.current,added=previous?page.strokes.slice(previous.strokes.length):[];
    const append=previous&&previous.paper===page.paper&&previous.background===page.background&&previous.images===page.images&&!page.texts.length&&!previous.texts.length&&page.strokes.length>=previous.strokes.length&&!previous.strokes.some(s=>s.tool==='tape')&&previous.strokes.every((s,i)=>page.strokes[i]===s)&&added.every(s=>s.tool!=='highlighter'&&s.tool!=='tape');
    if(append){for(const stroke of added)if(strokeInView(stroke,view))drawStroke(ctx,stroke);}
    else{ctx.clearRect(0,0,PAGE_WIDTH,PAGE_HEIGHT);drawPage(ctx,page,{paper:true,viewport:view});}
    paintedPage.current=page;
  }
  function previewPage(){const active=interaction.current;return active&&(active.kind==='erase'||active.kind==='move'||active.kind==='resize')?active.preview:currentPage();}
  function paintNow(){renderBase(previewPage());renderOverlay();}
  function schedule(){if(frame.current!==undefined)return;frame.current=requestAnimationFrame(()=>{frame.current=undefined;const page=previewPage();if(paintedPage.current!==page)renderBase(page);renderOverlay();if(hold.current)schedule();});}
  function point(event:PointerEvent,rect=input.current!.getBoundingClientRect()):Point {return{x:(event.clientX-rect.left)*PAGE_WIDTH/rect.width,y:(event.clientY-rect.top)*PAGE_HEIGHT/rect.height,pressure:event.pointerType==='pen'?Math.max(.05,event.pressure||.05):.5,time:event.timeStamp,tiltX:event.tiltX,tiltY:event.tiltY};}
  function capture(id:number){try{input.current?.setPointerCapture(id);}catch{/* A fast recontact may already have ended. Window listeners retain the ink. */}}
  function release(id:number){try{if(input.current?.hasPointerCapture(id))input.current.releasePointerCapture(id);}catch{/* Safari may have released this pointer first. */}}
  function penActivity(active:boolean,pointerId:number){document.dispatchEvent(new CustomEvent('joenotes-pen-activity',{detail:{active,pointerId}}));}
  function coalesced(event:PointerEvent){try{return event.getCoalescedEvents?.()||[];}catch{return [];}}
  function clearTimer(){if(timer.current!==undefined)clearTimeout(timer.current);timer.current=undefined;hold.current=null;}
  function armCircle(at:Point){
    const active=interaction.current,candidate=active?.circleCandidate;
    if(!active||!candidate||active.circleSelected||!inBounds(at,bounds(candidate.polygon),8))return;
    if(hold.current?.kind==='circle'&&Math.hypot(at.x-hold.current.point.x,at.y-hold.current.point.y)<=CIRCLE_STILL_RADIUS)return;
    clearTimer();hold.current={kind:'circle',point:at,started:performance.now(),duration:CIRCLE_HOLD_MS};schedule();
    timer.current=setTimeout(()=>{
      const current=interaction.current,held=hold.current,page=currentPage();
      if(current!==active||held?.kind!=='circle'||!page.strokes.some(stroke=>stroke.id===candidate.id))return;
      const end=current.rawPoints.at(-1)!;
      if(Math.hypot(end.x-held.point.x,end.y-held.point.y)>CIRCLE_STILL_RADIUS)return;
      clearTimer();
      const ids=selectInPolygon(page.strokes.filter(stroke=>stroke.id!==candidate.id),candidate.polygon);
      if(!ids.length)return;
      current.circleSelected=true;current.stroke=undefined;
      circle.current=null;
      publish({...page,strokes:page.strokes.filter(stroke=>stroke.id!==candidate.id)});
      live.current.onTemporarySelection?.(live.current.settings.tool);live.current.onSelect?.(ids);live.current.onToolChange?.('lasso');
      live.current.onActivity?.(`${ids.length} stroke${ids.length===1?'':'s'} selected — edit, then check to finish`);clearOverlay();
    },CIRCLE_HOLD_MS);
  }
  function armShape(){
    const current=interaction.current;if(!current?.stroke||current.snapped||!live.current.settings.holdToShape||!['pen','pencil'].includes(current.stroke.tool)||current.rawPoints.length<2)return;const box=bounds(current.rawPoints);if(Math.hypot(box.width,box.height)<=18)return;const end=current.rawPoints.at(-1)!;if(hold.current?.kind==='shape'&&Math.hypot(end.x-hold.current.point.x,end.y-hold.current.point.y)<SHAPE_STILL_RADIUS)return;clearTimer();hold.current={kind:'shape',point:end,started:performance.now(),duration:SHAPE_HOLD_MS};schedule();
    timer.current=setTimeout(()=>{const active=interaction.current;if(active?.stroke&&active.kind==='draw'){const box=bounds(active.points);if(Math.hypot(box.width,box.height)>18){const recognized=recognizeShape({...active.stroke,points:active.rawPoints});if(recognized.shape){active.stroke=recognized;active.snapped=true;active.snappedBase=recognized;active.snappedAnchor=active.rawPoints.at(-1);live.current.onActivity?.('Shape snapped — keep holding and drag to resize');schedule();}}clearTimer();schedule();}},SHAPE_HOLD_MS);
  }
  function start(event:PointerEvent,recovered=false){
    dismissedPointer.current=null;
    lastPointer.current=event;
    // Safari can deliver capture loss late, or omit the previous release when a
    // Pencil briefly leaves the digitizer. A new contact must never be ignored.
    if(event.pointerType==='pen'&&interaction.current&&interaction.current.kind!=='pan')finish(event,true,true);
    const {settings}=live.current,page=currentPage();
    if(interaction.current&&interaction.current.revision!==session.current.revision){clearTimer();interaction.current=null;}
    if(event.pointerType==='pen'){touchShortcuts.current.cancel();lastPenAt.current=performance.now();touches.current.clear();touchCount.current=0;touchMoved.current=true;pinch.current=null;if(interaction.current?.kind==='pan'){interaction.current=null;live.current.onOverscroll?.(0,false);}}
    if(event.pointerType==='touch'&&(event.width>35||event.height>35||performance.now()-lastPenAt.current<250)){event.preventDefault();return;}
    if(event.pointerType==='touch'&&interaction.current&&interaction.current.kind!=='pan'){event.preventDefault();return;}
    if(event.pointerType==='touch'){
      capture(event.pointerId);if(!touches.current.size){touchCount.current=0;touchMoved.current=false;}touches.current.set(event.pointerId,{x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,time:event.timeStamp});touchCount.current=Math.max(touchCount.current,touches.current.size);
      if(touches.current.size>1){clearTimer();interaction.current=null;live.current.onOverscroll?.(0,false);const [a,b]=[...touches.current.values()];touchCenter.current={x:(a.x+b.x)/2,y:(a.y+b.y)/2};pinch.current={distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),zoom:settings.zoom};renderBase(page);clearOverlay();return;}
    }
    if(interaction.current||event.button!==0&&event.button!==5&&!(event.pointerType==='pen'&&(event.button===2||isPenContact(event))))return;
    if(settings.tool==='text')return;
    const p=point(event),pan=settings.tool==='hand'||event.pointerType==='touch'&&(settings.fingerPan||settings.stylusOnly);
    if(settings.stylusOnly&&event.pointerType!=='pen'&&event.pointerType!=='touch'&&settings.tool!=='hand'&&settings.tool!=='lasso')return;
    event.preventDefault();capture(event.pointerId);
    const eraser=settings.tool==='eraser'||event.button===5||(event.buttons&32)!==0||(event.pointerType==='pen'&&(event.buttons&2)!==0);
    const box=selectionBounds(),selection=box?hitSelection(p,box,input.current!.getBoundingClientRect().width/PAGE_WIDTH):null;
    if((box||live.current.temporarySelection)&&!selection&&!pan&&!eraser&&settings.tool==='lasso'&&live.current.onSelectionActionComplete?.()){dismissedPointer.current=event.pointerId;release(event.pointerId);return;}
    const tape=(settings.tool==='tape'||settings.tool==='hand')?[...page.strokes].reverse().find(s=>s.tool==='tape'&&hitStroke(s,p,0)):undefined;
    const kind:Interaction['kind']=tape?'reveal':pan?'pan':eraser?'erase':settings.tool==='laser'?'laser':selection?.kind|| (settings.tool==='lasso'?'lasso':'draw');
    const active:Interaction={pointer:event.pointerId,pointerType:event.pointerType,revision:session.current.revision,start:p,points:[p],rawPoints:[p],filter:beginStabilization(p),base:page,preview:page,kind};
    if(kind==='move'||kind==='resize'){active.selectionIds=[...(live.current.selectedIds||[])];if(box)active.selectionBox=box;if(selection?.kind==='resize')active.selectionCorner=selection.corner;}
    if(pan||tape){active.scroll=scrollParent(input.current!);active.scrollStart={x:active.scroll.scrollLeft,y:active.scroll.scrollTop};active.clientStart={x:event.clientX,y:event.clientY};}if(tape)active.revealId=tape.id;
    if(kind==='draw'){
      const tool=settings.tool==='highlighter'?'highlighter':settings.tool==='pencil'?'pencil':settings.tool==='shape'?'shape':settings.tool==='tape'?'tape':'pen';
      active.stroke={id:crypto.randomUUID(),tool,color:settings.color,width:settings.width,opacity:tool==='highlighter'?.3:1,points:[p],penStyle:settings.penStyle,lineStyle:tool==='tape'?'solid':settings.lineStyle,pressureSensitivity:settings.pressureSensitivity,tipSharpness:settings.tipSharpness,tipFlatness:settings.tipFlatness,...(tool==='shape'?{shape:settings.shape}:{})};
      if(settings.tool!=='eraser')previousTool.current=settings.tool;
    }
    interaction.current=active;
    if(event.pointerType==='pen')penActivity(true,event.pointerId);
    if(kind==='erase'){active.preview={...page,strokes:eraseWithFilter(page.strokes,[p],settings)};cursor.current=p;}
    if(!recovered&&kind==='draw'&&settings.tool==='pen'&&settings.circleLasso&&circle.current&&page.strokes.some(s=>s.id===circle.current!.id)&&inBounds(p,bounds(circle.current.polygon),8)&&selectInPolygon(page.strokes.filter(stroke=>stroke.id!==circle.current!.id),circle.current.polygon).length>0){
      active.circleCandidate=circle.current;armCircle(p);
    }
    schedule();
  }
  function move(event:PointerEvent){
    if(interaction.current?.pointer===event.pointerId)lastPointer.current=event;
    currentPage();if(interaction.current&&interaction.current.revision!==session.current.revision){clearTimer();interaction.current=null;renderBase(currentPage());}
    const active=interaction.current,rect=input.current!.getBoundingClientRect(),p=point(event,rect);cursor.current=p;
    if(event.pointerType==='pen')lastPenAt.current=performance.now();
    if(event.pointerType==='touch'){const initial=touches.current.get(event.pointerId);if(initial){if(Math.hypot(event.clientX-initial.startX,event.clientY-initial.startY)>10)touchMoved.current=true;touches.current.set(event.pointerId,{...initial,x:event.clientX,y:event.clientY});}if(pinch.current&&touches.current.size>=2){const [a,b]=[...touches.current.values()],distance=Math.hypot(a.x-b.x,a.y-b.y);if(Math.abs(distance-pinch.current.distance)>8)touchMoved.current=true;live.current.onZoom?.(Math.max(.35,Math.min(2.5,pinch.current.zoom*distance/pinch.current.distance)),{x:(a.x+b.x)/2,y:(a.y+b.y)/2});return;}}
    if(!active||active.pointer!==event.pointerId||event.timeStamp<active.rawPoints.at(-1)!.time){schedule();return;}
    if(active.circleSelected)return;
    if(active.kind==='reveal'){if(Math.hypot(p.x-active.start.x,p.y-active.start.y)>8){active.revealMoved=true;if(live.current.settings.tool==='hand')active.kind='pan';}if(active.kind==='reveal')return;}
    if(active.kind==='pan'){const desiredTop=active.scrollStart!.y-(event.clientY-active.clientStart!.y),max=Math.max(0,active.scroll!.scrollHeight-active.scroll!.clientHeight);active.scroll?.scrollTo({left:active.scrollStart!.x-(event.clientX-active.clientStart!.x),top:desiredTop});const over=Math.max(0,desiredTop-max);live.current.onOverscroll?.(over,over>0);return;}
    const samples=coalesced(event).filter(sample=>sample.timeStamp>=active.rawPoints.at(-1)!.time&&(event.pointerType!=='pen'||isPenContact(sample)));
    const acceptsCurrent=event.pointerType!=='pen'||isPenContact(event)||event.type==='pointerup';
    const candidates=(samples.length?samples:acceptsCurrent?[event]:[]).map(sample=>point(sample,rect));
    const tail=candidates.at(-1);if(acceptsCurrent&&(!tail||Math.hypot(tail.x-p.x,tail.y-p.y)>=.15))candidates.push(p);
    let previous=active.rawPoints.at(-1)!;
    const incoming=candidates.filter(sample=>{if(Math.hypot(sample.x-previous.x,sample.y-previous.y)<.15)return false;previous=sample;return true;});
    if(!incoming.length){
      if(active.kind==='resize'&&active.selectionBox&&active.selectionCorner){active.preview={...active.base,strokes:resizeSelection(active.base.strokes,active.selectionIds||[],active.selectionBox,active.selectionCorner,active.start,p,event.shiftKey)};schedule();}
      else if(active.kind==='draw'&&active.snappedBase){active.stroke=resizeRecognizedShape(active.snappedBase,p,active.snappedAnchor,event.shiftKey);schedule();}
      return;
    }
    if(hold.current&&incoming.some(sample=>Math.hypot(sample.x-hold.current!.point.x,sample.y-hold.current!.point.y)>(hold.current!.kind==='circle'?CIRCLE_STILL_RADIUS:SHAPE_STILL_RADIUS)))clearTimer();
    const {settings}=live.current;
    active.rawPoints=[...active.rawPoints,...incoming];
    const smoothed=incoming.map(raw=>{active.filter=stabilizePoint(active.filter,raw,active.kind==='draw'?settings.stabilization:0);return active.filter.point;});
    active.points=[...active.points,...smoothed];
    if(active.kind==='lasso'&&settings.lassoMode==='rectangle')active.points=rectangle(active.start,p);
    if(active.kind==='draw'&&active.stroke){
      if(active.snappedBase)active.stroke=resizeRecognizedShape(active.snappedBase,p,active.snappedAnchor,event.shiftKey);
      else if(active.stroke.tool==='shape')active.stroke=recognizeShape({...active.stroke,points:[active.start,p]});
      else active.stroke={...active.stroke,points:active.stroke.tool==='tape'||active.stroke.tool==='highlighter'&&settings.straightHighlighter?[active.start,p]:active.points};
      if(active.circleCandidate)armCircle(p);
      else if(!active.snapped&&hold.current?.kind!=='circle')armShape();
    }
    if(active.kind==='erase')active.preview={...active.base,strokes:eraseWithFilter(active.base.strokes,active.rawPoints,settings)};
    if(active.kind==='move')active.preview={...active.base,strokes:transformStrokes(active.base.strokes,active.selectionIds||[],{dx:p.x-active.start.x,dy:p.y-active.start.y})};
    if(active.kind==='resize'&&active.selectionBox&&active.selectionCorner)active.preview={...active.base,strokes:resizeSelection(active.base.strokes,active.selectionIds||[],active.selectionBox,active.selectionCorner,active.start,p,event.shiftKey)};
    if(active.kind==='laser'){const ctx=clearOverlay();if(ctx){ctx.strokeStyle='#e75e50';ctx.shadowColor='#ff4136';ctx.shadowBlur=10;ctx.lineWidth=3;ctx.lineCap='round';ctx.beginPath();active.points.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.stroke();ctx.shadowBlur=0;}return;}
    schedule();
  }
  function finish(event:PointerEvent,cancel=false,recover=false){
    currentPage();
    const ending=interaction.current;
    if(!cancel&&ending?.pointer===event.pointerId&&(['erase','lasso','move','resize'].includes(ending.kind)||ending.snappedBase))move(event);
    if(event.pointerType==='touch'){
      const previous=touches.current.get(event.pointerId);touches.current.delete(event.pointerId);pinch.current=null;
      if(previous&&event.timeStamp-previous.time>400)touchMoved.current=true;
      if(!touches.current.size){if(previous&&!cancel&&!touchMoved.current&&event.timeStamp-previous.time<=350){const command=touchShortcuts.current.tap(touchCount.current,event.timeStamp,touchCenter.current);if(command)window.dispatchEvent(new CustomEvent('joewrites-command',{detail:command}));}else touchShortcuts.current.cancel();touchCount.current=0;touchMoved.current=false;}
    }
    if(event.pointerType==='pen')lastPenAt.current=performance.now();
    const active=interaction.current;if(!active||!recover&&(active.pointer!==event.pointerId||event.timeStamp<active.start.time))return;
    lastCompletedAt.current=Math.max(lastCompletedAt.current,event.timeStamp);
    if(event.pointerType==='pen')penActivity(false,active.pointer);
    clearTimer();interaction.current=null;if(active.kind==='pan')live.current.onOverscroll?.(0,false);
    release(active.pointer);
    if(active.revision!==session.current.revision||cancel&&['pan','laser','reveal'].includes(active.kind)){renderBase(currentPage());renderOverlay();return;}
    const {settings,onSelect,onActivity,onToolChange}=live.current;
    const onChange=publish;
    if(active.circleSelected){renderOverlay();return;}
    // A short or unsteady contact on an enclosing circle is another selection
    // attempt, not a new dot. Keep the circle available until a hold succeeds.
    if(active.circleCandidate){
      const area=bounds(active.circleCandidate.polygon),end=cancel?active.rawPoints.at(-1)!:point(event);
      const retryContact=[...active.rawPoints,end].every(sample=>inBounds(sample,area,8)&&Math.hypot(sample.x-active.start.x,sample.y-active.start.y)<=24);
      if(retryContact){renderBase(currentPage());renderOverlay();return;}
    }
    if(active.kind==='draw'&&active.stroke){
      let stroke=active.stroke;
      if(!active.snapped){const endpoint=cancel?active.rawPoints.at(-1)!:{...point(event),pressure:active.rawPoints.at(-1)!.pressure};active.rawPoints=finishStabilizedPoints(active.rawPoints,endpoint);stroke={...stroke,points:stroke.tool==='highlighter'&&settings.straightHighlighter?[active.start,endpoint]:finishStabilizedPoints(active.points,endpoint)};}
      if(stroke.tool==='shape')stroke=recognizeShape(stroke);
      const scratchRadius=active.rawPoints.reduce((radius,point)=>Math.max(radius,effectiveInkRadius(stroke,point)),0);
      const source=currentPage();
      const erased=!cancel&&!active.snapped&&['pen','pencil'].includes(stroke.tool)&&settings.scribbleErase?scribbleErase(source.strokes,active.rawPoints,scratchRadius,flattenInkPoints(stroke)):source.strokes;
      if(erased!==source.strokes){onChange({...source,strokes:erased});onActivity?.('Scribble erased every touched stroke');circle.current=null;paintNow();}
      else {
        onChange({...source,strokes:[...source.strokes,stroke]});
        if(settings.circleLasso&&stroke.tool==='pen'&&!active.snapped&&isCircleSelectionLoop(active.rawPoints))circle.current={id:stroke.id,polygon:active.rawPoints};
        else if(circle.current&&!source.strokes.some(item=>item.id===circle.current!.id))circle.current=null;
      }
      onSelect?.([]);
    }else if(active.kind==='erase'||active.kind==='move'||active.kind==='resize'){
      const changed=JSON.stringify(active.preview.strokes)!==JSON.stringify(active.base.strokes);
      if(changed)onChange({...currentPage(),strokes:active.preview.strokes});
      if(changed)paintNow();
      if(changed&&active.kind==='erase'&&settings.tool==='eraser'&&settings.autoDeselectEraser)onToolChange?.(previousTool.current==='eraser'?'pen':previousTool.current);
    }else if(active.kind==='lasso'){const ids=selectInPolygon(currentPage().strokes,active.points);onSelect?.(ids);onActivity?.(ids.length?`${ids.length} strokes selected — drag to move`:'No ink inside selection');}else if(active.kind==='reveal'&&!active.revealMoved){onChange({...active.base,strokes:active.base.strokes.map(s=>s.id===active.revealId?{...s,revealed:!s.revealed}:s)});onActivity?.('Tape toggled — tap again to cover');}
    if(active.kind==='laser'){
      const started=performance.now();const fade=()=>{const elapsed=performance.now()-started;const ctx=clearOverlay();if(ctx&&elapsed<900){ctx.globalAlpha=1-elapsed/900;ctx.strokeStyle='#ed6254';ctx.lineWidth=3;ctx.lineCap='round';ctx.beginPath();active.points.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.stroke();ctx.globalAlpha=1;laserFrame.current=requestAnimationFrame(fade);}else renderOverlay();};laserFrame.current=requestAnimationFrame(fade);
    }else schedule();
  }

  useLayoutEffect(()=>{
    const preview=(event:Event)=>{
      const detail=(event as CustomEvent<{pageId:string;images:PageImage[]|null}>).detail;
      if(!detail||detail.pageId!==live.current.page.id)return;
      imagePreview.current=Array.isArray(detail.images)?{pageId:detail.pageId,images:detail.images}:null;
      paintedPage.current=null;paintNow();
    };
    document.addEventListener('joenotes-image-preview',preview);
    return()=>{document.removeEventListener('joenotes-image-preview',preview);imagePreview.current=null;};
  },[]);
  useLayoutEffect(()=>{
    const canvas=input.current;if(!canvas)return;
    // On iPad, the native stylus touch owns a contact's lifetime. Pointer
    // samples still provide coalesced detail, but a transient hover report or
    // canceled pointer stream cannot discard a Pencil that is still down.
    const stylus=bindStylusTouch(canvas,{
      start:event=>start(event),move:event=>move(event),
      end:event=>finish(event),cancel:event=>finish(event,true),
      getActivePointer:()=>dismissedPointer.current??(interaction.current?.pointerType==='pen'?interaction.current.pointer:null),
    });
    // Native listeners avoid forcing a React discrete-event render between every
    // letter. Keep routing the active pointer even if capture is unavailable.
    const moving=(source:PointerEvent)=>{
      if(dismissedPointer.current===source.pointerId)return;
      const touchOwned=source.pointerType==='pen'&&stylus.isActive();
      const event=touchOwned?stylus.mapPointer(source):source;
      const firstContact=coalesced(event).find(sample=>sample.timeStamp>=lastCompletedAt.current&&isPenContact(sample));
      const contact=isPenContact(event)||!!firstContact;
      if(touchOwned){if(event.cancelable)event.preventDefault();if(contact)move(event);return;}
      if(!interaction.current&&contact&&event.timeStamp>=lastCompletedAt.current&&event.target===canvas){
        const rect=canvas.getBoundingClientRect();
        if(event.clientX>=rect.left&&event.clientX<=rect.right&&event.clientY>=rect.top&&event.clientY<=rect.bottom)start(firstContact||event,true);
      }
      if(interaction.current?.pointer!==event.pointerId)return;
      if(event.pointerType==='pen'&&event.cancelable)event.preventDefault();
      if(event.pointerType==='pen'&&!contact)finish(event,true);
      else{move(event);if(event.pointerType==='pen'&&!isPenContact(event))finish(event,true);}
    };
    const ending=(event:PointerEvent)=>{if(dismissedPointer.current===event.pointerId){dismissedPointer.current=null;lastCompletedAt.current=Math.max(lastCompletedAt.current,event.timeStamp);return;}if(event.pointerType==='pen'&&stylus.isActive())return;if(interaction.current?.pointer===event.pointerId||event.pointerType==='touch'&&touches.current.has(event.pointerId))finish(event,event.type==='pointercancel');};
    const interrupted=()=>{if(interaction.current&&lastPointer.current)finish(lastPointer.current,true,true);};
    const visibility=()=>{if(document.hidden)interrupted();};
    const opts={passive:false};
    const beginning=(event:PointerEvent)=>{if(event.pointerType==='pen'&&stylus.isActive()){if(event.cancelable)event.preventDefault();return;}start(event);};
    canvas.addEventListener('pointerdown',beginning,opts);
    window.addEventListener('pointermove',moving,{capture:true,passive:false});
    window.addEventListener('pointerup',ending,true);window.addEventListener('pointercancel',ending,true);
    window.addEventListener('blur',interrupted);window.addEventListener('pagehide',interrupted);document.addEventListener('visibilitychange',visibility);
    return()=>{stylus.dispose();interrupted();canvas.removeEventListener('pointerdown',beginning);window.removeEventListener('pointermove',moving,true);window.removeEventListener('pointerup',ending,true);window.removeEventListener('pointercancel',ending,true);window.removeEventListener('blur',interrupted);window.removeEventListener('pagehide',interrupted);document.removeEventListener('visibilitychange',visibility);};
  },[]);
  useLayoutEffect(()=>{
    const canvas=input.current;if(!canvas)return;const scroll=scrollParent(canvas);let pending:number|undefined;
    const resize=()=>{
      pending=undefined;const rect=canvas.getBoundingClientRect(),clip=scroll.getBoundingClientRect();
      const view=canvasViewport(rect,clip,window.devicePixelRatio||1),old=surface.current;
      if(old&&old.left===view.left&&old.top===view.top&&old.cssWidth===view.cssWidth&&old.cssHeight===view.cssHeight&&old.pixelWidth===view.pixelWidth&&old.pixelHeight===view.pixelHeight&&old.zoom===view.zoom)return;
      surface.current=view;paintedPage.current=null;
      for(const layer of [base.current,overlay.current])if(layer){
        layer.width=view.pixelWidth;layer.height=view.pixelHeight;
        Object.assign(layer.style,{left:`${view.left}px`,top:`${view.top}px`,width:`${view.cssWidth}px`,height:`${view.cssHeight}px`});
      }
      paintNow();
    };
    const queue=()=>{if(pending===undefined)pending=requestAnimationFrame(resize);};
    // Browsers can discard a 2D backing store under memory pressure or while
    // backgrounded. The notebook model is intact; rebuild pixels from that model.
    const lost=(event:Event)=>{event.preventDefault();paintedPage.current=null;};
    const restored=()=>{surface.current=null;paintedPage.current=null;queue();};
    const visible=()=>{if(document.visibilityState==='visible')restored();};
    const layers=[base.current,overlay.current].filter((layer):layer is HTMLCanvasElement=>!!layer);
    for(const layer of layers){layer.addEventListener('contextlost',lost);layer.addEventListener('contextrestored',restored);}
    window.addEventListener('pageshow',restored);document.addEventListener('visibilitychange',visible);
    const observer=new ResizeObserver(queue);observer.observe(canvas);observer.observe(scroll);
    const position=new MutationObserver(queue);if(canvas.parentElement)position.observe(canvas.parentElement,{attributes:true,attributeFilter:['style']});
    resize();scroll.addEventListener('scroll',queue,{passive:true});window.addEventListener('resize',queue);
    return()=>{observer.disconnect();position.disconnect();scroll.removeEventListener('scroll',queue);window.removeEventListener('resize',queue);window.removeEventListener('pageshow',restored);document.removeEventListener('visibilitychange',visible);for(const layer of layers){layer.removeEventListener('contextlost',lost);layer.removeEventListener('contextrestored',restored);}if(pending!==undefined)cancelAnimationFrame(pending);clearTimer();if(frame.current!==undefined)cancelAnimationFrame(frame.current);frame.current=undefined;if(laserFrame.current!==undefined)cancelAnimationFrame(laserFrame.current);laserFrame.current=undefined;};
  },[]);
  useEffect(()=>{if(['pen','pencil','highlighter','shape'].includes(props.settings.tool))previousTool.current=props.settings.tool;},[props.settings.tool]);
  useEffect(()=>{
    let active=true;
    const release=imageCache.retainImages([...(props.page.background?[props.page.background]:[]),...(props.page.images??[]).map(image=>image.src)]);
    void prepareBackground(props.page).then(()=>{if(active){paintedPage.current=null;paintNow();}}).catch(()=>{if(active)live.current.onActivity?.('The page background could not be displayed. Your ink is preserved.');});
    return()=>{active=false;release();};
  },[props.page.background,props.page.images]);
  useEffect(()=>{const active=interaction.current;if(active&&active.revision!==session.current.revision&&!active.circleSelected){clearTimer();interaction.current=null;live.current.onOverscroll?.(0,false);}if(!interaction.current)schedule();},[props.page,props.historyRevision,props.selectedIds,props.settings.tool,props.settings.eraserSize]);
  const style={position:'absolute' as const,inset:0,width:'100%',height:'100%'};
  return <><canvas ref={base} data-testid="ink-base" style={{position:'absolute',pointerEvents:'none'}} aria-hidden="true"/><canvas ref={overlay} data-testid="ink-overlay" style={{position:'absolute',pointerEvents:'none'}} aria-hidden="true"/><canvas ref={input} width={1} height={1} style={{...style,touchAction:'none',cursor:props.settings.tool==='hand'?'grab':props.settings.tool==='text'?'text':props.settings.tool==='eraser'?'none':'crosshair'}} data-testid="ink-canvas" aria-label="Handwriting page" role="img" onPointerLeave={()=>{cursor.current=null;if(!interaction.current)renderOverlay();}} onContextMenu={event=>{if(props.settings.tool!=='lasso')event.preventDefault();}}/></>;
}
