export type PullMode='touch'|'wheel';
export type PullState={distance:number;progress:number;heldAt:number|null;lastInput:number;mode:PullMode;lockedUntil:number;completed:boolean};
export type PullEvent={type:'input';distance:number;active:boolean;mode:PullMode;time:number}|{type:'tick';time:number};
export const initialPull:PullState={distance:0,progress:0,heldAt:null,lastInput:0,mode:'touch',lockedUntil:0,completed:false};
export function reducePull(previous:PullState,event:PullEvent):PullState{
 const time=event.time;
 if(time<previous.lockedUntil)return {...initialPull,lockedUntil:previous.lockedUntil};
 let state={...previous,completed:false};
 if(event.type==='input'){
  if(!event.active)return {...initialPull,lockedUntil:state.lockedUntil};
  const distance=Math.max(0,Math.min(260,event.distance));
  state={...state,distance,mode:event.mode,lastInput:time,heldAt:distance>=150?(state.heldAt??time):null};
 }
 if(state.mode==='wheel'&&time-state.lastInput>900)return {...initialPull,lockedUntil:state.lockedUntil};
 if(!state.distance)return {...initialPull,lockedUntil:state.lockedUntil};
 const dwell=state.heldAt===null?0:Math.max(0,time-state.heldAt)/500;
 const progress=Math.min(1,.7*Math.min(1,state.distance/150)+.3*Math.min(1,dwell));
 if(progress>=1)return {...state,progress:1,completed:true,heldAt:null,lockedUntil:time+1800};
 return {...state,progress};
}
