import type {Point} from './types';
export type StabilizationState={raw:Point;point:Point};
export function beginStabilization(point:Point):StabilizationState{return {raw:{...point},point:{...point}};}
/** Time-based filtering remains consistent when the Pencil sends coalesced samples. */
export function stabilizePoint(state:StabilizationState,raw:Point,strength:number):StabilizationState{
 const amount=Number.isFinite(strength)?Math.max(0,Math.min(.85,strength))/.85:0;
 if(!amount)return {raw:{...raw},point:{...raw}};
 const dt=Math.max(1,Math.min(40,raw.time-state.raw.time))/1000;
 const speed=Math.hypot(raw.x-state.raw.x,raw.y-state.raw.y)/dt;
 const cutoff=20-18*amount+speed*(.015+.025*amount);
 const alpha=1-Math.exp(-2*Math.PI*cutoff*dt);
 return {raw:{...raw},point:{...raw,x:state.point.x+(raw.x-state.point.x)*alpha,y:state.point.y+(raw.y-state.point.y)*alpha}};
}
/** Pointer-up reports zero pressure; finish at the actual position with the last ink pressure. */
export function finishStabilizedPoints(points:Point[],endpoint:Point):Point[]{
 const last=points.at(-1);if(!last)return [{...endpoint}];
 const end={...endpoint,pressure:endpoint.pressure>0?endpoint.pressure:last.pressure};
 if(Math.hypot(end.x-last.x,end.y-last.y)<.01)return points;
 return [...points,end];
}
