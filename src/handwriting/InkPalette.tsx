import {useEffect,useRef,useState} from 'react';
import type {CSSProperties,PointerEvent as ReactPointerEvent} from 'react';
import * as ContextMenu from '@radix-ui/react-context-menu';
import {addPaletteColor,PALETTE_EVENT,PALETTE_KEY,parsePalette,removePaletteColor,reorderPaletteColor,type InkPaletteKind,type InkPalettes} from './ink-palette';
import {InkColorSliders} from './InkColorSliders';
import './ink-palette.css';

const read=()=>{try{return parsePalette(localStorage.getItem(PALETTE_KEY));}catch{return parsePalette(null);}};
type PaletteDrag={color:string;x:number;y:number;active:boolean;preview:InkPalettes};
export function InkPalette({color,kind='pen',onChange,prefix='Ink color',customLabel='Custom ink color',mixed=false}:{color:string;kind?:InkPaletteKind;onChange:(color:string)=>void;prefix?:string;customLabel?:string;mixed?:boolean}){
 const [palettes,setPalettes]=useState(read),[status,setStatus]=useState(''),[dragging,setDragging]=useState<string|null>(null);
 const root=useRef<HTMLDivElement>(null),drag=useRef<PaletteDrag|null>(null),suppressClick=useRef(false);
 useEffect(()=>{const update=()=>setPalettes(read());window.addEventListener(PALETTE_EVENT,update);window.addEventListener('storage',update);return()=>{window.removeEventListener(PALETTE_EVENT,update);window.removeEventListener('storage',update);};},[]);
 useEffect(()=>{if(!status)return;const timer=window.setTimeout(()=>setStatus(''),2400);return()=>window.clearTimeout(timer);},[status]);
 const persist=(next:InkPalettes)=>{
  try{localStorage.setItem(PALETTE_KEY,JSON.stringify(next));setPalettes(next);window.dispatchEvent(new Event(PALETTE_EVENT));return true;}
  catch{setPalettes(read());setStatus('The color palette could not be saved. Please try again.');return false;}
 };
 const add=()=>{
  const current=read();
  if(current[kind].includes(color.toLowerCase())){setStatus('This color is already in your palette.');return;}
  if(current[kind].length>=32){setStatus('Remove a color before adding another.');return;}
  if(persist(addPaletteColor(current,kind,color)))setStatus('Color added to palette.');
 };
 const reorder=(value:string,destination:number)=>{const initial=read(),next=reorderPaletteColor(initial,kind,value,destination);if(next!==initial&&persist(next))setStatus('Color moved in palette.');};
 const begin=(event:ReactPointerEvent<HTMLButtonElement>,value:string)=>{if(event.button!==0)return;suppressClick.current=false;drag.current={color:value,x:event.clientX,y:event.clientY,active:false,preview:read()};event.currentTarget.setPointerCapture(event.pointerId);};
 const move=(event:ReactPointerEvent<HTMLDivElement>)=>{
  const current=drag.current;if(!current)return;
  if(!current.active&&Math.hypot(event.clientX-current.x,event.clientY-current.y)<6)return;
  if(!current.active&&event.isTrusted)event.currentTarget.setPointerCapture(event.pointerId);
  drag.current={...current,active:true};setDragging(current.color);event.preventDefault();
  const target=document.elementsFromPoint(event.clientX,event.clientY).map(element=>element.closest<HTMLButtonElement>('[data-palette-color]')).find(element=>element&&root.current?.contains(element));
  if(!target)return;
  const preview=reorderPaletteColor(current.preview,kind,current.color,current.preview[kind].indexOf(target.dataset.paletteColor!));drag.current={...current,active:true,preview};setPalettes(preview);
 };
 const finish=(cancel=false)=>{const current=drag.current;drag.current=null;setDragging(null);if(!current?.active)return;suppressClick.current=true;if(cancel){setPalettes(read());return;}if(persist(current.preview))setStatus('Color moved in palette.');};
 return <div ref={root} className="ink-palette-control" onPointerMove={move} onPointerUp={()=>finish()} onPointerCancel={()=>finish(true)} onLostPointerCapture={event=>{if(event.target===event.currentTarget&&drag.current)finish(true);}}>
  <div className="writing-colors" role="group" aria-label={prefix==='Ink color'?'Ink colors':'Selection colors'}>
   {palettes[kind].map((value,index)=><ContextMenu.Root key={value}><ContextMenu.Trigger asChild><button type="button" className={`writing-color${dragging===value?' is-dragging':''}`} style={{'--ink':value} as CSSProperties} data-palette-color={value} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight" aria-label={`${prefix} ${value}`} aria-pressed={!mixed&&color.toLowerCase()===value} title={`${value} · Drag to reorder · Right-click for options`} onPointerDown={event=>begin(event,value)} onClick={()=>{if(suppressClick.current){suppressClick.current=false;return;}setStatus('');onChange(value);}} onKeyDown={event=>{
    if(event.altKey&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();reorder(value,index+({ArrowUp:-1,ArrowDown:1,ArrowLeft:-2,ArrowRight:2}[event.key]??0));}
    if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')){event.preventDefault();const rect=event.currentTarget.getBoundingClientRect();event.currentTarget.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:rect.left+rect.width/2,clientY:rect.bottom}));}
   }}><span/></button></ContextMenu.Trigger><ContextMenu.Portal><ContextMenu.Content className="ink-palette-menu" aria-label="Color actions"><ContextMenu.Item className="ink-palette-menu-item" disabled={index===0} onSelect={()=>reorder(value,index-1)}>Move color earlier</ContextMenu.Item><ContextMenu.Item className="ink-palette-menu-item" disabled={index===palettes[kind].length-1} onSelect={()=>reorder(value,index+1)}>Move color later</ContextMenu.Item><ContextMenu.Item className="ink-palette-menu-item" onSelect={()=>{if(persist(removePaletteColor(read(),kind,value)))setStatus('Color removed from palette.');}}>Remove color from palette</ContextMenu.Item></ContextMenu.Content></ContextMenu.Portal></ContextMenu.Root>)}
  </div>
  <InkColorSliders color={color} label={customLabel} onChange={value=>{setStatus('');onChange(value);}} onAdd={add}/>
  <span className="ink-palette-status" role="status">{status}</span>
 </div>;
}
