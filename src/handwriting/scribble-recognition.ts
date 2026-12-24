import type {Point} from './types';

type Segment={dx:number;dy:number;length:number;gap:number};
type TurnState={direction:number;start:number;extreme:number;runs:number[]};

function segments(points:Point[]):Segment[]{
 return points.slice(1).map((point,index)=>{
  const before=points[index],dx=point.x-before.x,dy=point.y-before.y;
  return {dx,dy,length:Math.hypot(dx,dy),gap:Math.max(0,point.time-before.time)};
 });
}

function fullRetraces(values:number[],span:number,minFraction=.6):number{
 const threshold=Math.max(4,span*.12);
 const state=values.slice(1).reduce<TurnState>((state,value)=>{
  if(!state.direction){
   return Math.abs(value-state.extreme)<threshold?state:{...state,direction:Math.sign(value-state.extreme),extreme:value};
  }
  if((value-state.extreme)*state.direction>0)return {...state,extreme:value};
  if((state.extreme-value)*state.direction<threshold)return state;
  return {direction:-state.direction,start:state.extreme,extreme:value,runs:[...state.runs,Math.abs(state.extreme-state.start)]};
 },{direction:0,start:values[0],extreme:values[0],runs:[]});
 return [...state.runs,Math.abs(state.extreme-state.start)].filter(length=>length>=span*minFraction).length;
}

function winding(path:Segment[]):number{
 const angles=path.filter(segment=>segment.length>0).map(segment=>Math.atan2(segment.dy,segment.dx));
 return angles.slice(1).reduce((turn,angle,index)=>{
  const change=angle-angles[index];
  return turn+Math.atan2(Math.sin(change),Math.cos(change));
 },0);
}

function withoutJitter(points:Point[]):Point[]{
 return points.slice(1).reduce((kept,point,index)=>{
  const previous=kept.at(-1)!;
  return index===points.length-2||Math.hypot(point.x-previous.x,point.y-previous.y)>=3?[...kept,point]:kept;
 },[points[0]]);
}

/** Repeated broad, connected loops are a scratch-out too. Keep this separate
 * from zigzag recognition: a single circle or narrow cursive loops are writing. */
export function isCircularScribble(points:Point[]):boolean{
 if(points.length<12)return false;
 const sampled=withoutJitter(points),path=segments(sampled).filter(segment=>segment.length>0);
 if(path.length<10)return false;
 const duration=points.at(-1)!.time-points[0].time,length=path.reduce((sum,segment)=>sum+segment.length,0);
 if(duration>6000||path.some(segment=>segment.gap>650)||duration>0&&length/duration*1000<60)return false;
 const angles=path.map(segment=>Math.atan2(segment.dy,segment.dx));
 const turns=angles.slice(1).map((angle,index)=>Math.atan2(Math.sin(angle-angles[index]),Math.cos(angle-angles[index])));
 const total=turns.reduce((sum,turn)=>sum+turn,0),absolute=turns.reduce((sum,turn)=>sum+Math.abs(turn),0);
 // Almost three full revolutions: ordinary O, double loops and partially looped
 // letters never qualify, even when their ink happens to cross earlier writing.
 if(Math.abs(total)<Math.PI*5.5||Math.abs(total)<absolute*.72)return false;
 const direction=Math.sign(total),cycles:{x:number;y:number;width:number;height:number}[]=[];
 let start=0,turn=0;
 for(let i=0;i<turns.length;i++){
  turn+=turns[i]*direction;if(turn<Math.PI*2)continue;
  const end=Math.min(sampled.length-1,i+2),section=sampled.slice(start,end+1);
  const xs=section.map(point=>point.x),ys=section.map(point=>point.y);
  const left=Math.min(...xs),top=Math.min(...ys),width=Math.max(...xs)-left,height=Math.max(...ys)-top;
  if(Math.max(width,height)<8||Math.min(width,height)/Math.max(width,height)<.28)return false;
  cycles.push({x:left+width/2,y:top+height/2,width,height});start=end;turn-=Math.PI*2;
 }
 if(cycles.length<2)return false;
 return cycles.slice(1).every((cycle,index)=>{
  const previous=cycles[index],span=Math.min(Math.max(cycle.width,cycle.height),Math.max(previous.width,previous.height));
  return Math.hypot(cycle.x-previous.x,cycle.y-previous.y)<=span*1.05;
 });
}

