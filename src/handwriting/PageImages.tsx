import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
import {Trash2,X} from 'lucide-react';
import {PAGE_HEIGHT,PAGE_WIDTH,type Page,type PageImage} from './types';
import {resizeMedia,type MediaCorner} from './media-import';
import {imageCache} from './image-cache';
import './page-images.css';
type Props={page:Page;enabled:boolean;onChange:(page:Page)=>void};
type Drag={pointer:number;image:PageImage;startX:number;startY:number;corner?:MediaCorner;scaleX:number;scaleY:number};
const previewImages=(page:Page,image:PageImage|null)=>document.dispatchEvent(new CustomEvent('joenotes-image-preview',{detail:{pageId:page.id,images:image?page.images?.map(item=>item.id===image.id?image:item):null}}));
export function PageImages({page,enabled,onChange}:Props){
 const [selected,setSelected]=useState<string|null>(null),[preview,setPreview]=useState<PageImage|null>(null),container=useRef<HTMLDivElement>(null),drag=useRef<Drag|null>(null),previewRef=useRef<PageImage|null>(null),latest=useRef({page,onChange}),known=useRef(new Set(page.images?.map(image=>image.id)));
 latest.current={page,onChange};
 useEffect(()=>{const added=page.images?.filter(image=>!known.current.has(image.id));known.current=new Set(page.images?.map(image=>image.id));if(added?.length)setSelected(added.at(-1)!.id);},[page.images]);
 useEffect(()=>{if(!enabled){setSelected(null);setPreview(null);drag.current=null;previewImages(latest.current.page,null);}},[enabled]);
 const start=(event:ReactPointerEvent,image:PageImage,corner?:MediaCorner)=>{
  if(!enabled||event.pointerType==='touch')return;
  event.preventDefault();event.stopPropagation();setSelected(image.id);
  const original=imageCache.readyImage(image.src);
  const source=!image.originalWidth&&original?.naturalWidth&&original.naturalHeight?{...image,originalWidth:original.naturalWidth,originalHeight:original.naturalHeight}:image;
  const box=container.current!.getBoundingClientRect();drag.current={pointer:event.pointerId,image:source,startX:event.clientX,startY:event.clientY,corner,scaleX:PAGE_WIDTH/box.width,scaleY:PAGE_HEIGHT/box.height};
  try{event.currentTarget.setPointerCapture(event.pointerId);}catch{/* Window listeners below retain uncaptured Pencil movements. */}
 };
 useEffect(()=>{
  const moving=(event:PointerEvent)=>{const active=drag.current;if(!active||active.pointer!==event.pointerId)return;event.preventDefault();const dx=(event.clientX-active.startX)*active.scaleX,dy=(event.clientY-active.startY)*active.scaleY;const image=active.corner?resizeMedia(active.image,active.corner,dx,dy,event.shiftKey):{...active.image,x:active.image.x+dx,y:active.image.y+dy};previewRef.current=image;setPreview(image);previewImages(latest.current.page,image);};
  const ending=(event:PointerEvent)=>{const active=drag.current;if(!active||active.pointer!==event.pointerId)return;const dx=(event.clientX-active.startX)*active.scaleX,dy=(event.clientY-active.startY)*active.scaleY;const image=event.type==='pointercancel'?(previewRef.current??active.image):active.corner?resizeMedia(active.image,active.corner,dx,dy,event.shiftKey):{...active.image,x:active.image.x+dx,y:active.image.y+dy};drag.current=null;previewRef.current=null;setPreview(null);const current=latest.current;current.onChange({...current.page,images:current.page.images?.map(item=>item.id===image.id?image:item)});previewImages(current.page,null);};
  const interrupted=()=>{drag.current=null;previewRef.current=null;setPreview(null);previewImages(latest.current.page,null);};window.addEventListener('pointermove',moving,{passive:false});window.addEventListener('pointerup',ending);window.addEventListener('pointercancel',ending);window.addEventListener('blur',interrupted);
  return()=>{window.removeEventListener('pointermove',moving);window.removeEventListener('pointerup',ending);window.removeEventListener('pointercancel',ending);window.removeEventListener('blur',interrupted);previewImages(latest.current.page,null);};
 },[]);
 if(!enabled||!page.images?.length)return null;
 const remove=()=>{onChange({...page,images:page.images?.filter(image=>image.id!==selected)});setSelected(null);};
 return <div ref={container} className="page-images" aria-label="Page images">{page.images.map(original=>{const image=preview?.id===original.id?preview:original,active=selected===image.id;return <div key={image.id} className={`page-image-hit ${active?'selected':''}`} style={{left:`${image.x/PAGE_WIDTH*100}%`,top:`${image.y/PAGE_HEIGHT*100}%`,width:`${image.width/PAGE_WIDTH*100}%`,height:`${image.height/PAGE_HEIGHT*100}%`}} onPointerDown={event=>start(event,original)} role="button" tabIndex={0} aria-label={`Select image ${image.sourceName}`} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setSelected(image.id);}if(active&&(event.key==='Delete'||event.key==='Backspace')){event.preventDefault();remove();}}}>
   {active&&<>{(['nw','ne','sw','se'] as const).map(corner=><button key={corner} type="button" className={`page-image-corner ${corner}`} aria-label={`Resize image ${corner}`} onPointerDown={event=>start(event,original,corner)}/>)}<div className="page-image-actions" onPointerDown={event=>event.stopPropagation()}><button type="button" aria-label="Delete selected image" onClick={remove}><Trash2 size={16}/></button><button type="button" aria-label="Finish editing image" onClick={()=>setSelected(null)}><X size={16}/></button></div></>}
  </div>;})}</div>;
}
