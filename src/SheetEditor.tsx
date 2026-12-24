import {forwardRef,useEffect,useImperativeHandle,useRef,useState} from 'react';
import type {EmbeddedSheet} from './sheets-model';
import './sheets.css';

export type SheetEditorHandle={flush:()=>Promise<void>};
type Props={sessionId:string;sheet:EmbeddedSheet;visible:boolean;transitioning:boolean;onSave:(sheet:EmbeddedSheet,previewOnly?:boolean)=>Promise<void>};
export const SheetEditor=forwardRef<SheetEditorHandle,Props>(function SheetEditor({sessionId,sheet,visible,transitioning,onSave},handle){
 const frame=useRef<HTMLIFrameElement>(null);
 const current=useRef(sheet);current.current=sheet;
 const session=useRef(sessionId);session.current=sessionId;
 const showing=useRef(visible);showing.current=visible;
 const save=useRef(onSave);save.current=onSave;
 const loaded=useRef<string|null>(null),ready=useRef(false),dirty=useRef(0),saved=useRef(0);
 const [status,setStatus]=useState('Opening JoeCells…'),[error,setError]=useState(''),[warning,setWarning]=useState('');
 const pending=useRef(new Map<string,{resolve:()=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}>());
 const writes=useRef(Promise.resolve());
 const flushRef=useRef<()=>Promise<void>>(()=>Promise.resolve());
 const post=(value:object)=>frame.current?.contentWindow?.postMessage(value,location.origin);
 const load=()=>{if(ready.current&&loaded.current!==session.current){loaded.current=session.current;dirty.current=0;saved.current=0;setStatus('Opening sheet…');post({type:'joecells:load',id:session.current,title:current.current.title,data:current.current.data});}};
 useEffect(load,[sessionId]);
 flushRef.current=async()=>{
  if(!ready.current||!loaded.current)return;
  const requestId=crypto.randomUUID();
  await new Promise<void>((resolve,reject)=>{
   const timer=setTimeout(()=>{pending.current.delete(requestId);reject(new Error('The sheet is still saving. Keep this tab open and try again.'));},30000);
   pending.current.set(requestId,{resolve,reject,timer});
   post({type:'joecells:flush',id:loaded.current,requestId});
  });
  await writes.current;
 };
 useImperativeHandle(handle,()=>({flush:()=>flushRef.current()}),[]);
 useEffect(()=>{
  const receive=(event:MessageEvent)=>{
   if(event.source!==frame.current?.contentWindow||event.origin!==location.origin)return;
   const value=event.data;
   if(!value||typeof value.type!=='string')return;
   if(value.type==='joecells:ready'){ready.current=true;load();}
   if(value.id&&value.id!==loaded.current)return;
   if(value.type==='joecells:loaded'){setError('');setWarning('');setStatus('All changes saved');}
   if(value.type==='joecells:dirty'){dirty.current=value.revision??dirty.current+1;setStatus('Saving…');}
   if(value.type==='joecells:warning')setWarning(value.message);
   if(value.type==='joecells:saving')setStatus('Saving…');
   if(value.type==='joecells:saved'){
    const revision=value.revision??dirty.current;
    if(revision<saved.current)return;
    setStatus('Saving…');
    const record={...current.current,data:value.data,...(Array.isArray(value.previews)?{previews:value.previews}:{}),updatedAt:Date.now()};
    writes.current=writes.current.catch(()=>{}).then(()=>save.current(record));
    void writes.current.then(()=>{saved.current=Math.max(saved.current,revision);post({type:'joecells:persisted',id:value.id,revision});setStatus(saved.current>=dirty.current?'All changes saved':'Saving…');setError('');}).catch(error=>{setError(error instanceof Error?error.message:'The sheet could not be saved.');});
   }
   if(value.type==='joecells:preview'){
    const revision=value.revision;
    void writes.current.then(async()=>{
     if(value.id!==loaded.current||revision!==saved.current||revision<dirty.current)return;
     setWarning(typeof value.warning==='string'?value.warning:'');
     if(Array.isArray(value.previews))await save.current({...current.current,previews:value.previews},true);
    }).catch(()=>setWarning('The workbook is saved. Its preview could not be refreshed.'));
   }
   if(value.type==='joecells:flushed'){
    const task=pending.current.get(value.requestId);
    if(task){clearTimeout(task.timer);pending.current.delete(value.requestId);void writes.current.then(task.resolve,task.reject);}
   }
   if(value.type==='joecells:error'){
    const message=typeof value.message==='string'?value.message:'JoeCells could not complete that action.';
    setError(message);
    for(const task of pending.current.values()){clearTimeout(task.timer);task.reject(new Error(message));}
    pending.current.clear();
   }
  };
  const closing=(event:BeforeUnloadEvent)=>{
   if(window.joeDesktop?.onSheetClose||!showing.current||dirty.current<=saved.current)return;
   event.preventDefault();event.returnValue='';
   const requestId=crypto.randomUUID();
   post({type:'joecells:flush',id:loaded.current,requestId});
  };
  const stopClose=window.joeDesktop?.onSheetClose?.(async()=>{
   if(!showing.current)return;
   const editorFrame=frame.current;
   if(editorFrame)editorFrame.inert=true;
   try{await flushRef.current();}
   catch(error){if(editorFrame)editorFrame.inert=false;throw error;}
  });
  window.addEventListener('beforeunload',closing);
  window.addEventListener('message',receive);
  return()=>{stopClose?.();window.removeEventListener('beforeunload',closing);window.removeEventListener('message',receive);for(const task of pending.current.values()){clearTimeout(task.timer);task.reject(new Error('The sheet session closed.'));}};
 },[]);
 return <section className="sheet-workspace" hidden={!visible} aria-label="JoeCells sheet editor">
  <div className="sheet-status" role="status">{error||warning||status}</div>
  <iframe inert={transitioning} ref={frame} title="JoeCells spreadsheet" src="./joecells/index.html" allow="clipboard-read; clipboard-write; cross-origin-isolated"/>
 </section>;
});
