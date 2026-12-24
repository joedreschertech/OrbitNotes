/** Vertical speed in pixels per second, with a comfortable stationary zone. */
export function autoscrollVelocity(displacement:number):number{
 if(!Number.isFinite(displacement)||Math.abs(displacement)<=10)return 0;
 const distance=Math.abs(displacement)-10;
 const speed=Math.pow(distance,1.35)*3+Math.pow(Math.max(0,distance-80),2)*.25;
 return Math.sign(displacement)*Math.min(12000,speed);
}

function scrollableAncestor(target:EventTarget|null,doc:Document):HTMLElement|null{
 const view=doc.defaultView;
 if(!view||!(target instanceof view.Element))return null;
 for(let node:Element|null=target;node;node=node.parentElement){
  if(!(node instanceof view.HTMLElement))continue;
  const overflow=view.getComputedStyle(node).overflowY;
  if(/^(auto|scroll|overlay)$/.test(overflow)&&node.scrollHeight>node.clientHeight+1)return node;
 }
 const root=doc.scrollingElement;
 if(root instanceof view.HTMLElement&&root.scrollHeight>root.clientHeight+1&&view.getComputedStyle(root).overflowY!=='hidden')return root;
 return null;
}

/** Installs one mouse autoscroll controller and returns its complete cleanup. */
export function installAutoscroll(doc:Document=document):()=>void{
 const view=doc.defaultView;
 if(!view)return()=>{};
 let active:{pane:HTMLElement;anchorY:number;pointerY:number;indicator:HTMLElement;previousTime:number|null;position:number}|null=null;
 let frame=0;
 let suppressAuxiliary=false;
 let suppressContext=false;
 let suppressClick=false;
 const stop=()=>{
  if(frame)view.cancelAnimationFrame(frame);
  frame=0;
  active?.indicator.remove();
  active=null;
  doc.documentElement.classList.remove('autoscroll-active','autoscroll-up','autoscroll-down');
 };
 const tick=(time:number)=>{
  if(!active)return;
  if(!active.pane.isConnected||doc.hidden){stop();return;}
  const elapsed=active.previousTime===null?0:Math.min(50,time-active.previousTime);
  active.previousTime=time;
  const velocity=autoscrollVelocity(active.pointerY-active.anchorY);
  doc.documentElement.classList.toggle('autoscroll-up',velocity<0);
  doc.documentElement.classList.toggle('autoscroll-down',velocity>0);
  active.position=Math.max(0,Math.min(active.pane.scrollHeight-active.pane.clientHeight,active.position+velocity*elapsed/1000));
  active.pane.scrollTo({top:active.position,behavior:'instant'});
  frame=view.requestAnimationFrame(tick);
 };
 const down=(event:MouseEvent)=>{
  if(active){
   suppressAuxiliary=event.button===1;
   suppressContext=event.button===2;
   suppressClick=event.button===0;
   event.preventDefault();event.stopImmediatePropagation();stop();return;
  }
  suppressClick=false;
  if(event.button!==1)return;
  if(event.target instanceof view.Element&&event.target.closest('a[href]'))return;
  const pane=scrollableAncestor(event.target,doc);
  if(!pane)return;
  event.preventDefault();event.stopImmediatePropagation();
  suppressAuxiliary=true;
  const indicator=doc.createElement('div');
  indicator.className='autoscroll-anchor';
  indicator.setAttribute('role','status');
  indicator.setAttribute('aria-label','Autoscroll active. Move mouse up or down to scroll. Click or press Escape to stop.');
  indicator.style.left=`${event.clientX}px`;indicator.style.top=`${event.clientY}px`;
  indicator.innerHTML='<span aria-hidden="true">▴<i></i>▾</span>';
  doc.body.append(indicator);
  active={pane,anchorY:event.clientY,pointerY:event.clientY,indicator,previousTime:null,position:pane.scrollTop};
  doc.documentElement.classList.add('autoscroll-active');
  frame=view.requestAnimationFrame(tick);
 };
 const move=(event:MouseEvent)=>{if(active)active.pointerY=event.clientY;};
 const auxiliary=(event:MouseEvent)=>{
  if(event.button===1&&suppressAuxiliary){suppressAuxiliary=false;event.preventDefault();event.stopImmediatePropagation();}
 };
 const context=(event:MouseEvent)=>{
  if(suppressContext){suppressContext=false;event.preventDefault();event.stopImmediatePropagation();}
 };
 const click=(event:MouseEvent)=>{
  if(suppressClick){suppressClick=false;event.preventDefault();event.stopImmediatePropagation();}
 };
 const key=(event:KeyboardEvent)=>{
  if(active&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();stop();}
 };
 const visibility=()=>{if(doc.hidden)stop();};
 doc.addEventListener('mousedown',down,true);
 doc.addEventListener('mousemove',move,true);
 doc.addEventListener('auxclick',auxiliary,true);
 doc.addEventListener('contextmenu',context,true);
 doc.addEventListener('click',click,true);
 doc.addEventListener('keydown',key,true);
 doc.addEventListener('wheel',stop,{capture:true,passive:true});
 doc.addEventListener('visibilitychange',visibility);
 view.addEventListener('blur',stop);
 return()=>{
  stop();
  doc.removeEventListener('mousedown',down,true);
  doc.removeEventListener('mousemove',move,true);
  doc.removeEventListener('auxclick',auxiliary,true);
  doc.removeEventListener('contextmenu',context,true);
  doc.removeEventListener('click',click,true);
  doc.removeEventListener('keydown',key,true);
  doc.removeEventListener('wheel',stop,true);
  doc.removeEventListener('visibilitychange',visibility);
  view.removeEventListener('blur',stop);
 };
}
