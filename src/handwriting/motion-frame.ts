/** Collapse high-rate touch samples into one layout update per paint, while
 * allowing release to apply the last sample before momentum starts. */
export function createMotionFrame(requestFrame:(callback:()=>void)=>number,cancelFrame:(handle:number)=>void){
 let frame:number|undefined,latest:(()=>void)|undefined;
 const cancel=()=>{if(frame!==undefined)cancelFrame(frame);frame=undefined;latest=undefined;};
 const flush=()=>{const task=latest;cancel();task?.();};
 const schedule=(task:()=>void)=>{latest=task;if(frame===undefined)frame=requestFrame(()=>{frame=undefined;const current=latest;latest=undefined;current?.();});};
 return{schedule,flush,cancel};
}
