import type {Point,Stroke} from './types';
import {cornerResizeScale} from './resize-geometry';

export type SelectionBox={x:number;y:number;width:number;height:number};
export type SelectionCorner='nw'|'ne'|'se'|'sw';
export const SELECTION_PADDING=9;
export function selectionHandles(box:SelectionBox){
 return ([['nw',box.x-9,box.y-9],['ne',box.x+box.width+9,box.y-9],['se',box.x+box.width+9,box.y+box.height+9],['sw',box.x-9,box.y+box.height+9]] as const).map(([corner,x,y])=>({corner,x,y}));
}
/** Hit targets stay comfortable for the Pencil regardless of page zoom. */
export function hitSelection(point:Pick<Point,'x'|'y'>,box:SelectionBox,zoom:number):{kind:'resize';corner:SelectionCorner}|{kind:'move'}|null{
 const radius=22/Math.max(.01,zoom);
 const closest=selectionHandles(box).map(handle=>({...handle,distance:Math.hypot(point.x-handle.x,point.y-handle.y)})).sort((a,b)=>a.distance-b.distance)[0];
 if(closest.distance<=radius)return {kind:'resize',corner:closest.corner};
 const margin=SELECTION_PADDING+12/Math.max(.01,zoom);
 return point.x>=box.x-margin&&point.x<=box.x+box.width+margin&&point.y>=box.y-margin&&point.y<=box.y+box.height+margin?{kind:'move'}:null;
}
/** Anchor the opposite ink corner, optionally retaining the original proportions. */
export function resizeSelection(strokes:Stroke[],ids:string[],box:SelectionBox,corner:SelectionCorner,start:Pick<Point,'x'|'y'>,point:Pick<Point,'x'|'y'>,preserveAspect=false,minimum=2):Stroke[]{
 const right=corner.includes('e'),bottom=corner.includes('s'),width=Math.max(1,box.width),height=Math.max(1,box.height),selected=new Set(ids);
 const original=geometryBounds(strokes.filter(stroke=>selected.has(stroke.id)).flatMap(stroke=>stroke.originalPoints??stroke.points));
 const scale=cornerResizeScale(width,height,(point.x-start.x)*(right?1:-1),(point.y-start.y)*(bottom?1:-1),minimum,preserveAspect,original.width/Math.max(1,original.height));
 const source=preserveAspect?original:box,sourceX=source.x+(right?0:source.width),sourceY=source.y+(bottom?0:source.height);
 const anchorX=box.x+(right?0:box.width),anchorY=box.y+(bottom?0:box.height);
 const scaleX=width*scale.x/Math.max(1,source.width),scaleY=height*scale.y/Math.max(1,source.height);
 return strokes.map(stroke=>{
  if(!selected.has(stroke.id))return stroke;
  const originalPoints=stroke.originalPoints??stroke.points;
  const points=(preserveAspect?originalPoints:stroke.points).map(sample=>({...sample,x:anchorX+(sample.x-sourceX)*scaleX,y:anchorY+(sample.y-sourceY)*scaleY}));
  return{...stroke,points,originalPoints:preserveAspect?points:originalPoints};
 });
}
/** Iteration avoids argument-count limits on large handwriting selections. */
export function geometryBounds(points:Pick<Point,'x'|'y'>[]):SelectionBox{
 if(!points.length)return{x:0,y:0,width:0,height:0};
 const extent=points.reduce((b,p)=>({left:Math.min(b.left,p.x),top:Math.min(b.top,p.y),right:Math.max(b.right,p.x),bottom:Math.max(b.bottom,p.y)}),{left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity});
 return{x:extent.left,y:extent.top,width:extent.right-extent.left,height:extent.bottom-extent.top};
}
