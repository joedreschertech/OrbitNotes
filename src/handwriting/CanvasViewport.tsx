import {useEffect,useRef,useState} from 'react';
import {InkCanvas,type InkCanvasProps} from './InkCanvas';
/** Keep full resolution ink surfaces only around the visible writing area. */
export function CanvasViewport({force=false,...props}:InkCanvasProps&{force?:boolean}){
 const ref=useRef<HTMLDivElement>(null),pointer=useRef<number|null>(null),[visible,setVisible]=useState(false),[writing,setWriting]=useState(false);
 useEffect(()=>{const el=ref.current;if(!el)return;const observer=new IntersectionObserver(entries=>setVisible(entries[0].isIntersecting),{root:el.closest('.paper-scroll'),rootMargin:'750px 0px'});observer.observe(el);return()=>observer.disconnect();},[]);
 useEffect(()=>{const start=(event:PointerEvent)=>{if(event.pointerType==='pen'&&ref.current?.contains(event.target as Node)){pointer.current=event.pointerId;setWriting(true);}};const finish=(event:PointerEvent)=>{if(pointer.current===event.pointerId){pointer.current=null;setWriting(false);}};const reset=()=>{pointer.current=null;setWriting(false);};window.addEventListener('pointerdown',start,true);window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',finish);window.addEventListener('blur',reset);return()=>{window.removeEventListener('pointerdown',start,true);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',finish);window.removeEventListener('blur',reset);};},[]);
 return <div ref={ref} style={{position:'absolute',inset:0}}>{(visible||force||writing)&&<InkCanvas {...props}/>}</div>;
}
