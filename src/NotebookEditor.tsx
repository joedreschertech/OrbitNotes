import {useLayoutEffect,useRef,useState} from 'react';
import type {Note} from './vault';
import type {Notebook} from './handwriting/types';
import type {NotebookHost} from './handwriting/embed-types';
import {AI_EVENTS,type AIContext} from './ai-types';
import './notebooks.css';

/** The writing surface shares this record's synchronous save path, with isolated styles. */
export function NotebookEditor({note,theme,onChange,isCurrent}:{note:Note;theme:string;onChange:(book:Notebook)=>void;isCurrent:()=>boolean}){
 const live=useRef({note,onChange});live.current={note,onChange};
 const [token]=useState(()=>crypto.randomUUID());
 const [mounted,setMounted]=useState(false),[ready,setReady]=useState(false);
 const frame=useRef<HTMLIFrameElement>(null),host=useRef<NotebookHost|null>(null);
 const detachActivity=useRef<(()=>void)|null>(null);
 function bindWritingActivity(){
  detachActivity.current?.();const doc=frame.current?.contentDocument;if(!doc)return;let pointer:number|null=null,nativeActive=false;
  const notify=(active:boolean)=>{
   // Leave text entry when writing resumes, so iPadOS cannot keep a nearby
   // title or assistant field focused as a handwriting-to-text destination.
   const focused=document.activeElement;
   if(active&&focused instanceof HTMLElement&&(focused.matches('input,textarea')||focused.isContentEditable))focused.blur();
   window.dispatchEvent(new CustomEvent('joenotes-writing-activity',{detail:{active}}));
  };
  const start=(event:PointerEvent)=>{const target=event.target as Element|null;if(nativeActive||event.pointerType==='touch'||event.button!==0||!target?.closest?.('[data-testid="ink-canvas"]'))return;pointer=event.pointerId;notify(true);};
  const finish=(event:PointerEvent)=>{if(pointer!==event.pointerId||nativeActive)return;pointer=null;notify(false);};
  const penActivity=(event:Event)=>{const detail=(event as CustomEvent<{active:boolean;pointerId:number}>).detail;if(!detail||!Number.isFinite(detail.pointerId))return;if(detail.active){pointer=detail.pointerId;nativeActive=true;notify(true);}else if(pointer===detail.pointerId){pointer=null;nativeActive=false;notify(false);}};
  const reset=()=>{nativeActive=false;if(pointer!==null){pointer=null;notify(false);}};const hidden=()=>{if(doc.visibilityState==='hidden')reset();};
  doc.defaultView?.addEventListener('blur',reset);doc.addEventListener('visibilitychange',hidden);
  doc.addEventListener('pointerdown',start,true);doc.addEventListener('pointerup',finish,true);doc.addEventListener('pointercancel',finish,true);
  doc.addEventListener('joenotes-pen-activity',penActivity);
  detachActivity.current=()=>{doc.defaultView?.removeEventListener('blur',reset);doc.removeEventListener('visibilitychange',hidden);doc.removeEventListener('pointerdown',start,true);doc.removeEventListener('pointerup',finish,true);doc.removeEventListener('pointercancel',finish,true);doc.removeEventListener('joenotes-pen-activity',penActivity);if(pointer!==null)notify(false);};
 }
 useLayoutEffect(()=>()=>{detachActivity.current?.();},[]);
 const inkContext=useRef<{pageId:string;selectedStrokeIds:string[]}|null>(null);
 useLayoutEffect(()=>{
  let alive=true;
  const assertCurrent=()=>{if(!alive||!isCurrent())throw new Error('This notebook session has closed. Reopen the current notebook before writing.');};
  const bridge:NotebookHost={
   load:()=>{assertCurrent();const book=live.current.note.notebook;if(!book)throw new Error('This notebook could not be opened. Restore an editable backup.');return {...book,title:live.current.note.title};},
   save:book=>{assertCurrent();live.current.onChange(book);},theme:theme==='light'?'light':'dark',title:note.title,
   onReady:()=>{if(alive&&isCurrent())setReady(true);},
   onContext:value=>{if(!alive||!isCurrent())return;inkContext.current=value;window.dispatchEvent(new CustomEvent<AIContext>(AI_EVENTS.context,{detail:{noteId:live.current.note.id,content:live.current.note.content,...(value?{handwriting:value}:{})} as AIContext}));},
  };
  host.current=bridge;window.__joeNotebookHosts={...window.__joeNotebookHosts,[token]:bridge};setMounted(true);
  const contextRequested=()=>{if(inkContext.current)bridge.onContext?.(inkContext.current);};
  window.addEventListener(AI_EVENTS.requestContext,contextRequested);
  return()=>{alive=false;window.removeEventListener(AI_EVENTS.requestContext,contextRequested);const {[token]:_removed,...remaining}=window.__joeNotebookHosts||{};window.__joeNotebookHosts=remaining;host.current=null;};
 },[token]);
 useLayoutEffect(()=>{
  if(host.current)host.current.theme=theme==='light'?'light':'dark';
  const child=frame.current?.contentWindow;if(child)child.dispatchEvent(new Event('joenotes-notebook-theme'));
 },[theme,ready]);
 useLayoutEffect(()=>{if(host.current)host.current.title=note.title;frame.current?.contentWindow?.dispatchEvent(new Event('joenotes-notebook-title'));},[note.title,ready]);
 return <div className="notebook-editor" aria-label="Notebook handwriting editor" aria-busy={!ready}>
  {!ready&&<div className="notebook-opening" role="status">Opening notebook…</div>}
  {mounted&&<iframe ref={frame} onLoad={bindWritingActivity} title={`${note.title} — Notebook`} src={`./notebook.html#${token}`} className="notebook-frame" allow="clipboard-write"/>}
 </div>;
}
