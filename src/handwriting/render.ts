import {PAGE_HEIGHT, PAGE_WIDTH, type Page, type Paper, type Point, type Stroke} from './types';
import {pressureWidth} from './ink-width';
import {interpolateInkPoint,smoothInkCommands} from './ink-path';
import {imageCache} from './image-cache';

type ViewBox={x:number;y:number;width:number;height:number};
const strokeBoxes=new WeakMap<Stroke,ViewBox>();
export function strokeInView(stroke:Stroke,view:ViewBox){
 let box=strokeBoxes.get(stroke);
 if(!box){
  if(!stroke.points.length)return false;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const point of stroke.points){minX=Math.min(minX,point.x);minY=Math.min(minY,point.y);maxX=Math.max(maxX,point.x);maxY=Math.max(maxY,point.y);}
  const margin=Math.max(2,stroke.width*4);box={x:minX-margin,y:minY-margin,width:maxX-minX+margin*2,height:maxY-minY+margin*2};strokeBoxes.set(stroke,box);
 }
 return box.x+box.width>=view.x&&box.y+box.height>=view.y&&box.x<=view.x+view.width&&box.y<=view.y+view.height;
}
export function prepareBackground(page:Page):Promise<void>{
  return imageCache.prepareImages(pageImageSources(page));
}
export function pageImageSources(page:Page):string[]{
  return [...(page.background?[page.background]:[]),...(page.images??[]).map(image=>image.src)];
}
export const retainPageImages=(page:Page)=>imageCache.retainImages(pageImageSources(page));

export function drawPaper(ctx:CanvasRenderingContext2D,paper:Paper) {
  ctx.save();
  ctx.fillStyle=paper==='legal'?'#faf8e8':paper==='dark'?'#263141':'#fffefb';
  ctx.fillRect(0,0,PAGE_WIDTH,PAGE_HEIGHT);
  const dark=paper==='dark';
  ctx.lineWidth=.75;
  ctx.strokeStyle=dark?'#506078':'#b9cddc';
  if(paper==='grid') {
    ctx.beginPath();
    for(let x=24;x<PAGE_WIDTH;x+=24){ctx.moveTo(x,0);ctx.lineTo(x,PAGE_HEIGHT);}
    for(let y=24;y<PAGE_HEIGHT;y+=24){ctx.moveTo(0,y);ctx.lineTo(PAGE_WIDTH,y);}
    ctx.stroke();
  } else if(paper==='dots') {
    ctx.fillStyle='#b5bec8';
    for(let x=24;x<PAGE_WIDTH;x+=24)for(let y=24;y<PAGE_HEIGHT;y+=24){ctx.beginPath();ctx.arc(x,y,1,0,Math.PI*2);ctx.fill();}
  } else if(paper!=='blank') {
    ctx.beginPath();
    for(let y=112;y<PAGE_HEIGHT-24;y+=32){ctx.moveTo(0,y);ctx.lineTo(PAGE_WIDTH,y);}
    ctx.stroke();
    ctx.strokeStyle=dark?'#bd7d80':'#dfa5a0';
    ctx.beginPath();ctx.moveTo(112,0);ctx.lineTo(112,PAGE_HEIGHT);
    if(paper==='legal'){ctx.moveTo(116,0);ctx.lineTo(116,PAGE_HEIGHT);ctx.moveTo(0,104);ctx.lineTo(PAGE_WIDTH,104);ctx.moveTo(0,108);ctx.lineTo(PAGE_WIDTH,108);}
    ctx.stroke();
  }
  ctx.restore();
}

function smoothPath(ctx:CanvasRenderingContext2D,points:Point[],continuation=false) {
  for(const command of smoothInkCommands(points)){
    if(command.kind==='quadratic')ctx.quadraticCurveTo(command.control.x,command.control.y,command.point.x,command.point.y);
    else if(command.kind==='move'){if(!continuation)ctx.moveTo(command.point.x,command.point.y);}
    else ctx.lineTo(command.point.x,command.point.y);
  }
}

