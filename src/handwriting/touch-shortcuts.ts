type Location={x:number;y:number};
type Chord={time:number;center:Location};
/** Two completed two-finger chords form one undo. A third chord starts a new pair. */
export function createTouchShortcuts(){
 let first:Chord|null=null;
 return{
  cancel(){first=null;},
  tap(count:number,time:number,center:Location):'undo'|'redo'|null{
   if(count>=3){first=null;return'redo';}
   if(count!==2){first=null;return null;}
   const before=first;first={time,center};
   if(!before||time-before.time<0||time-before.time>500||Math.hypot(center.x-before.center.x,center.y-before.center.y)>70)return null;
   first=null;return'undo';
  },
 };
}