/** More permissive scrubbing is meaningful only with repeated contact with old ink. */
export function scrubContactRequirement(points:Point[]):number|null{
 if(points.length<3)return null;
 const duration=points.at(-1)!.time-points[0].time;
 if(duration<=0||duration>6000)return null;
 const sampled=withoutJitter(points),path=segments(sampled);
 const length=path.reduce((total,segment)=>total+segment.length,0);
 if(length/duration*1000<35||path.some(segment=>segment.gap>1600))return null;
 const xs=sampled.map(point=>point.x),ys=sampled.map(point=>point.y);
 const diagonal=Math.hypot(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
 if(diagonal<6)return null;
 // A short out-and-back motion is an erase gesture even without another reversal.
 const first=sampled[0],last=sampled.at(-1)!;
 const farthest=sampled.reduce((index,point,i)=>Math.hypot(point.x-first.x,point.y-first.y)>Math.hypot(sampled[index].x-first.x,sampled[index].y-first.y)?i:index,0);
 if(farthest>0&&farthest<sampled.length-1){
  const pivot=sampled[farthest],ax=pivot.x-first.x,ay=pivot.y-first.y,bx=last.x-pivot.x,by=last.y-pivot.y;
  const a=Math.hypot(ax,ay),b=Math.hypot(bx,by),before=path.slice(0,farthest).reduce((sum,segment)=>sum+segment.length,0),after=length-before;
  if((ax*bx+ay*by)/(a*b)<-.7&&Math.min(a,b)>=Math.max(a,b)*.4&&a/before>=.78&&b/after>=.78)return 1;
 }
 // Repeated overlapping loops and irregular curls need no dominant axis or endpoint.
 // One ordinary circle and a few sharp letter corners do not meet this turn budget.
 const angles=path.filter(segment=>segment.length>0).map(segment=>Math.atan2(segment.dy,segment.dx));
 const turn=angles.slice(1).reduce((sum,angle,index)=>sum+Math.abs(Math.atan2(Math.sin(angle-angles[index]),Math.cos(angle-angles[index]))),0);
 if(sampled.length>=9&&turn>Math.PI*2.45&&length>diagonal*2.6)return 3;
 return null;
}

/** A quick, imperfect scratch can erase only when the caller finds existing ink it touches. */
export function isQuickScratch(points:Point[]):boolean{
 if(points.length<4)return false;
 const duration=points.at(-1)!.time-points[0].time;
 if(duration<=0||duration>1500)return false;
 const recognition=withoutJitter(points),path=segments(recognition);
 const travel=path.reduce((sum,segment)=>({xx:sum.xx+segment.dx**2/Math.max(segment.length,.001),xy:sum.xy+segment.dx*segment.dy/Math.max(segment.length,.001),yy:sum.yy+segment.dy**2/Math.max(segment.length,.001),length:sum.length+segment.length,gap:Math.max(sum.gap,segment.gap)}),{xx:0,xy:0,yy:0,length:0,gap:0});
 if(travel.gap>450||travel.length/duration*1000<120)return false;
 const angle=.5*Math.atan2(2*travel.xy,travel.xx-travel.yy),ux=Math.cos(angle),uy=Math.sin(angle);
 const along=recognition.map(point=>point.x*ux+point.y*uy),across=recognition.map(point=>-point.x*uy+point.y*ux);
 const extent=(values:number[])=>Math.max(...values)-Math.min(...values);
 const span=extent(along),spread=extent(across),diagonal=Math.hypot(span,spread);
 if(span<12||spread>span*.95||travel.length<diagonal*2.15)return false;
 // Capital M/W return to the same end with two half-height inner runs.
 // A scratch may also return there, but must then sweep broadly three times.
 if(Math.abs(along.at(-1)!-along[0])<span*.12&&fullRetraces(along,span,.55)<3)return false;
 const parallel=path.reduce((sum,segment)=>sum+Math.abs(segment.dx*ux+segment.dy*uy),0)/travel.length;
 if(parallel<.72||fullRetraces(along,span,.35)<3)return false;
 // Closed loops, stars and flowing loop letters remain drawings, even over old ink.
 return Math.abs(winding(path))<=Math.PI*2.2&&Math.hypot(points.at(-1)!.x-points[0].x,points.at(-1)!.y-points[0].y)>diagonal*.18;
}

/** Erasing requires repeated parallel retracing, not merely a complicated drawing. */
export function isScribble(points:Point[]):boolean{
 if(points.length<5)return false;
 // Recognition ignores sub-nib jitter, while erase collision still uses every input point.
 const recognition=withoutJitter(points),path=segments(recognition);
 const travel=path.reduce((total,segment)=>{
  if(!segment.length)return total;
  return {
   xx:total.xx+segment.dx**2/segment.length,
   xy:total.xy+segment.dx*segment.dy/segment.length,
   yy:total.yy+segment.dy**2/segment.length,
   length:total.length+segment.length,
   gap:Math.max(total.gap,segment.gap),
  };
 },{xx:0,xy:0,yy:0,length:0,gap:0});
 if(!travel.length)return false;

 // The unsigned travel axis works at any angle and is unaffected by coalesced samples.
 const angle=.5*Math.atan2(2*travel.xy,travel.xx-travel.yy),ux=Math.cos(angle),uy=Math.sin(angle);
 const along=recognition.map(point=>point.x*ux+point.y*uy),across=recognition.map(point=>-point.x*uy+point.y*ux);
 const extent=(values:number[])=>values.reduce((box,value)=>({min:Math.min(box.min,value),max:Math.max(box.max,value)}),{min:Infinity,max:-Infinity});
 const main=extent(along),side=extent(across),span=main.max-main.min,spread=side.max-side.min;
 if(span<12||spread>span*.85||travel.length<2.8*Math.hypot(span,spread))return false;

 // Stars, loops and spirals repeatedly turn, but their travel is not parallel retracing.
 const parallel=path.reduce((sum,segment)=>sum+Math.abs(segment.dx*ux+segment.dy*uy),0)/travel.length;
 // Five substantial sweeps still distinguish scratch-out from a letter's one or
 // two returns, but their endpoints need not reach the exact same extremes.
 if(parallel<.8||fullRetraces(along,span,.4)<5||Math.abs(winding(segments(points)))>Math.PI*1.5)return false;

 // With measured input, slow shading or a paused drawing stays ink. Timeless imported
 // geometry can still be classified using its shape, as in the pure geometry helpers.
 const duration=points.at(-1)!.time-points[0].time;
 return duration<=0||(duration<=3000&&travel.gap<=650&&travel.length/duration*1000>=120);
}