function ribbon(ctx:CanvasRenderingContext2D,stroke:Stroke) {
  const points=stroke.points;
  if(points.length===1){ctx.beginPath();ctx.arc(points[0].x,points[0].y,pressureWidth(stroke,points[0])/2,0,Math.PI*2);ctx.fill();return;}
  const sides=points.map((p,i)=>{
    const before=points[Math.max(0,i-1)],after=points[Math.min(points.length-1,i+1)];
    const length=Math.hypot(after.x-before.x,after.y-before.y)||1;
    const flatness=Math.max(0,Math.min(1,stroke.tipFlatness??0));
    const angle=Math.atan2(after.y-before.y,after.x-before.x)-Math.PI/4;
    const nib=Math.sqrt(Math.sin(angle)**2+(1-flatness*.85)**2*Math.cos(angle)**2);
    const r=pressureWidth(stroke,p)*nib/2;
    return {left:{...p,x:p.x-(after.y-before.y)/length*r,y:p.y+(after.x-before.x)/length*r},right:{...p,x:p.x+(after.y-before.y)/length*r,y:p.y-(after.x-before.x)/length*r}};
  });
  ctx.beginPath();smoothPath(ctx,sides.map(p=>p.left));
  const right=sides.map(p=>p.right).reverse();ctx.lineTo(right[0].x,right[0].y);smoothPathContinuation(ctx,right);ctx.closePath();ctx.fill();
  // Rounded caps keep short marks and joins natural without pressure seams.
  for(const p of [points[0],points[points.length-1]]){const r=pressureWidth(stroke,p)/2;ctx.beginPath();ctx.ellipse(p.x,p.y,r,r*(1-Math.max(0,Math.min(1,stroke.tipFlatness??0))*.85),Math.PI/4,0,Math.PI*2);ctx.fill();}
}

function smoothPathContinuation(ctx:CanvasRenderingContext2D,points:Point[]) {
  smoothPath(ctx,points,true);
}

export function drawStroke(ctx:CanvasRenderingContext2D,stroke:Stroke) {
  if(!stroke.points.length)return;
  if(stroke.tool==='tape'){ctx.save();ctx.strokeStyle=stroke.color;ctx.fillStyle=stroke.color;ctx.lineWidth=stroke.width;ctx.lineCap='butt';ctx.lineJoin='round';ctx.globalAlpha=stroke.revealed?.12:1;ctx.beginPath();smoothPath(ctx,stroke.points);ctx.stroke();if(stroke.points.length===1)ctx.fillRect(stroke.points[0].x-stroke.width/2,stroke.points[0].y-stroke.width/2,stroke.width,stroke.width);ctx.restore();return;}
  if(stroke.lineStyle==='dashed'||stroke.lineStyle==='dotted'){drawPattern(ctx,stroke);return;}
  ctx.save();ctx.fillStyle=stroke.color;ctx.strokeStyle=stroke.color;ctx.lineCap='round';ctx.lineJoin='round';ctx.globalAlpha=stroke.opacity;
  if(stroke.tool==='highlighter') {
    ctx.globalAlpha=stroke.opacity;ctx.lineWidth=stroke.width;ctx.lineCap='butt';
    ctx.beginPath();smoothPath(ctx,stroke.points);ctx.stroke();
    if(stroke.points.length===1)ctx.fillRect(stroke.points[0].x-stroke.width/2,stroke.points[0].y-stroke.width/2,stroke.width,stroke.width);
  } else if(stroke.tool==='pencil'&&!stroke.shape) {
    const tilt=stroke.points.reduce((sum,p)=>sum+Math.min(1,Math.hypot(p.tiltX??0,p.tiltY??0)/80),0)/stroke.points.length;
    ctx.globalAlpha=stroke.opacity*.65*(1-tilt*.4);
    ribbon(ctx,{...stroke,penStyle:'fountain'});
    // Fixed offsets produce stable graphite grain rather than flickering noise.
    ctx.globalAlpha=stroke.opacity*.19;ctx.lineWidth=Math.max(.35,stroke.width*.22);
    for(const offset of [-.37,.28]){ctx.beginPath();smoothPath(ctx,stroke.points.map((p,i)=>({...p,x:p.x+offset*stroke.width,y:p.y+Math.sin(i*2.37)*stroke.width*.3})));ctx.stroke();}
  } else if(stroke.tool==='shape'||stroke.shape||stroke.penStyle==='ballpoint') {
    ctx.lineWidth=stroke.width;ctx.beginPath();
    if(stroke.tool==='shape'||stroke.shape) {
      const first=stroke.points[0];ctx.moveTo(first.x,first.y);
      stroke.points.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));
    } else smoothPath(ctx,stroke.points);
    ctx.stroke();
    if(stroke.points.length===1){ctx.beginPath();ctx.arc(stroke.points[0].x,stroke.points[0].y,stroke.width/2,0,Math.PI*2);ctx.fill();}
  } else ribbon(ctx,stroke);
  ctx.restore();
}

