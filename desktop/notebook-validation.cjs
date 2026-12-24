'use strict';
const MAX_NOTEBOOK_BYTES=64*1024*1024;
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const id=v=>typeof v==='string'&&v.length>0&&v.length<=200;
const number=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
const papers=['legal','white','grid','dots','blank','dark'];
const shapes=['line','rectangle','ellipse','triangle','arrow','angle','polyline','diamond','pentagon','hexagon'];
function assert(valid){if(!valid)throw new Error('Invalid notebook data.');}
function background(value){
 assert(typeof value==='string'&&value.length<=5600000&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value));
 const encoded=value.slice(value.indexOf(',')+1);assert(encoded.length%4===0);
 const bytes=Buffer.from(encoded,'base64');assert(bytes.length<=4*1024*1024);
 const signature=value.startsWith('data:image/png;')?[137,80,78,71,13,10,26,10]:[255,216,255];
 assert(signature.every((byte,index)=>bytes[index]===byte));
}
function point(p){
 assert(record(p)&&number(p.x,-100000,100000)&&number(p.y,-100000,100000)&&number(p.pressure,0,1)&&number(p.time,0,1e16));
 for(const key of ['tiltX','tiltY'])assert(p[key]===undefined||number(p[key],-90,90));
}
function stroke(s,ids){
 assert(record(s)&&id(s.id)&&!ids.has(s.id)&&['pen','pencil','highlighter','shape','tape'].includes(s.tool));ids.add(s.id);
 assert(s.revealed===undefined||typeof s.revealed==='boolean');
 assert(color(s.color)&&number(s.width,.01,300)&&number(s.opacity,0,1)&&['fountain','ballpoint','brush'].includes(s.penStyle));
 assert(s.shape===undefined||shapes.includes(s.shape));assert(s.lineStyle===undefined||['solid','dashed','dotted'].includes(s.lineStyle));
 assert(s.pressureSensitivity===undefined||number(s.pressureSensitivity,0,2));
 for(const key of ['tipSharpness','tipFlatness'])assert(s[key]===undefined||number(s[key],0,1));
 assert(Array.isArray(s.points)&&s.points.length>0&&s.points.length<=100000);s.points.forEach(point);
 if(s.originalPoints!==undefined){assert(Array.isArray(s.originalPoints)&&s.originalPoints.length>0&&s.originalPoints.length<=100000);s.originalPoints.forEach(point);}
}
function page(p,ids){
 assert(record(p)&&id(p.id)&&!ids.has(p.id)&&papers.includes(p.paper)&&typeof p.bookmarked==='boolean');ids.add(p.id);
 assert(Array.isArray(p.strokes)&&p.strokes.length<=100000&&Array.isArray(p.texts)&&p.texts.length<=10000);
 if(p.background!==undefined)background(p.background);
 assert(p.sourceName===undefined||(typeof p.sourceName==='string'&&p.sourceName.length<=200&&!/[\u0000-\u001f\u007f]/.test(p.sourceName)));
 const items=new Set();p.strokes.forEach(s=>stroke(s,items));
 for(const t of p.texts){assert(record(t)&&id(t.id)&&!items.has(t.id)&&number(t.x,-100000,100000)&&number(t.y,-100000,100000));items.add(t.id);assert(typeof t.text==='string'&&t.text.length<=100000&&color(t.color)&&number(t.size,1,500));}
 assert(p.images===undefined||(Array.isArray(p.images)&&p.images.length<=200));
 for(const image of p.images??[]){assert(record(image)&&id(image.id)&&!items.has(image.id));items.add(image.id);background(image.src);assert(number(image.x,-100000,100000)&&number(image.y,-100000,100000)&&number(image.width,1,100000)&&number(image.height,1,100000));if(image.originalWidth!==undefined||image.originalHeight!==undefined)assert(number(image.originalWidth,1,100000)&&number(image.originalHeight,1,100000));assert(typeof image.sourceName==='string'&&image.sourceName.length<=200&&!/[\u0000-\u001f\u007f]/.test(image.sourceName));}
}
function validateNotebook(input){
 const raw=typeof input==='string'?input:JSON.stringify(input);
 if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>MAX_NOTEBOOK_BYTES)throw new Error('Notebook exceeds the 64 MB limit.');
 let book;try{book=JSON.parse(raw);}catch{throw new Error('Notebook is not valid JSON.');}
 assert(record(book)&&book.version===1&&id(book.id)&&typeof book.title==='string'&&book.title.length<=500);
 assert(typeof book.updatedAt==='string'&&Number.isFinite(Date.parse(book.updatedAt)));
 assert(Array.isArray(book.pages)&&book.pages.length>0&&book.pages.length<=3000);
 const ids=new Set();let strokes=0,points=0,texts=0;
 for(const p of book.pages){page(p,ids);strokes+=p.strokes.length;texts+=p.texts.length;for(const s of p.strokes)points+=s.points.length+(s.originalPoints?.length??0);assert(strokes<=100000&&points<=2000000&&texts<=50000);}
 return book;
}
module.exports={validateNotebook,MAX_NOTEBOOK_BYTES};
