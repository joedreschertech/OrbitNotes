import type {Point,Stroke} from './types';

export type InkPathCommand={kind:'move'|'line';point:Point}|{kind:'quadratic';control:Point;point:Point};
export const INK_CURVE_TOLERANCE=.025;

export function interpolateInkPoint(a:Point,b:Point,t:number):Point {
 const tiltX=a.tiltX===undefined&&b.tiltX===undefined?{}:{tiltX:(a.tiltX??0)+((b.tiltX??0)-(a.tiltX??0))*t};
 const tiltY=a.tiltY===undefined&&b.tiltY===undefined?{}:{tiltY:(a.tiltY??0)+((b.tiltY??0)-(a.tiltY??0))*t};
 return {...a,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,pressure:a.pressure+(b.pressure-a.pressure)*t,time:a.time+(b.time-a.time)*t,...tiltX,...tiltY};
}

/** Midpoint quadratics used by both the canvas renderer and interaction geometry. */
export function smoothInkCommands(points:Point[]):InkPathCommand[] {
 if(!points.length)return [];
 const commands:InkPathCommand[]=[{kind:'move',point:points[0]}];
 for(let i=1;i<points.length-1;i++)commands.push({kind:'quadratic',control:points[i],point:interpolateInkPoint(points[i],points[i+1],.5)});
 return [...commands,{kind:'line',point:points[points.length-1]}];
}

function controlDistance(a:Point,b:Point,c:Point):number {
 const dx=c.x-a.x,dy=c.y-a.y,length=dx*dx+dy*dy;
 const t=length?Math.max(0,Math.min(1,((b.x-a.x)*dx+(b.y-a.y)*dy)/length)):0;
 return Math.hypot(b.x-a.x-dx*t,b.y-a.y-dy*t);
}

function flattenQuadratic(a:Point,b:Point,c:Point,depth=0):Point[] {
 if(controlDistance(a,b,c)<=INK_CURVE_TOLERANCE)return [b,c];
 const left=interpolateInkPoint(a,b,.5),right=interpolateInkPoint(b,c,.5),middle=interpolateInkPoint(left,right,.5);
 if(depth>=12)return [middle,c];
 return [...flattenQuadratic(a,left,middle,depth+1),...flattenQuadratic(middle,right,c,depth+1)];
}

const flattened=new WeakMap<Stroke,Point[]>();
export function flattenInkPoints(stroke:Stroke):Point[] {
 const straight=(stroke.shape||stroke.tool==='shape')&&stroke.tool!=='highlighter'&&stroke.tool!=='tape';
 if(stroke.points.length<3||straight||stroke.lineStyle==='dotted')return stroke.points;
 const cached=flattened.get(stroke);if(cached)return cached;
 let previous=stroke.points[0];
 const points=smoothInkCommands(stroke.points).flatMap(command=>{
  const section=command.kind==='quadratic'?flattenQuadratic(previous,command.control,command.point):[command.point];
  previous=command.point;return section;
 });
 flattened.set(stroke,points);return points;
}
