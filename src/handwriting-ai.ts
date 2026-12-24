import type {Page,Notebook} from './handwriting/types';
import {PAGE_WIDTH,PAGE_HEIGHT} from './handwriting/types';
import {bounds} from './handwriting/ink';
import {drawPage,prepareBackground} from './handwriting/render';
import type {AIHandwriting} from './ai-types';
export type HandwritingScope='selection'|'current'|'pages';
export const MAX_HANDWRITING_PAGES=8;
export function requestedHandwritingPages(prompt:string,count:number,current:number,scope:HandwritingScope,chosen:string):number[]{
 const all=/\b(?:all|every)\s+(?:the\s+)?pages?\b/i.test(prompt);
 const requested=prompt.match(/\bpages?\s+(\d+(?:\s*[-–]\s*\d+)?(?:\s*(?:,|and)\s*\d+(?:\s*[-–]\s*\d+)?)*)/i)?.[1];
 const expression=all?'all':requested||(scope==='pages'?chosen:'');
 let pages:number[]=[];
 if(expression==='all')pages=Array.from({length:count},(_,i)=>i);
 else if(expression){
  for(const part of expression.replace(/\band\b/gi,',').split(',')){
   const range=part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);if(!range)throw new Error('Choose page numbers such as 1, 3-5.');
   const first=Number(range[1]),last=Number(range[2]||first);
   if(first<1||last<first||last>count)throw new Error(`Choose pages between 1 and ${count}.`);
   if(last-first>=MAX_HANDWRITING_PAGES)throw new Error(`Attach up to ${MAX_HANDWRITING_PAGES} pages at a time.`);
   pages.push(...Array.from({length:last-first+1},(_,i)=>first+i-1));
  }
 }else{if(scope==='pages')throw new Error('Choose page numbers such as 1, 3-5.');pages=[Math.max(0,Math.min(count-1,current))];}
 const result=[...new Set(pages)].sort((a,b)=>a-b);
 if(result.length>MAX_HANDWRITING_PAGES)throw new Error(`Attach up to ${MAX_HANDWRITING_PAGES} pages at a time.`);
 return result;
}
export function selectionPage(page:Page,ids:string[]){
 const strokes=page.strokes.filter(stroke=>ids.includes(stroke.id));if(!strokes.length)throw new Error('Select handwriting with the lasso first.');
 const extent=bounds(strokes.flatMap(stroke=>stroke.points)),padding=Math.max(16,...strokes.map(stroke=>stroke.width*2));
 const x=Math.max(0,extent.x-padding),y=Math.max(0,extent.y-padding);
 return {page:{...page,paper:'blank' as const,background:undefined,images:[],texts:[],strokes:strokes.map(stroke=>/^#fff(?:fff)?$/i.test(stroke.color)?{...stroke,color:'#17202b'}:stroke)},box:{x,y,width:Math.max(32,Math.min(PAGE_WIDTH-x,extent.width+padding*2)),height:Math.max(32,Math.min(PAGE_HEIGHT-y,extent.height+padding*2))}};
}
async function image(page:Page,crop?:{x:number;y:number;width:number;height:number}){
 const box=crop||{x:0,y:0,width:PAGE_WIDTH,height:PAGE_HEIGHT};
 const scale=Math.min(crop?3:1.5,1800/box.width,2400/box.height),canvas=document.createElement('canvas');
 canvas.width=Math.ceil(box.width*scale);canvas.height=Math.ceil(box.height*scale);
 const ctx=canvas.getContext('2d');if(!ctx)throw new Error('The handwritten page could not be attached.');
 await prepareBackground(page);ctx.scale(scale,scale);ctx.translate(-box.x,-box.y);drawPage(ctx,page);
 let encoded=canvas.toDataURL('image/jpeg',.86);
 if(encoded.length>450000)encoded=canvas.toDataURL('image/jpeg',.64);
 if(encoded.length>450000)throw new Error('This page image is too large. Select a smaller area with the lasso.');
 return encoded;
}
export async function attachHandwriting(book:Notebook,pageId:string,ids:string[],scope:HandwritingScope,chosen:string,prompt:string):Promise<AIHandwriting>{
 const current=Math.max(0,book.pages.findIndex(page=>page.id===pageId));
 // An explicit page request overrides the lasso, so "read page 4" never sends page 1.
 const asksPages=/\bpages?\s+\d|\b(?:all|every)\s+(?:the\s+)?pages?\b/i.test(prompt);
 if(scope==='selection'&&ids.length&&!asksPages){
  const selected=selectionPage(book.pages[current],ids);
  return {scope:'selection',strokeCount:selected.page.strokes.length,pages:[{pageNumber:current+1,label:`Selected handwriting · page ${current+1}`,image:await image(selected.page,selected.box)}]};
 }
 const indices=requestedHandwritingPages(prompt,book.pages.length,current,scope,chosen);
 const pages=[];
 for(const index of indices)pages.push({pageNumber:index+1,label:`Page ${index+1}`,image:await image(book.pages[index])});
 return {scope:'pages',pages};
}