const interpolate=interpolateInkPoint;
function drawPattern(ctx:CanvasRenderingContext2D,stroke:Stroke) {
  const solid={...stroke,lineStyle:'solid' as const},dotted=stroke.lineStyle==='dotted';
  const dash=Math.max(6,stroke.width*5),gap=Math.max(4,stroke.width*3),period=dotted?gap:dash+gap;
  let distance=0,nextDot=0,section:Point[]=[stroke.points[0]];
  const dot=(p:Point)=>{const r=pressureWidth(stroke,p)/2;ctx.save();ctx.globalAlpha=stroke.opacity*(stroke.tool==='pencil'?.65:1);ctx.fillStyle=stroke.color;ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();ctx.restore();};
  if(stroke.points.length===1){dotted?dot(stroke.points[0]):drawStroke(ctx,solid);return;}
  for(let i=1;i<stroke.points.length;i++){
    const a=stroke.points[i-1],b=stroke.points[i],length=Math.hypot(b.x-a.x,b.y-a.y);if(!length)continue;
    if(dotted){while(nextDot<=distance+length){dot(interpolate(a,b,(nextDot-distance)/length));nextDot+=period;}}
    else {
      let used=0;
      while(used<length-.0001){const phase=(distance+used)%period,drawing=phase<dash-.0001;const amount=Math.min(length-used,drawing?dash-phase:period-phase);if(amount<.0001){used+=.0001;continue;}const end=interpolate(a,b,(used+amount)/length);if(drawing){if(!section.length)section=[interpolate(a,b,used/length)];section.push(end);}used+=amount;if(drawing&&(distance+used)%period>=dash-.001){drawStroke(ctx,{...solid,points:section});section=[];}}
    }
    distance+=length;
  }
  if(!dotted&&section.length>1)drawStroke(ctx,{...solid,points:section});
}

export function drawPage(ctx:CanvasRenderingContext2D,page:Page,options:{paper?:boolean;scale?:number;viewport?:ViewBox}={}) {
  ctx.save();if(options.scale)ctx.scale(options.scale,options.scale);
  if(options.paper!==false)drawPaper(ctx,page.paper);
  if(options.paper!==false&&page.background){const image=imageCache.readyImage(page.background);if(image){const scale=Math.min(PAGE_WIDTH/image.naturalWidth,PAGE_HEIGHT/image.naturalHeight),width=image.naturalWidth*scale,height=image.naturalHeight*scale;ctx.fillStyle='#fff';ctx.fillRect(0,0,PAGE_WIDTH,PAGE_HEIGHT);ctx.drawImage(image,(PAGE_WIDTH-width)/2,(PAGE_HEIGHT-height)/2,width,height);}}
  for(const item of page.images??[]){const image=imageCache.readyImage(item.src);if(image)ctx.drawImage(image,item.x,item.y,item.width,item.height);}
  // Cache offscreen bounds once; zoomed views need not retrace the rest of a long page.
  const visible=options.viewport?page.strokes.filter(stroke=>strokeInView(stroke,options.viewport!)):page.strokes;
  // Highlighter is behind handwriting, including when drawn afterwards.
  visible.filter(s=>s.tool==='highlighter').forEach(s=>drawStroke(ctx,s));
  visible.filter(s=>s.tool!=='highlighter'&&s.tool!=='tape').forEach(s=>drawStroke(ctx,s));
  page.texts.forEach(t=>{ctx.fillStyle=t.color;ctx.font=`${t.size}px -apple-system, BlinkMacSystemFont, sans-serif`;ctx.textBaseline='top';t.text.split('\n').forEach((line,i)=>ctx.fillText(line,t.x,t.y+i*t.size*1.35));});
  visible.filter(s=>s.tool==='tape').forEach(s=>drawStroke(ctx,s));
  ctx.restore();
}
