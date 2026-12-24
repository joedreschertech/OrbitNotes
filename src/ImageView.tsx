import {useEffect,useRef,useState,type CSSProperties,type PointerEvent} from 'react';
import {NodeViewWrapper,type NodeViewProps} from '@tiptap/react';
import {AlignCenter,AlignLeft,AlignRight,GripVertical,Trash2} from 'lucide-react';
import './image-view.css';
import {ImageContextMenu} from './ImageContextMenu';
import {imageOffset,normalizeImageLayout,floatingImage} from './image-layout';

const widthValue=(value:number)=>Math.max(100,Math.min(1200,Math.round(value)));
const validWidth=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)&&value>=100&&value<=1200?value:null;

export function ImageView({node,selected,editor,getPos,updateAttributes,deleteNode}:NodeViewProps){
  const image=useRef<HTMLImageElement>(null);
  const widthInput=useRef<HTMLInputElement>(null);
  const cleanup=useRef<(()=>void)|null>(null);
  const [preview,setPreview]=useState<number|null>(null);
  const [position,setPosition]=useState<{x:number;y:number}|null>(null);
  const width=validWidth(node.attrs.width);
  const [draft,setDraft]=useState(String(width??''));
  const align=['left','center','right'].includes(node.attrs.align)?node.attrs.align:'left';
  const layout=normalizeImageLayout(node.attrs.layout);
  const x=position?.x??imageOffset(node.attrs.offsetX),y=position?.y??imageOffset(node.attrs.offsetY);
  const floating=floatingImage(layout);
  useEffect(()=>setDraft(String(width??'')),[width]);
  useEffect(()=>()=>cleanup.current?.(),[]);
  const select=()=>{const pos=getPos();if(typeof pos==='number')editor.commands.setNodeSelection(pos);};
  const saveWidth=()=>{
    const value=Number(draft);
    if(draft.trim()&&Number.isFinite(value)){const next=widthValue(value);setDraft(String(next));updateAttributes({width:next});}
    else setDraft(String(width??''));
  };
  const resize=(event:PointerEvent<HTMLButtonElement>)=>{
    if(event.button!==0||!image.current)return;
    event.preventDefault();event.stopPropagation();select();cleanup.current?.();
    const startX=event.clientX,startWidth=image.current.getBoundingClientRect().width;
    let next=widthValue(startWidth);
    const move=(e:globalThis.PointerEvent)=>{
      if(e.pointerId!==event.pointerId)return;
      next=widthValue(startWidth+e.clientX-startX);setPreview(next);
    };
    const stop=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',cancel);window.removeEventListener('blur',cancel);cleanup.current=null;};
    const finish=(e:globalThis.PointerEvent)=>{if(e.pointerId!==event.pointerId)return;stop();setPreview(null);updateAttributes({width:next});};
    const cancel=()=>{stop();setPreview(null);};
    cleanup.current=cancel;
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',cancel);window.addEventListener('blur',cancel);
  };
  const moveImage=(event:PointerEvent<HTMLButtonElement>)=>{
    if(!floating||event.button!==0)return;
    event.preventDefault();event.stopPropagation();select();cleanup.current?.();
    const startX=event.clientX,startY=event.clientY,startOffsetX=x,startOffsetY=y;
    let next={x,y};
    const move=(e:globalThis.PointerEvent)=>{if(e.pointerId!==event.pointerId)return;next={x:imageOffset(startOffsetX+e.clientX-startX),y:imageOffset(startOffsetY+e.clientY-startY)};setPosition(next);};
    const stop=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',cancel);window.removeEventListener('blur',cancel);cleanup.current=null;};
    const finish=(e:globalThis.PointerEvent)=>{if(e.pointerId!==event.pointerId)return;stop();setPosition(null);updateAttributes({offsetX:next.x,offsetY:next.y});};
    const cancel=()=>{stop();setPosition(null);};cleanup.current=cancel;
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',cancel);window.addEventListener('blur',cancel);
  };
  return <ImageContextMenu layout={layout} align={align} select={select} update={updateAttributes} resize={()=>{select();requestAnimationFrame(()=>widthInput.current?.focus());}} remove={()=>{deleteNode();editor.commands.focus();}}><NodeViewWrapper className={`image-node${selected?' is-selected':''}`} data-type="image" data-align={align} data-layout={layout} data-offset-x={x} data-offset-y={y} style={{'--image-offset-x':`${x}px`,'--image-offset-y':`${y}px`} as CSSProperties} contentEditable={false}>
    <div className="image-frame" {...(!floating?{'data-drag-handle':''}:{})} onClick={event=>{event.stopPropagation();select();}}>
      <img ref={image} className="note-image" src={node.attrs.src} alt={node.attrs.alt||''} title={node.attrs.title||undefined} width={preview??width??undefined} draggable={false}/>
      {selected&&<button type="button" className="image-resize-handle" aria-label="Resize image" title="Drag to resize; use arrow keys for precise sizing" onPointerDown={resize} onKeyDown={event=>{
        if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
        event.preventDefault();const direction=['ArrowLeft','ArrowDown'].includes(event.key)?-1:1;
        updateAttributes({width:widthValue((width??image.current?.getBoundingClientRect().width??300)+direction*(event.shiftKey?50:10))});
      }}/>}
    </div>
    {(selected||floating)&&<div className="image-tools" role="toolbar" aria-label="Image tools" onMouseDown={event=>event.stopPropagation()}>
      <button type="button" className="image-move-handle" {...(!floating?{'data-drag-handle':''}:{})} draggable={!floating} onPointerDown={moveImage} onClick={select} onKeyDown={event=>{
        if(!floating||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
        event.preventDefault();event.stopPropagation();const step=event.shiftKey?50:10;
        updateAttributes({offsetX:imageOffset(x+(event.key==='ArrowRight'?step:event.key==='ArrowLeft'?-step:0)),offsetY:imageOffset(y+(event.key==='ArrowDown'?step:event.key==='ArrowUp'?-step:0))});
      }} title="Drag to move image; arrow keys move floating images" aria-label="Drag to move image"><GripVertical size={15}/></button>
      {selected&&<><label>Width <input ref={widthInput} aria-label="Image width" type="number" min={100} max={1200} step={10} placeholder="Auto" value={draft} onChange={event=>setDraft(event.target.value)} onBlur={saveWidth} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();saveWidth();event.currentTarget.blur();}}}/><span>px</span></label>
      {([{value:'left',Icon:AlignLeft},{value:'center',Icon:AlignCenter},{value:'right',Icon:AlignRight}] as const).map(({value,Icon})=><button key={value} type="button" aria-label={`Align image ${value}`} aria-pressed={align===value} title={`Align ${value}`} onClick={()=>updateAttributes({align:value})}><Icon size={15}/></button>)}
      <button type="button" aria-label="Remove image" title="Remove image" onClick={()=>{deleteNode();editor.commands.focus();}}><Trash2 size={15}/></button></>}
    </div>}
  </NodeViewWrapper></ImageContextMenu>;
}
