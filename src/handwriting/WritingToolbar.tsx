import {useEffect,useId,useState} from 'react';
import {Download,Eraser,Highlighter,Lasso,PanelLeft,PenTool,Pencil,Redo2,Settings2,Undo2,Minus,Plus} from 'lucide-react';
import type {ReactNode} from 'react';
import type {LucideIcon} from 'lucide-react';
import type {Settings,Tool} from './types';
import {InkPalette} from './InkPalette';
import './ipad.css';
import './editing-toolbar.css';

export type WritingToolbarProps={
 settings:Settings;
 onChange:(patch:Partial<Settings>)=>void; onTool:(tool:Tool)=>void;
 onColor:(color:string)=>void; onUndo:()=>void; onRedo:()=>void;
 canUndo:boolean; canRedo:boolean; onSettings:()=>void;
 onPages:()=>void; onExport:()=>void; sidebar:boolean;
 insertControl?:ReactNode;onZoomOut?:()=>void;onZoomIn?:()=>void;zoom?:number;
};
const writingTools:{id:Tool;label:string;key:string;icon:LucideIcon}[]=[
 {id:'pen',label:'Pen',key:'P',icon:PenTool},
 {id:'pencil',label:'Pencil',key:'2',icon:Pencil},
 {id:'highlighter',label:'Highlighter',key:'H',icon:Highlighter},
 {id:'eraser',label:'Eraser',key:'E',icon:Eraser},
 {id:'lasso',label:'Lasso',key:'V',icon:Lasso},
];
function Action({label,icon:Icon,onClick,disabled=false,pressed}:{label:string;icon:LucideIcon;onClick:()=>void;disabled?:boolean;pressed?:boolean}){
 return <button type="button" className={`writing-action ${pressed?'is-active':''}`} aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}><Icon aria-hidden="true" size={20} strokeWidth={1.7}/></button>;
}
function Stabilization({settings,onChange}:Pick<WritingToolbarProps,'settings'|'onChange'>){
 const amount=Math.round(settings.stabilization/.85*100);
 return <label className="writing-stabilization"><span>Stroke stabilization <output>{amount}%</output></span><input aria-label="Stroke stabilization" type="range" min="0" max="100" step="1" value={amount} onChange={event=>onChange({stabilization:Number(event.target.value)*.85/100})}/></label>;
}
function WritingOptions({settings,onChange,onColor}:Pick<WritingToolbarProps,'settings'|'onChange'|'onColor'>){
 const widths=settings.tool==='highlighter'?[10,20,30]:[1.2,2.4,4.5];
 return <>
  {settings.tool==='pen'&&<label className="writing-select"><span className="writing-sr-only">Pen style</span><select aria-label="Pen style" value={settings.penStyle} onChange={event=>onChange({penStyle:event.target.value as Settings['penStyle']})}><option value="fountain">Fountain pen</option><option value="ballpoint">Ball pen</option><option value="brush">Brush pen</option></select></label>}
  <InkPalette color={settings.color} kind={settings.tool==='highlighter'?'highlighter':'pen'} onChange={onColor}/>
  <div className="writing-widths" aria-label="Line widths">{widths.map((width,index)=><button type="button" key={width} aria-label={`Line width preset ${index+1}`} title={`${width} ${settings.tool==='highlighter'?'px':'pt'}`} aria-pressed={Math.abs(settings.width-width)<.1} onClick={()=>onChange({width})}><span style={{width:Math.min(15,width+2),height:Math.min(15,width+2)}}/></button>)}</div>
  <label className="writing-width-slider"><span>Width <output>{settings.tool==='highlighter'?`${Math.round(settings.width)} px`:`${settings.width.toFixed(1)} pt`}</output></span><input aria-label="Ink width" type="range" min={settings.tool==='highlighter'?'1':'.3'} max={settings.tool==='highlighter'?'36':'12'} step={settings.tool==='highlighter'?'1':'.1'} value={settings.width} onChange={event=>onChange({width:Number(event.target.value)})}/></label>
  <Stabilization settings={settings} onChange={onChange}/>
  {settings.tool==='highlighter'&&<label className="writing-inline-check"><input type="checkbox" checked={settings.straightHighlighter} onChange={event=>onChange({straightHighlighter:event.target.checked})}/>Straight highlight</label>}
 </>;
}
function EditingOptions({settings,onChange}:Pick<WritingToolbarProps,'settings'|'onChange'>){
 if(settings.tool==='eraser')return <>
  <label className="writing-select"><span>Erase</span><select aria-label="Eraser mode" value={settings.eraserMode} onChange={event=>onChange({eraserMode:event.target.value as Settings['eraserMode']})}><option value="stroke">Whole stroke</option><option value="segment">Precise segments</option></select></label>
  <label className="writing-select"><span>Ink</span><select aria-label="Erase ink type" value={settings.eraserFilter==='tape'?'all':settings.eraserFilter} onChange={event=>onChange({eraserFilter:event.target.value as Settings['eraserFilter'],eraseHighlighterOnly:false})}><option value="all">All handwriting</option><option value="pen">Pen only</option><option value="pencil">Pencil only</option><option value="highlighter">Highlighter only</option></select></label>
  <label className="writing-eraser-size"><span>Eraser size <output>{settings.eraserSize} pt</output></span><input aria-label="Eraser size" type="range" min="4" max="80" value={settings.eraserSize} onChange={event=>onChange({eraserSize:Number(event.target.value)})}/></label>
 </>;
 return <><label className="writing-select"><span>Selection</span><select aria-label="Lasso shape" value={settings.lassoMode} onChange={event=>onChange({lassoMode:event.target.value as Settings['lassoMode']})}><option value="freehand">Freehand</option><option value="rectangle">Rectangle</option></select></label><p className="writing-option-hint">Draw around or across handwriting to select it. Drag selected ink to move it.</p></>;
}
export function WritingToolbar(props:WritingToolbarProps){
 const {settings}=props;
 const [optionsOpen,setOptionsOpen]=useState(true),optionsId=useId();
 useEffect(()=>setOptionsOpen(true),[settings.tool]);
 const selectTool=(tool:Tool)=>{
  if(tool===settings.tool){setOptionsOpen(open=>!open);return;}
  setOptionsOpen(true);props.onTool(tool);
 };
 const writing=['pen','pencil','highlighter'].includes(settings.tool);
 return <div className="writing-chrome">
  <div className="writing-tool-rail">
   <div className="writing-history"><Action label="Undo (⌘Z)" icon={Undo2} disabled={!props.canUndo} onClick={props.onUndo}/><Action label="Redo (⇧⌘Z)" icon={Redo2} disabled={!props.canRedo} onClick={props.onRedo}/></div>
   <div className="writing-tools" role="toolbar" aria-label="Writing tools">{writingTools.map(({id,label,key,icon:Icon})=><button type="button" className={`writing-tool ${settings.tool===id?'is-active':''}`} aria-label={`${label} (${key})`} aria-pressed={settings.tool===id} aria-expanded={settings.tool===id&&optionsOpen} aria-controls={optionsId} key={id} title={`${label} · ${key}`} onClick={()=>selectTool(id)}><Icon size={22} strokeWidth={1.65} aria-hidden="true"/><span>{label}</span></button>)}{props.insertControl}</div>
   <div className="writing-rail-actions" role="group" aria-label="Notebook actions">
    <Action label="Show pages" icon={PanelLeft} pressed={props.sidebar} onClick={props.onPages}/>
    {props.onZoomOut&&<Action label="Zoom out" icon={Minus} disabled={(props.zoom??1)<=.3501} onClick={props.onZoomOut}/>}
    {props.onZoomIn&&<Action label="Zoom in" icon={Plus} disabled={(props.zoom??1)>=2.4999} onClick={props.onZoomIn}/>}
    <Action label="Export notebook" icon={Download} onClick={props.onExport}/><Action label="Writing settings" icon={Settings2} onClick={props.onSettings}/>
   </div>
  </div>
  {optionsOpen&&<div id={optionsId} className="writing-options" role="region" aria-label="Tool options">{writing?<WritingOptions settings={settings} onChange={props.onChange} onColor={props.onColor}/>:<EditingOptions settings={settings} onChange={props.onChange}/>}</div>}
 </div>;
}
