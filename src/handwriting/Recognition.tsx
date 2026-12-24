import {useState} from 'react';
import type {Page,TextItem} from './types';
import {PAGE_WIDTH,PAGE_HEIGHT} from './types';
import {drawPage} from './render';
type Result={text:string;lines:{text:string;x:number;y:number;width:number;height:number}[]};
export function inkImage(page:Page,ids?:string[]){
 const canvas=document.createElement('canvas');canvas.width=PAGE_WIDTH*2;canvas.height=PAGE_HEIGHT*2;
 const ctx=canvas.getContext('2d')!;ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
 drawPage(ctx,{...page,texts:[],strokes:page.strokes.filter(s=>(!ids?.length||ids.includes(s.id))&&s.tool!=='highlighter').map(s=>({...s,color:'#111111',opacity:1}))},{paper:false,scale:2});
 return canvas.toDataURL('image/png');
}
export function Recognition({page,selected,onConvert}:{page:Page;selected:string[];onConvert:(items:TextItem[],removeInk:boolean)=>void}){
 const [busy,setBusy]=useState(false),[result,setResult]=useState<Result|null>(null),[error,setError]=useState(''),[text,setText]=useState('');
 const run=async()=>{if(!window.joeWrites?.recognize){setError('Handwriting recognition is available in the JoeWrites Mac app.');return;}setBusy(true);setError('');try{const r=await window.joeWrites.recognize(inkImage(page,selected));setResult(r);setText(r.text);if(!r.text)setError('No readable handwriting found. Try a larger selection with darker ink.');}catch(e){setError(e instanceof Error?e.message:'Recognition could not finish.');}finally{setBusy(false);}};
 const convert=(removeInk:boolean)=>{if(!text.trim())return;const first=result?.lines[0];onConvert([{id:crypto.randomUUID(),x:first?first.x*PAGE_WIDTH:130,y:first?first.y*PAGE_HEIGHT:130,text,color:'#243249',size:22}],removeInk);};
 return <div className="recognition"><p className="dialog-intro">Recognize {selected.length?'selected ink':'this page’s ink'} on this Mac with Apple Vision. Your handwriting stays on your computer. Results vary with handwriting and language.</p><button className="primary" disabled={busy} onClick={()=>void run()}>{busy?'Reading handwriting…':'Recognize handwriting'}</button><p role="status" className="fine-print">{error}</p>{result?.text&&<><label>Review the recognized text<textarea aria-label="Recognized handwriting" value={text} onChange={e=>setText(e.target.value)}/></label><div className="recognition-actions"><button className="primary" onClick={()=>convert(false)}>Insert as text</button><button onClick={()=>convert(true)}>Replace ink with text</button></div><p className="fine-print">Replacement is undoable. Review recognition before inserting.</p></>}</div>;
}
