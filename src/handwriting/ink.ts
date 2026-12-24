import type {Point,Stroke} from './types';
import {effectiveInkRadius} from './ink-width';
import {flattenInkPoints,interpolateInkPoint} from './ink-path';
import {isScribble,isCircularScribble} from './scribble-recognition';
export {isScribble} from './scribble-recognition';
const EPS=1e-8;
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const mix=interpolateInkPoint;
type Box={x:number;y:number;width:number;height:number};
const strokeBounds=new WeakMap<Stroke,Box>();
function cachedStrokeBounds(stroke:Stroke){let box=strokeBounds.get(stroke);if(!box){box=bounds(stroke.points);strokeBounds.set(stroke,box);}return box;}
function boxesOverlap(a:Box,b:Box,padding=0){return a.x<=b.x+b.width+padding&&a.x+a.width+padding>=b.x&&a.y<=b.y+b.height+padding&&a.y+a.height+padding>=b.y;}
export function bounds(points:Point[]){
 if(!points.length)return {x:0,y:0,width:0,height:0};
 let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
 for(const p of points){x=Math.min(x,p.x);y=Math.min(y,p.y);right=Math.max(right,p.x);bottom=Math.max(bottom,p.y);}
 return {x,y,width:right-x,height:bottom-y};
}
function pointSegmentDistance(p:Point,a:Point,b:Point){
 const length=(b.x-a.x)**2+(b.y-a.y)**2;
 const t=length?Math.max(0,Math.min(1,((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/length)):0;
 return distance(p,mix(a,b,t));
}
export function hitStroke(stroke:Stroke,point:Point,radius:number){
 const points=flattenInkPoints(stroke);
 return points.some((p,i)=>{
 const previous=points[Math.max(0,i-1)];
 return pointSegmentDistance(point,p,previous)<=Math.max(0,radius)+segmentRadius(stroke,p,previous);
 });
}
function segmentRadius(stroke:Stroke,a:Point,b:Point){return Math.max(effectiveInkRadius(stroke,a),effectiveInkRadius(stroke,b));}
type Interval=[number,number];
function circleInterval(a:Point,b:Point,c:Point,r:number):Interval[]{
 const dx=b.x-a.x,dy=b.y-a.y,px=a.x-c.x,py=a.y-c.y;
 const aa=dx*dx+dy*dy,bb=2*(px*dx+py*dy),cc=px*px+py*py-r*r;
 if(aa<EPS)return cc<=0?[[0,1]]:[];
 const disc=bb*bb-4*aa*cc;
 if(disc<0)return [];
 const lo=Math.max(0,(-bb-Math.sqrt(disc))/(2*aa)),hi=Math.min(1,(-bb+Math.sqrt(disc))/(2*aa));
 return lo<=hi?[[lo,hi]]:[];
}
function bandInterval(start:number,delta:number,min:number,max:number):Interval|null{
 if(Math.abs(delta)<EPS)return start>=min&&start<=max?[0,1]:null;
 const a=(min-start)/delta,b=(max-start)/delta;
 const lo=Math.max(0,Math.min(a,b)),hi=Math.min(1,Math.max(a,b));
 return lo<=hi?[lo,hi]:null;
}
function capsuleIntervals(a:Point,b:Point,c:Point,d:Point,r:number):Interval[]{
 if(Math.min(a.x,b.x)>Math.max(c.x,d.x)+r+EPS||Math.max(a.x,b.x)+r+EPS<Math.min(c.x,d.x)||Math.min(a.y,b.y)>Math.max(c.y,d.y)+r+EPS||Math.max(a.y,b.y)+r+EPS<Math.min(c.y,d.y))return [];
 const circles=[...circleInterval(a,b,c,r),...circleInterval(a,b,d,r)];
 const vx=d.x-c.x,vy=d.y-c.y,length=Math.hypot(vx,vy);
 if(length<EPS)return circles;
 const ux=vx/length,uy=vy/length,px=a.x-c.x,py=a.y-c.y,dx=b.x-a.x,dy=b.y-a.y;
 const along=bandInterval(px*ux+py*uy,dx*ux+dy*uy,0,length);
 const across=bandInterval(-px*uy+py*ux,-dx*uy+dy*ux,-r,r);
 if(along&&across){const lo=Math.max(along[0],across[0]),hi=Math.min(along[1],across[1]);if(lo<=hi)circles.push([lo,hi]);}
 return circles;
}
function mergedIntervals(intervals:Interval[]):Interval[]{
 const sorted=[...intervals].sort((a,b)=>a[0]-b[0]);
 return sorted.reduce<Interval[]>((acc,range)=>{
 const last=acc.at(-1);
 return last&&range[0]<=last[1]+EPS?[...acc.slice(0,-1),[last[0],Math.max(last[1],range[1])]]:[...acc,range];
 },[]);
}
function erasedIntervals(a:Point,b:Point,eraser:Point[],radius:number){
 return mergedIntervals(eraser.flatMap((p,i)=>capsuleIntervals(a,b,p,eraser[Math.max(0,i-1)],radius)));
}
function pointErased(p:Point,eraser:Point[],radius:number){
 return eraser.some((q,i)=>pointSegmentDistance(p,q,eraser[Math.max(0,i-1)])<=radius);
}
function splitStroke(stroke:Stroke,eraser:Point[],radius:number):Stroke[]{
 if(stroke.points.length<2)return stroke.points.some(p=>pointErased(p,eraser,radius+effectiveInkRadius(stroke,p)))?[]:[stroke];
 const points=flattenInkPoints(stroke),pieces:Point[][]=[];let current:Point[]=[];let changed=false;
 for(let i=1;i<points.length;i++){
 const a=points[i-1],b=points[i],ranges=erasedIntervals(a,b,eraser,radius+segmentRadius(stroke,a,b));
 if(!ranges.length){current=current.length?[...current,b]:[a,b];continue;}
 changed=true;let cursor=0;
 for(const [lo,hi] of ranges){
 if(lo-cursor>EPS){const from=mix(a,b,cursor),to=mix(a,b,lo);current=current.length?[...current,to]:[from,to];}
 if(current.length){pieces.push(current);current=[];}
 cursor=hi;
 }
 if(cursor<1-EPS)current=[mix(a,b,cursor),b];
 }
 if(current.length)pieces.push(current);
 if(!changed)return [stroke];
 return pieces.filter(p=>p.length>=2&&p.some(q=>distance(q,p[0])>EPS)).map((points,i)=>({...stroke,id:i===0?stroke.id:crypto.randomUUID(),points,originalPoints:undefined,shape:undefined}));
}
export function eraseStrokes(strokes:Stroke[],points:Point[],radius:number,mode:'stroke'|'segment',highlighterOnly=false):Stroke[]{
 if(!points.length)return strokes;
 return strokes.flatMap(stroke=>{
 if(highlighterOnly&&stroke.tool!=='highlighter')return [stroke];
 const reach=Math.max(0,radius);
 if(mode==='segment')return splitStroke(stroke,points,reach);
 const path=flattenInkPoints(stroke);
 const hit=path.some((p,i)=>{
 const previous=path[Math.max(0,i-1)];
 return erasedIntervals(p,previous,points,reach+segmentRadius(stroke,p,previous)).length>0;
 });
 return hit?[]:[stroke];
 });
}
function pathLength(points:Point[]){return points.reduce((sum,p,i)=>sum+(i?distance(p,points[i-1]):0),0);}
function contactSegments(points:Point[]){return points.map((point,index)=>{const previous=points[Math.max(0,index-1)],x=Math.min(point.x,previous.x),y=Math.min(point.y,previous.y);return {point,previous,x,y,width:Math.abs(point.x-previous.x),height:Math.abs(point.y-previous.y)};});}
function touchesContact(a:Point,b:Point,segments:ReturnType<typeof contactSegments>,radius:number){
 const segment={x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)};
 return segments.some(contact=>boxesOverlap(segment,contact,radius+EPS)&&capsuleIntervals(a,b,contact.point,contact.previous,radius).length>0);
}
export function scribbleErase(strokes:Stroke[],points:Point[],scribbleRadius=1.2,sweptPath:Point[]=points):Stroke[]{
 // Either repeated retracing or a chain of broad overlapping circles can erase.
 // Recognition alone is never destructive: only actual old-ink contact is removed.
 if(!isScribble(points)&&!isCircularScribble(points))return strokes;
 // Stabilization can pull the rendered line away from the Pencil's contact path.
 // Include both separate paths: joining their endpoints would erase untouched space.
 const contactPaths=sweptPath===points?[points]:[points,sweptPath];
 const contactAreas=contactPaths.map(bounds),segments=contactPaths.flatMap(contactSegments),scratchRadius=Math.max(0,scribbleRadius);
 const touched=strokes.filter(stroke=>{
 if(stroke.tool==='tape')return false;
 // Midpoint quadratics remain inside the raw controls' bounding box. Four
 // widths conservatively cover every supported nib, including tilted graphite;
 // the one-unit floor also covers its minimum grain radius for very thin ink.
 const nibEnvelope=Math.max(1,stroke.width*4);
 if(!contactAreas.some(area=>boxesOverlap(cachedStrokeBounds(stroke),area,nibEnvelope+scratchRadius+EPS)))return false;
 const path=flattenInkPoints(stroke);
 return path.some((p,i)=>{
 const previous=path[Math.max(0,i-1)];
 const reach=scratchRadius+segmentRadius(stroke,p,previous);
 return touchesContact(p,previous,segments,reach);
 });});
 if(!touched.length)return strokes;
 const removed=new Set(touched),bodies=touched.filter(stroke=>['pen','pencil'].includes(stroke.tool)).map(cachedStrokeBounds);
 // Dots and small separate letter parts often sit just above a scratched-out
 // body. Clean only short accessories near at least two genuinely hit letters.
 if(bodies.length>=2){
  const heights=bodies.map(box=>box.height).filter(height=>height>=12).sort((a,b)=>a-b);
  const typical=heights[Math.floor(heights.length/2)]??0,reach=Math.min(12,typical*.35);
  if(reach>=4)for(const stroke of strokes){
   if(removed.has(stroke)||!['pen','pencil'].includes(stroke.tool))continue;
   const box=cachedStrokeBounds(stroke);
   if(Math.max(box.width,box.height)>typical*.65)continue;
   if(bodies.some(body=>{const dx=Math.max(body.x-box.x-box.width,box.x-body.x-body.width,0),dy=Math.max(body.y-box.y-box.height,box.y-body.y-body.height,0);return Math.hypot(dx,dy)<=reach;}))removed.add(stroke);
  }
 }
 return strokes.filter(stroke=>!removed.has(stroke));
}
export function isClosedLoop(points:Point[]):boolean{
 if(points.length<4)return false;
 const box=bounds(points),diagonal=Math.hypot(box.width,box.height);
 return diagonal>20&&distance(points[0],points.at(-1)!)<Math.max(12,diagonal*.17)&&pathLength(points)>diagonal*1.8;
}
function inPolygon(point:Point,polygon:Point[]){
 let inside=false;
 for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
 const a=polygon[i],b=polygon[j];
 if(pointSegmentDistance(point,a,b)<EPS)return true;
 if((a.y>point.y)!==(b.y>point.y)&&point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
 }
 return inside;
}
export function selectInPolygon(strokes:Stroke[],polygon:Point[]):string[]{
 if(polygon.length<3)return [];
 const outline=[...polygon,polygon[0]];
 return strokes.filter(s=>{
 const path=flattenInkPoints(s);
 return path.some(p=>inPolygon(p,polygon))||path.some((p,i)=>{
 const previous=path[Math.max(0,i-1)];
 return erasedIntervals(p,previous,outline,segmentRadius(s,p,previous)).length>0;
 });}).map(s=>s.id);
}
export function transformStrokes(strokes:Stroke[],ids:string[],transform:{dx:number;dy:number;scale?:number;rotation?:number}):Stroke[]{
 const selected=new Set(ids),box=bounds(strokes.filter(s=>selected.has(s.id)).flatMap(s=>s.points));
 const cx=box.x+box.width/2,cy=box.y+box.height/2,scale=transform.scale??1,rotation=transform.rotation??0;
 const map=(p:Point)=>{const x=(p.x-cx)*scale,y=(p.y-cy)*scale;return {...p,x:cx+x*Math.cos(rotation)-y*Math.sin(rotation)+transform.dx,y:cy+x*Math.sin(rotation)+y*Math.cos(rotation)+transform.dy};};
 return strokes.map(s=>!selected.has(s.id)?s:{...s,width:s.width*scale,points:s.points.map(map),...(s.originalPoints?{originalPoints:s.originalPoints.map(map)}:{})});
}
export {recognizeShape,resizeRecognizedShape} from './shape-recognition';
