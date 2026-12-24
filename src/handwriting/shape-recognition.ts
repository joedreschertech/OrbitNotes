import type {Point,Stroke} from './types';
import {resizeSelection,geometryBounds} from './selection-geometry';
const EPS=1e-8;
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const length=(points:Point[])=>points.reduce((sum,p,i)=>sum+(i?distance(p,points[i-1]):0),0);
function box(points:Point[]){const xs=points.map(p=>p.x),ys=points.map(p=>p.y);const x=Math.min(...xs),y=Math.min(...ys);return{x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y};}
function segmentDistance(p:Point,a:Point,b:Point){const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-a.x-dx*t,p.y-a.y-dy*t);}
function simplify(points:Point[],tolerance:number):Point[]{
 if(points.length<3)return points;
 let max=0,index=0;
 for(let i=1;i<points.length-1;i++){const d=segmentDistance(points[i],points[0],points.at(-1)!);if(d>max){max=d;index=i;}}
 return max>tolerance?[...simplify(points.slice(0,index+1),tolerance).slice(0,-1),...simplify(points.slice(index),tolerance)]:[points[0],points.at(-1)!];
}
function isClosed(points:Point[],span:number){return points.length>=4&&span>20&&distance(points[0],points.at(-1)!)<Math.max(12,span*.17)&&length(points)>span*1.8;}
/** Keep the drawn first leg and every leg's length; snap each near-right turn relative to it. */
function orthogonal(points:Point[]):Point[]|null{
 if(points.length<3||points.length>6)return null;
 let output=[points[0],points[1]];
 for(let i=2;i<points.length;i++){
  const before=points[i-2],corner=points[i-1],end=points[i],ux=corner.x-before.x,uy=corner.y-before.y,vx=end.x-corner.x,vy=end.y-corner.y;
  const a=Math.hypot(ux,uy),b=Math.hypot(vx,vy);if(a<10||b<10||Math.abs((ux*vx+uy*vy)/(a*b))>.45)return null;
  const turn=Math.sign(ux*vy-uy*vx)||1,prev=output.at(-2)!,last=output.at(-1)!,dx=last.x-prev.x,dy=last.y-prev.y,n=Math.hypot(dx,dy);
  output=[...output,{...end,x:last.x-dy/n*b*turn,y:last.y+dx/n*b*turn}];
 }
 return output;
}
type Arrow={shaft:Point[];head:number};
function arrowCandidate(points:Point[],span:number):Arrow|null{
 if(points.length<4)return null;
 const tolerance=Math.max(5,span*.07);
 const test=(shaft:Point[],wing1:Point,tip:Point,wing2:Point):Arrow|null=>{
  if(shaft.length<2)return null;
  const before=shaft.at(-2)!,dx=tip.x-before.x,dy=tip.y-before.y,shaftLength=Math.hypot(dx,dy),a=distance(tip,wing1),b=distance(tip,wing2);
  if(shaftLength<18||a<6||b<6||a>shaftLength*.7||b>shaftLength*.7)return null;
  const ax=wing1.x-tip.x,ay=wing1.y-tip.y,bx=wing2.x-tip.x,by=wing2.y-tip.y;
  if((ax*dx+ay*dy)/shaftLength>-.35*a||(bx*dx+by*dy)/shaftLength>-.35*b||(dx*ay-dy*ax)*(dx*by-dy*bx)>=0)return null;
  return{shaft,head:(a+b)/2};
 };
 const n=points.length;
 // Common one-stroke arrow: shaft → tip → wing → tip → opposite wing.
 if(n>=5&&distance(points[n-4],points[n-2])<=tolerance){const found=test(points.slice(0,n-3),points[n-3],points[n-4],points[n-1]);if(found)return found;}
 // A single V swept across the end is also a natural arrowhead.
 const found=test([...points.slice(0,n-3),points[n-2]],points[n-3],points[n-2],points[n-1]);
 return found;
}
function arrowPoints(shaft:Point[],head:number):Point[]{
 const cleaned=orthogonal(shaft)||shaft,tip=cleaned.at(-1)!,before=cleaned.at(-2)!,angle=Math.atan2(tip.y-before.y,tip.x-before.x);
 const wing=(offset:number):Point=>({...tip,x:tip.x-head*Math.cos(angle+offset),y:tip.y-head*Math.sin(angle+offset)});
 return [...cleaned,wing(-.55),tip,wing(.55)];
}
function polygon(points:Point[],sides:number):Point[]{
 const b=box(points),cx=b.x+b.width/2,cy=b.y+b.height/2,first=points[0],angle=Math.atan2((first.y-cy)/(b.height||1),(first.x-cx)/(b.width||1));
 return Array.from({length:sides+1},(_,i)=>({...first,x:cx+Math.cos(angle+i*Math.PI*2/sides)*b.width/2,y:cy+Math.sin(angle+i*Math.PI*2/sides)*b.height/2}));
}
export function recognizeShape(stroke:Stroke):Stroke{
 const original=stroke.points;if(!original.length)return stroke;
 const b=box(original),first=original[0],last=original.at(-1)!,span=Math.hypot(b.width,b.height),simple=simplify(original,Math.max(2,Math.max(b.width,b.height)*.055));
 const arrow=arrowCandidate(simple,span);let shape=stroke.shape,points:Point[]|undefined;
 if(arrow&&(!shape||shape==='arrow'))return{...stroke,shape:'arrow',points:arrowPoints(arrow.shaft,arrow.head)};
 if(!shape){
  if(distance(first,last)>10&&length(original)/distance(first,last)<1.18)shape='line';
  else if(isClosed(original,span)){
   const vertices=simplify(original,Math.max(b.width,b.height)*.08).length-1;
   if(vertices===3)shape='triangle';else if(vertices===4){const startAtMidEdge=Math.abs(first.x-(b.x+b.width/2))<b.width*.25||Math.abs(first.y-(b.y+b.height/2))<b.height*.25;shape=startAtMidEdge?'diamond':'rectangle';}else if(vertices===5)shape='pentagon';else if(vertices===6)shape='hexagon';else shape='ellipse';
  }else{const snapped=orthogonal(simple);if(!snapped)return stroke;shape=snapped.length===3?'angle':'polyline';points=snapped;}
 }
 const point=(x:number,y:number):Point=>({...first,x,y}),{x,y,width:w,height:h}=b;
 if(!points){
  if(shape==='line')points=[first,last];
  else if(shape==='angle'||shape==='polyline')points=orthogonal(simple)||simple;
  else if(shape==='rectangle')points=[point(x,y),point(x+w,y),point(x+w,y+h),point(x,y+h),point(x,y)];
  else if(shape==='triangle')points=[point(x+w/2,y),point(x+w,y+h),point(x,y+h),point(x+w/2,y)];
  else if(shape==='ellipse')points=Array.from({length:65},(_,i)=>point(x+w/2+Math.cos(i*Math.PI/32)*w/2,y+h/2+Math.sin(i*Math.PI/32)*h/2));
  else if(shape==='diamond')points=[point(x+w/2,y),point(x+w,y+h/2),point(x+w/2,y+h),point(x,y+h/2),point(x+w/2,y)];
  else if(shape==='pentagon'||shape==='hexagon')points=polygon(original,shape==='pentagon'?5:6);
  else points=arrowPoints([first,last],Math.min(24,distance(first,last)*.24));
 }
 return {...stroke,shape,points};
}
/** Resize a fixed recognition snapshot; never reinterpret the drag as another shape. */
export function resizeRecognizedShape(stroke:Stroke,end:Point,referenceEnd?:Point,preserveAspect=false):Stroke{
 if(!stroke.shape||stroke.points.length<2)return stroke;
 const points=stroke.points,b=box(points),closed=['rectangle','ellipse','triangle','diamond','pentagon','hexagon'].includes(stroke.shape);
 if(closed){
  const held=referenceEnd||{...end,x:b.x+b.width,y:b.y+b.height},dx=end.x-held.x,dy=end.y-held.y;
  return resizeSelection([stroke],[stroke.id],geometryBounds(points),'se',held,{...end,x:held.x+dx,y:held.y+dy},preserveAspect,4)[0];
 }
 const anchor=points[0],tip=stroke.shape==='arrow'?points.at(-2)!:points.at(-1)!,held=referenceEnd||tip;
 const target={x:tip.x+end.x-held.x,y:tip.y+end.y-held.y},before=Math.hypot(tip.x-anchor.x,tip.y-anchor.y),after=Math.hypot(target.x-anchor.x,target.y-anchor.y);
 if(before<EPS)return stroke;
 const scale=Math.max(.03,after/before),rotation=Math.atan2(target.y-anchor.y,target.x-anchor.x)-Math.atan2(tip.y-anchor.y,tip.x-anchor.x),cos=Math.cos(rotation),sin=Math.sin(rotation);
 const map=(p:Point)=>{const x=(p.x-anchor.x)*scale,y=(p.y-anchor.y)*scale;return{...p,x:anchor.x+x*cos-y*sin,y:anchor.y+x*sin+y*cos};};
 return{...stroke,points:points.map(map),...(stroke.originalPoints?{originalPoints:stroke.originalPoints.map(map)}:{})};
}
