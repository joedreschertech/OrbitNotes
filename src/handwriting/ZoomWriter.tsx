import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,CornerDownLeft,RotateCcw,X} from 'lucide-react';
import {InkCanvas} from './InkCanvas';
import {drawPage} from './render';
import {PAGE_HEIGHT,PAGE_WIDTH,type Page,type Settings} from './types';
import './zoom-writer.css';

export type ZoomWriterProps={page:Page;historyRevision?:number;readPage?:()=>{page?:Page;historyRevision:number};settings:Settings;onChange:(page:Page)=>void;onClose:()=>void;onActivity?:(message:string)=>void};
const MAGNIFICATION=2.5,LEFT_MARGIN=112,TOP_MARGIN=80;
const limit=(value:number,max:number)=>Math.max(0,Math.min(max,value));

export function ZoomWriter({page,historyRevision,readPage,settings,onChange,onClose,onActivity}:ZoomWriterProps){
  const viewport=useRef<HTMLDivElement>(null),preview=useRef<HTMLCanvasElement>(null);
  const [size,setSize]=useState({width:800,height:150});
  const [origin,setOrigin]=useState({x:LEFT_MARGIN,y:TOP_MARGIN});
  const [lineHeight,setLineHeight]=useState(32),[autoAdvance,setAutoAdvance]=useState(true);
  const [selected,setSelected]=useState<string[]>([]);
  const visibleWidth=size.width/MAGNIFICATION,visibleHeight=size.height/MAGNIFICATION;
  const maxX=Math.max(0,PAGE_WIDTH-visibleWidth),maxY=Math.max(0,PAGE_HEIGHT-visibleHeight);
  const clamp=(point:{x:number;y:number})=>({x:limit(point.x,maxX),y:limit(point.y,maxY)});

  useEffect(()=>{
    const element=viewport.current;if(!element)return;
    const observer=new ResizeObserver(entries=>{const rect=entries[0]?.contentRect;if(rect)setSize({width:rect.width,height:rect.height});});
    observer.observe(element);return()=>observer.disconnect();
  },[]);
  useEffect(()=>{setOrigin(point=>({x:limit(point.x,maxX),y:limit(point.y,maxY)}));},[maxX,maxY]);
  useEffect(()=>{setOrigin({x:Math.min(LEFT_MARGIN,maxX),y:TOP_MARGIN});setSelected([]);},[page.id]);
  useEffect(()=>{
    const canvas=preview.current,ctx=canvas?.getContext('2d');if(!canvas||!ctx)return;
    ctx.setTransform(canvas.width/PAGE_WIDTH,0,0,canvas.width/PAGE_WIDTH,0,0);drawPage(ctx,page,{paper:true});
  },[page]);

  function nextLine(){setOrigin(point=>clamp({x:LEFT_MARGIN,y:point.y+lineHeight}));onActivity?.('Zoom writing: next line');}
  function advance(){
    setOrigin(point=>point.x>=maxX-1?clamp({x:LEFT_MARGIN,y:point.y+lineHeight}):clamp({...point,x:point.x+visibleWidth*.7}));
  }
  function change(next:Page){
    onChange(next);
    // Erasing can split a stroke into new IDs. Only a genuine appended stroke advances.
    if(!autoAdvance||!['pen','pencil','highlighter','shape'].includes(settings.tool)||next.strokes.length!==page.strokes.length+1||!page.strokes.every((stroke,index)=>next.strokes[index]===stroke))return;
    const previousIds=new Set(page.strokes.map(stroke=>stroke.id));
    const added=next.strokes.find(stroke=>!previousIds.has(stroke.id));
    const endpoint=added?.points[added.points.length-1];
    if(endpoint&&endpoint.x-origin.x>=visibleWidth*.82)advance();
  }

  return <section className="zoom-writer" aria-label="Magnified handwriting window">
    <div className="zoom-writer-header">
      <div className="zoom-writer-heading"><strong>Zoom writing</strong><span>2.5× · write at your natural size</span></div>
      <div className="zoom-writer-controls">
        <button type="button" aria-label="Move zoom window left" title="Move left" onClick={()=>setOrigin(point=>clamp({...point,x:point.x-visibleWidth*.7}))}><ArrowLeft size={16}/></button>
        <button type="button" aria-label="Move zoom window right" title="Move right or continue on next line" onClick={advance}><ArrowRight size={16}/></button>
        <button type="button" aria-label="Next writing line" title="Return to left margin on next line" onClick={nextLine}><CornerDownLeft size={16}/></button>
        <button type="button" aria-label="Reset writing window to top margin" title="Return to first writing line" onClick={()=>setOrigin(clamp({x:LEFT_MARGIN,y:TOP_MARGIN}))}><RotateCcw size={15}/></button>
        <label className="zoom-line-height">Line height <select aria-label="Zoom writing line height" value={lineHeight} onChange={event=>setLineHeight(Number(event.target.value))}><option value={24}>24 pt</option><option value={32}>32 pt · ruled</option><option value={40}>40 pt</option></select></label>
        <label className="zoom-auto"><input type="checkbox" checked={autoAdvance} onChange={event=>setAutoAdvance(event.target.checked)}/>Auto-advance</label>
        <button type="button" aria-label="Close zoom writing window" onClick={onClose}><X size={17}/></button>
      </div>
    </div>
    <div className="zoom-writer-body">
      <button className="zoom-map" type="button" aria-label="Position writing window on page" title="Click the page preview to position your writing window" onClick={event=>{const rect=event.currentTarget.getBoundingClientRect();setOrigin(clamp({x:(event.clientX-rect.left)/rect.width*PAGE_WIDTH-visibleWidth/2,y:(event.clientY-rect.top)/rect.height*PAGE_HEIGHT-visibleHeight/2}));}}>
        <canvas ref={preview} width={102} height={168} aria-hidden="true"/>
        <span className="zoom-map-window" style={{left:`${origin.x/PAGE_WIDTH*100}%`,top:`${origin.y/PAGE_HEIGHT*100}%`,width:`${Math.min(100,visibleWidth/PAGE_WIDTH*100)}%`,height:`${Math.min(100,visibleHeight/PAGE_HEIGHT*100)}%`}}/>
      </button>
      <div className="zoom-writing-viewport" ref={viewport} data-testid="zoom-writing-viewport">
        <div className="zoom-full-page" style={{width:PAGE_WIDTH*MAGNIFICATION,height:PAGE_HEIGHT*MAGNIFICATION,left:-origin.x*MAGNIFICATION,top:-origin.y*MAGNIFICATION}}>
          <InkCanvas page={page} historyRevision={historyRevision} readPage={readPage} settings={settings} onChange={change} selectedIds={selected} onSelect={setSelected} onActivity={onActivity}/>
        </div>
      </div>
    </div>
    <div className="zoom-writer-hint"><span>Ink is saved directly on your page.</span><span>{autoAdvance?'Finish a stroke near the right edge to move forward.':'Use the arrows to move along the line.'}</span></div>
  </section>;
}
