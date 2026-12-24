import {useLayoutEffect,useRef,useState} from 'react';

type Edge='top'|'bottom';
export function useNoteScroll(activeId:string|null){
  const edge=useRef<Edge>('bottom');
  const shownId=useRef<string|null>(null);
  const [request,setRequest]=useState<{id:string;edge:Edge;serial:number}|null>(null);
  const requestScroll=(id:string,sameNote:boolean)=>{
    const next:Edge=sameNote?(edge.current==='bottom'?'top':'bottom'):'bottom';
    edge.current=next;
    setRequest(previous=>({id,edge:next,serial:(previous?.serial??0)+1}));
  };
  useLayoutEffect(()=>{
    const pane=document.querySelector<HTMLElement>('.writing-pane');
    if(!pane)return;
    if(!activeId){shownId.current=null;pane.scrollTo({top:0,behavior:'instant'});return;}
    const target=request?.id===activeId?request.edge:'bottom';
    edge.current=target;
    let following=true;
    const destination=()=>target==='bottom'?Math.max(0,pane.scrollHeight-pane.clientHeight):0;
    const opening=shownId.current!==activeId;
    shownId.current=activeId;
    const start=opening?0:pane.scrollTop;
    if(opening)pane.scrollTo({top:0,behavior:'instant'});
    const began=performance.now();
    let animating=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame=0;
    const place=()=>{if(following&&!animating)pane.scrollTo({top:destination(),behavior:'instant'});};
    const step=(now:number)=>{
      if(!following)return;
      const progress=Math.min(1,(now-began)/160);
      const eased=1-Math.pow(1-progress,3);
      pane.scrollTo({top:start+(destination()-start)*eased,behavior:'instant'});
      if(progress<1)frame=requestAnimationFrame(step);
      else{animating=false;place();}
    };
    if(animating)frame=requestAnimationFrame(step);else place();
    // Editor mounting, fonts and embedded media can finish after the first layout.
    // Follow those changes only until the user starts navigating or editing.
    const observer=new ResizeObserver(place);
    for(const element of pane.querySelectorAll('.note-editor,.note-heading'))observer.observe(element,{box:'border-box'});
    const stop=()=>{following=false;cancelAnimationFrame(frame);observer.disconnect();};
    for(const event of ['wheel','touchstart','pointerdown','keydown'])pane.addEventListener(event,stop,{passive:true});
    void document.fonts.ready.then(place);
    return()=>{
      following=false;cancelAnimationFrame(frame);observer.disconnect();
      for(const event of ['wheel','touchstart','pointerdown','keydown'])pane.removeEventListener(event,stop);
    };
  },[activeId,request]);
  return requestScroll;
}
