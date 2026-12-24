import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {InkPalette} from './InkPalette';
import './selection-color.css';
/** Selection color stays separate from the pen's next writing color. */
export function SelectionColor({color,mixed=false,onChange}:{color:string;mixed?:boolean;onChange:(color:string)=>void}){
 const [open,setOpen]=useState(false),id=useId(),root=useRef<HTMLDivElement>(null),popup=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const close=(restore=false)=>{setOpen(false);if(restore)trigger.current?.focus();};
 useEffect(()=>{
  if(!open)return;
  const outside=(event:PointerEvent)=>{if(event.target instanceof Element&&event.target.closest('.ink-palette-menu,.ink-color-sliders'))return;if(!root.current?.contains(event.target as Node)&&!popup.current?.contains(event.target as Node))close();};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();close(true);}};
  document.addEventListener('pointerdown',outside,true);window.addEventListener('keydown',escape,true);
  return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',escape,true);};
 },[open]);
 const apply=(next:string)=>{onChange(next);};
 return <div ref={root} className="selection-color-control">
  <button ref={trigger} type="button" className="selection-color-trigger" aria-label="Selection color" title={mixed?'Mixed selection colors':`Selection color ${color}`} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}><span style={{background:color}}/>{mixed&&<span className="selection-color-mixed" aria-hidden="true">•</span>}</button>
  {open&&createPortal(<div ref={popup} id={id} className="selection-color-popover" role="dialog" aria-label="Change selection color"><span>Selection color</span><InkPalette color={color} mixed={mixed} onChange={apply} prefix="Selection color" customLabel="Custom selection color"/></div>,document.body)}
 </div>;
}
