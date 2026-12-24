import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {SlidersHorizontal,X} from 'lucide-react';

/** The app owns this popup so saving a color is available alongside its sliders. */
export function InkColorSliders({color,label,onChange,onAdd}:{color:string;label:string;onChange:(color:string)=>void;onAdd:()=>void}){
 const [open,setOpen]=useState(false),[position,setPosition]=useState({left:12,top:12});
 const trigger=useRef<HTMLButtonElement>(null),popup=useRef<HTMLDivElement>(null),id=useId();
 const close=(focus=false)=>{setOpen(false);if(focus)trigger.current?.focus();};
 useEffect(()=>{
  if(!open)return;
  const positionPopup=()=>{const rect=trigger.current?.getBoundingClientRect();if(!rect)return;setPosition({left:Math.max(12,Math.min(innerWidth-276,rect.left-120)),top:Math.max(12,Math.min(innerHeight-330,rect.bottom+300<innerHeight?rect.bottom+8:rect.top-306))});};
  const outside=(event:PointerEvent)=>{if(!popup.current?.contains(event.target as Node)&&!trigger.current?.contains(event.target as Node))close();};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();close(true);}};
  positionPopup();popup.current?.querySelector<HTMLInputElement>('input')?.focus();
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape);window.addEventListener('resize',positionPopup);
  return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape);window.removeEventListener('resize',positionPopup);};
 },[open]);
 const channels=[0,1,2].map(index=>parseInt(color.slice(1+index*2,3+index*2),16)||0);
 const changeChannel=(index:number,value:number)=>onChange('#'+channels.map((channel,at)=>(at===index?value:channel).toString(16).padStart(2,'0')).join(''));
 return <>
  <button ref={trigger} type="button" className="ink-color-sliders-trigger" aria-label={label==='Custom ink color'?'Ink color sliders':'Selection color sliders'} title="Color sliders" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}><span style={{background:color}}/><SlidersHorizontal size={15} aria-hidden="true"/></button>
  {open&&createPortal(<div ref={popup} id={id} role="dialog" aria-label="Color sliders" className="ink-color-sliders" style={position}>
   <div className="ink-color-sliders-heading"><strong>Color sliders</strong><button type="button" aria-label="Close color sliders" onClick={()=>close(true)}><X size={16} aria-hidden="true"/></button></div>
   <label className="ink-color-picker"><span>Custom color</span><input type="color" aria-label={label} value={color} onChange={event=>onChange(event.target.value)}/><output>{color.toUpperCase()}</output></label>
   {['Red','Green','Blue'].map((channel,index)=><label className="ink-color-channel" key={channel}><span>{channel}<output>{channels[index]}</output></span><input type="range" aria-label={`${channel} color channel`} min="0" max="255" step="1" value={channels[index]} onChange={event=>changeChannel(index,Number(event.target.value))}/></label>)}
   <button type="button" className="ink-palette-add" aria-label="Add color to palette" onClick={onAdd}>Add color to palette</button>
  </div>,document.body)}
 </>;
}
