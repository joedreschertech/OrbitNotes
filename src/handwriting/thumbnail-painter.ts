/** Thumbnail previews can lag behind ink briefly; they must not retrace a full
 * pressure-sensitive page after every Pencil letter. */
export function createThumbnailPainter<T>(paint:(value:T)=>void,delay=500){
 let painted=false,disposed=false,writing=false,hasPending=false,last:T,pending:T,timer:ReturnType<typeof setTimeout>|undefined;
 const clear=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined;};
 const arm=()=>{if(writing||disposed||!hasPending)return;timer=setTimeout(()=>{timer=undefined;last=pending;hasPending=false;paint(last);},delay);};
 return {
  schedule(value:T){
   if(disposed)return;clear();
   if(!painted){painted=true;last=value;paint(value);return;}
   pending=value;hasPending=value!==last;arm();
  },
  setWriting(active:boolean){if(disposed)return;writing=active;clear();if(!writing)arm();},
  dispose(){disposed=true;hasPending=false;clear();},
 };
}
