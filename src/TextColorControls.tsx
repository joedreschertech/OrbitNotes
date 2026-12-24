import {useState} from 'react';
import * as ContextMenu from '@radix-ui/react-context-menu';
import {Check} from 'lucide-react';
import {Modal} from './Dialogs';
import {HIGHLIGHT_COLORS,TEXT_COLORS,normalizeTextColor} from './text-colors';
import './text-color-controls.css';

export type ColorMode='highlight'|'text';
const title=(mode:ColorMode)=>mode==='highlight'?'Highlight color':'Text color';
const resetLabel=(mode:ColorMode)=>mode==='highlight'?'Remove highlight':'Default text color';
const choices=(mode:ColorMode)=>mode==='highlight'?HIGHLIGHT_COLORS:TEXT_COLORS;
const colorLabel=(name:string,mode:ColorMode)=>`${name} ${mode==='highlight'?'highlight':'text'}`;

export function ColorPaletteDialog({mode,current,onClose,onApply}:{mode:ColorMode;current?:string;onClose:()=>void;onApply:(color:string|null)=>void}) {
 const [custom,setCustom]=useState(normalizeTextColor(current)||'#a855f7');
 return <Modal title={title(mode)} open onClose={onClose}>
  <div className="color-palette" role="group" aria-label={title(mode)}>
   {choices(mode).map(color=><button type="button" key={color.value} className="color-choice" aria-label={colorLabel(color.name,mode)} aria-pressed={normalizeTextColor(current)===color.value} onClick={()=>onApply(color.value)}>
    <span className="color-swatch" style={{backgroundColor:color.value}} aria-hidden="true"/><span>{color.name}</span>
    {normalizeTextColor(current)===color.value&&<Check size={13} aria-hidden="true"/>}
   </button>)}
  </div>
  <div className="color-custom"><label htmlFor="note-custom-color">Custom color</label><input id="note-custom-color" type="color" value={custom} onChange={event=>setCustom(event.target.value)}/><button type="button" className="secondary-button" onClick={()=>{const color=normalizeTextColor(custom);if(color)onApply(color);}}>Apply custom color</button></div>
  <div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>onApply(null)}>{resetLabel(mode)}</button></div>
 </Modal>;
}

export function ColorPaletteSubmenu({mode,current,onApply,onCustom}:{mode:ColorMode;current?:string;onApply:(color:string|null)=>void;onCustom:()=>void}) {
 return <ContextMenu.Sub><ContextMenu.SubTrigger className="format-menu-item">{title(mode)}<span aria-hidden="true">›</span></ContextMenu.SubTrigger>
  <ContextMenu.Portal><ContextMenu.SubContent className="format-menu color-submenu" aria-label={title(mode)}>
   {choices(mode).map(color=><ContextMenu.Item key={color.value} className="format-menu-item color-menu-choice" aria-label={colorLabel(color.name,mode)} onSelect={()=>onApply(color.value)}>
    <span className="color-swatch" style={{backgroundColor:color.value}} aria-hidden="true"/><span>{color.name}</span>{normalizeTextColor(current)===color.value&&<Check size={13} aria-hidden="true"/>}
   </ContextMenu.Item>)}
   <ContextMenu.Separator className="format-menu-separator"/>
   <ContextMenu.Item className="format-menu-item" onSelect={onCustom}>Custom color…</ContextMenu.Item>
   <ContextMenu.Item className="format-menu-item" onSelect={()=>onApply(null)}>{resetLabel(mode)}</ContextMenu.Item>
  </ContextMenu.SubContent></ContextMenu.Portal>
 </ContextMenu.Sub>;
}
