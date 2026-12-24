import type {Notebook,Page,PageImage,Paper,Point,Stroke,TextItem} from './types';
const papers:Paper[]=['legal','white','grid','dots','blank','dark'];
export const NOTEBOOK_LIMITS={bytes:64*1024*1024,pages:3000,strokes:100000,points:2000000,texts:50000,pointsPerStroke:100000,textsPerPage:10000} as const;
export function createPage(paper:Paper='legal'):Page{return {id:crypto.randomUUID(),paper,strokes:[],texts:[],bookmarked:false};}
export function createNotebook():Notebook{return {version:1,id:crypto.randomUUID(),title:'Untitled notebook',pages:[createPage()],updatedAt:new Date().toISOString()};}
const changed=(book:Notebook,pages:Page[]):Notebook=>({...book,pages,updatedAt:new Date().toISOString()});
export function addPage(book:Notebook,afterId?:string,paper?:Paper):Notebook{
 const index=afterId?book.pages.findIndex(p=>p.id===afterId):book.pages.length-1;
 const position=index<0?book.pages.length:index+1;
 return changed(book,[...book.pages.slice(0,position),createPage(paper??book.pages[Math.max(0,index)].paper),...book.pages.slice(position)]);
}
export function updatePage(book:Notebook,page:Page):Notebook{return book.pages.some(p=>p.id===page.id)?changed(book,book.pages.map(p=>p.id===page.id?page:p)):book;}
export function duplicatePage(book:Notebook,id:string):Notebook{
 const index=book.pages.findIndex(p=>p.id===id);if(index<0)return book;
 const page=book.pages[index];
 const copy:Page={...page,id:crypto.randomUUID(),strokes:page.strokes.map(s=>({...s,id:crypto.randomUUID(),points:s.points.map(p=>({...p})),...(s.originalPoints?{originalPoints:s.originalPoints.map(p=>({...p}))}:{})})),texts:page.texts.map(t=>({...t,id:crypto.randomUUID()})),...(page.images?{images:page.images.map(image=>({...image,id:crypto.randomUUID()}))}:{})};
 return changed(book,[...book.pages.slice(0,index+1),copy,...book.pages.slice(index+1)]);
}
export function deletePage(book:Notebook,id:string):Notebook{return book.pages.length===1||!book.pages.some(p=>p.id===id)?book:changed(book,book.pages.filter(p=>p.id!==id));}
export function movePage(book:Notebook,id:string,offset:number):Notebook{
 const index=book.pages.findIndex(p=>p.id===id);if(index<0)return book;
 const to=Math.max(0,Math.min(book.pages.length-1,index+Math.trunc(offset)));if(to===index)return book;
 const rest=book.pages.filter(p=>p.id!==id);return changed(book,[...rest.slice(0,to),book.pages[index],...rest.slice(to)]);
}
function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid notebook object.');return value as Record<string,unknown>;}
function text(value:unknown,max:number,empty=false):string{if(typeof value!=='string'||value.length>max||(!empty&&!value.length))throw new Error('Invalid notebook text.');return value;}
function number(value:unknown,min:number,max:number):number{if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw new Error('Invalid notebook number.');return value;}
function oneOf<const T extends string>(value:unknown,choices:readonly T[]):T{if(!choices.includes(value as T))throw new Error('Unsupported notebook option.');return value as T;}
function list(value:unknown,max:number):unknown[]{if(!Array.isArray(value)||value.length>max)throw new Error('Invalid notebook collection.');return value;}
function bool(value:unknown):boolean{if(typeof value!=='boolean')throw new Error('Invalid notebook flag.');return value;}
function color(value:unknown):string{if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))throw new Error('Invalid ink color.');return value;}
function unique<T extends {id:string}>(items:T[]):T[]{if(new Set(items.map(i=>i.id)).size!==items.length)throw new Error('Duplicate notebook identifiers.');return items;}
function parsePoint(input:unknown):Point{
 const p=object(input);return {x:number(p.x,-100000,100000),y:number(p.y,-100000,100000),pressure:number(p.pressure,0,1),time:number(p.time,0,1e16),...(p.tiltX===undefined?{}:{tiltX:number(p.tiltX,-90,90)}),...(p.tiltY===undefined?{}:{tiltY:number(p.tiltY,-90,90)})};
}
function parseOriginalPoints(value:unknown):Point[]{const points=list(value,NOTEBOOK_LIMITS.pointsPerStroke);if(!points.length)throw new Error('Original ink must contain a point.');return points.map(parsePoint);}
function parseStroke(input:unknown):Stroke{
 const s=object(input),points=list(s.points,NOTEBOOK_LIMITS.pointsPerStroke);if(!points.length)throw new Error('Ink must contain a point.');
 return {id:text(s.id,200),tool:oneOf(s.tool,['pen','pencil','highlighter','shape','tape']),color:color(s.color),width:number(s.width,.01,300),opacity:number(s.opacity,0,1),penStyle:oneOf(s.penStyle,['fountain','ballpoint','brush']),points:points.map(parsePoint),...(s.originalPoints===undefined?{}:{originalPoints:parseOriginalPoints(s.originalPoints)}),...(s.shape===undefined?{}:{shape:oneOf(s.shape,['line','rectangle','ellipse','triangle','arrow','angle','polyline','diamond','pentagon','hexagon'])}),...(s.lineStyle===undefined?{}:{lineStyle:oneOf(s.lineStyle,['solid','dashed','dotted'])}),...(s.pressureSensitivity===undefined?{}:{pressureSensitivity:number(s.pressureSensitivity,0,2)}),...(s.tipSharpness===undefined?{}:{tipSharpness:number(s.tipSharpness,0,1)}),...(s.tipFlatness===undefined?{}:{tipFlatness:number(s.tipFlatness,0,1)}),...(s.revealed===undefined?{}:{revealed:bool(s.revealed)})};
}
function parseText(input:unknown):TextItem{
 const t=object(input);return {id:text(t.id,200),x:number(t.x,-100000,100000),y:number(t.y,-100000,100000),text:text(t.text,100000,true),color:color(t.color),size:number(t.size,1,500)};
}
function parseBackground(value:unknown):string{
 if(typeof value!=='string')throw new Error('Invalid paper background.');
 const comma=value.indexOf(','),kind=value.slice(0,comma),encoded=value.slice(comma+1);
 if(!['data:image/png;base64','data:image/jpeg;base64'].includes(kind)||encoded.length>Math.ceil(4*1024*1024/3)*4||encoded.length%4!==0||!(/^[A-Za-z0-9+/]+={0,2}$/).test(encoded))throw new Error('Invalid paper background.');
 const decodedSize=encoded.length/4*3-(encoded.endsWith('==')?2:encoded.endsWith('=')?1:0);
 if(decodedSize>4*1024*1024)throw new Error('Paper background exceeds 4 MB.');
 const decoded=atob(encoded),signature=Array.from(decoded.slice(0,8),ch=>ch.charCodeAt(0));
 const expected=kind==='data:image/png;base64'?[137,80,78,71,13,10,26,10]:[255,216,255];
 if(!expected.every((byte,i)=>signature[i]===byte))throw new Error('Invalid paper image signature.');
 return value;
}
function parseSourceName(value:unknown):string{
 const name=text(value,200,true);if(/[\u0000-\u001f\u007f]/.test(name))throw new Error('Invalid paper source name.');return name;
}
function parseImage(input:unknown):PageImage{
 const image=object(input);return {id:text(image.id,200),src:parseBackground(image.src),x:number(image.x,-100000,100000),y:number(image.y,-100000,100000),width:number(image.width,1,100000),height:number(image.height,1,100000),sourceName:parseSourceName(image.sourceName),...((image.originalWidth===undefined&&image.originalHeight===undefined)?{}:{originalWidth:number(image.originalWidth,1,100000),originalHeight:number(image.originalHeight,1,100000)})};
}
function parsePage(input:unknown):Page{
 const p=object(input),strokes=unique(list(p.strokes,100000).map(parseStroke)),texts=unique(list(p.texts,10000).map(parseText));
 const images=p.images===undefined?undefined:unique(list(p.images,200).map(parseImage));unique([...strokes,...texts,...(images??[])]);
 return {id:text(p.id,200),paper:oneOf(p.paper,papers),strokes,texts,bookmarked:bool(p.bookmarked),...(p.background===undefined?{}:{background:parseBackground(p.background)}),...(p.sourceName===undefined?{}:{sourceName:parseSourceName(p.sourceName)}),...(images?{images}:{})};
}
function checkImportBudget(pages:unknown[]):void{
 pages.reduce<{strokes:number;points:number;texts:number}>((used,input)=>{
 const page=object(input),strokes=list(page.strokes,NOTEBOOK_LIMITS.strokes),texts=list(page.texts,NOTEBOOK_LIMITS.textsPerPage);
 const pointCount=strokes.reduce<number>((sum,input)=>sum+list(object(input).points,NOTEBOOK_LIMITS.pointsPerStroke).length+(object(input).originalPoints===undefined?0:list(object(input).originalPoints,NOTEBOOK_LIMITS.pointsPerStroke).length),0);
 const next={strokes:used.strokes+strokes.length,points:used.points+pointCount,texts:used.texts+texts.length};
 if(next.strokes>NOTEBOOK_LIMITS.strokes)throw new Error('Notebook exceeds the stroke budget.');
 if(next.points>NOTEBOOK_LIMITS.points)throw new Error('Notebook exceeds the point budget.');
 if(next.texts>NOTEBOOK_LIMITS.texts)throw new Error('Notebook exceeds the text budget.');
 return next;
 },{strokes:0,points:0,texts:0});
}
/** Import constructs a fresh, bounded object; arbitrary imported properties never enter state. */
export function validateNotebook(input:unknown):Notebook{
 if(typeof input==='string'&&new TextEncoder().encode(input).length>NOTEBOOK_LIMITS.bytes)throw new Error('Notebook exceeds the 64 MB limit.');
 const b=object(typeof input==='string'?JSON.parse(input):input);if(b.version!==1)throw new Error('Unsupported notebook version.');
 const rawPages=list(b.pages,NOTEBOOK_LIMITS.pages);checkImportBudget(rawPages);
 if(typeof input!=='string'&&new TextEncoder().encode(JSON.stringify(input)).length>NOTEBOOK_LIMITS.bytes)throw new Error('Notebook exceeds the 64 MB limit.');
 const pages=unique(rawPages.map(parsePage));if(!pages.length)throw new Error('A notebook must contain a page.');
 const updatedAt=text(b.updatedAt,100);if(!Number.isFinite(Date.parse(updatedAt)))throw new Error('Invalid notebook date.');
 return {version:1,id:text(b.id,200),title:text(b.title,500,true),pages,updatedAt};
}
