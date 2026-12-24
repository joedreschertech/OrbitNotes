import type {Point} from './types';
export const CIRCLE_HOLD_MS=900;
export const CIRCLE_STILL_RADIUS=2;
const INDICATOR_DELAY=250;
/** A note-selection outline is larger and closes more accurately than handwritten Q/O. */
export function isCircleSelectionLoop(points:Point[]):boolean{
 if(points.length<12)return false;
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity,length=0;
 for(const [index,point]of points.entries()){left=Math.min(left,point.x);right=Math.max(right,point.x);top=Math.min(top,point.y);bottom=Math.max(bottom,point.y);if(index)length+=Math.hypot(point.x-points[index-1].x,point.y-points[index-1].y);}
 const width=right-left,height=bottom-top,diagonal=Math.hypot(width,height),end=points.at(-1)!;
 if(Math.max(width,height)<54||Math.min(width,height)<26)return false;
 if(Math.hypot(points[0].x-end.x,points[0].y-end.y)>Math.max(5,diagonal*.06))return false;
 return length>=diagonal*1.9&&length<2*(width+height)*1.3;
}
export function circleHoldProgress(started:number,now:number):number|null{
 if(now-started<INDICATOR_DELAY)return null;
 return Math.min(1,Math.max(0,(now-started-INDICATOR_DELAY)/(CIRCLE_HOLD_MS-INDICATOR_DELAY)));
}
