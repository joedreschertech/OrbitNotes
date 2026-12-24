import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {FilePlus2,ImagePlus,Plus,X} from 'lucide-react';
import {importNotebookMedia,type MediaMode,type MediaResult} from './media-import';
import './page-images.css';
type Props={onInsert:(result:MediaResult)=>void;onError:(message:string)=>void;disabled?:boolean};
export function InsertMenu({onInsert,onError,disabled}:Props){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(''),[position,setPosition]=useState({top:0,right:0});
 const anchor=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null),mode=useRef<MediaMode>('current');
 useEffect(()=>{
  if(!open)return;
  const outside=(event:PointerEvent)=>{if(!menu.current?.contains(event.target as Node)&&!anchor.current?.contains(event.target as Node))setOpen(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);anchor.current?.focus();}};
  window.addEventListener('pointerdown',outside);window.addEventListener('keydown',escape);return()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',escape);};
 },[open]);
 const choose=(next:MediaMode)=>{mode.current=next;input.current?.click();};
 const selected=async(files:FileList|null)=>{
  if(!files?.length)return;setOpen(false);setBusy('Opening files…');
  try{onInsert(await importNotebookMedia(Array.from(files),mode.current,setBusy));}catch(error){onError(error instanceof Error?error.message:'These files could not be inserted.');}
  finally{setBusy('');if(input.current)input.current.value='';}
 };
 return <>
  <button ref={anchor} type="button" className="writing-tool insert-tool" aria-label="Insert" title="Insert images or PDF" aria-expanded={open} aria-haspopup="dialog" disabled={disabled||!!busy} onClick={()=>{const box=anchor.current!.getBoundingClientRect();setPosition({top:box.bottom+8,right:Math.max(8,window.innerWidth-box.right)});setOpen(!open);}}><Plus/><span>Insert</span></button>
  <input ref={input} hidden className="media-file-input" aria-label="Choose images or PDF" type="file" multiple accept="image/*,application/pdf,.pdf" onChange={event=>void selected(event.currentTarget.files)}/>
  {open&&createPortal(<div ref={menu} className="notebook-insert-menu" role="dialog" aria-label="Insert into notebook" style={{top:position.top,right:position.right}}><div className="insert-heading"><strong>Insert</strong><button type="button" aria-label="Close insert menu" onClick={()=>setOpen(false)}><X size={16}/></button></div><button type="button" aria-label="Add to this page" onClick={()=>choose('current')}><ImagePlus/><span>Add to this page<small>Move and stretch images or PDF pages</small></span></button><button type="button" aria-label="Create new pages" onClick={()=>choose('pages')}><FilePlus2/><span>Create new pages<small>Full-page images or every PDF page</small></span></button><p>Images and PDFs · up to 30 pages per import</p></div>,document.body)}
  {busy&&createPortal(<div className="media-import-progress" role="status" aria-live="polite">{busy}</div>,document.body)}
 </>;
}
