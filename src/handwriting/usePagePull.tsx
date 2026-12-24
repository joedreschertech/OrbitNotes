import {useEffect,useRef,useState} from 'react';
import {initialPull,reducePull,type PullMode} from './page-pull';
export function usePagePull(onComplete:()=>void){
 const current=useRef(initialPull),complete=useRef(onComplete),frame=useRef(0),[progress,setProgress]=useState(0);
 complete.current=onComplete;
 const tick=(time:number)=>{
  frame.current=0;const next=reducePull(current.current,{type:'tick',time});current.current=next;
  if(next.completed){setProgress(0);complete.current();return;}
  setProgress(next.progress);if(next.distance)frame.current=requestAnimationFrame(tick);
 };
 const feed=(distance:number,active:boolean,mode:PullMode='touch')=>{
  current.current=reducePull(current.current,{type:'input',distance,active,mode,time:performance.now()});
  if(current.current.completed){if(frame.current)cancelAnimationFrame(frame.current);frame.current=0;setProgress(0);complete.current();return;}
  setProgress(current.current.progress);
  if(current.current.distance&&!frame.current)frame.current=requestAnimationFrame(tick);
 };
 useEffect(()=>()=>{if(frame.current)cancelAnimationFrame(frame.current);},[]);
 return {progress,feed};
}
export function PagePullIndicator({progress}:{progress:number}){
 if(progress<=0)return null;
 return <div className="page-pull-indicator" role="progressbar" aria-label="Hold to add a page" aria-valuenow={Math.round(progress*100)} aria-valuemin={0} aria-valuemax={100}><svg width="42" height="42" viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="17" fill="none" stroke="#c4cfc1" strokeWidth="2.5"/><circle cx="21" cy="21" r="17" fill="none" stroke="#426758" strokeWidth="2.5" strokeDasharray={106.815} strokeDashoffset={106.815*(1-progress)} transform="rotate(-90 21 21)" strokeLinecap="round"/><path d="M16 20l5 5 5-5M21 14v11" fill="none" stroke="#426758" strokeWidth="1.5"/></svg><span>Keep pulling and hold</span></div>;
}
