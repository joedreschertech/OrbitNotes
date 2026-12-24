import {useEffect,useState} from 'react';
import {Modal} from './Dialogs';
import type {AIProviderUsage,AIUsageSnapshot} from './ai-types';
import './ai-usage.css';
import {aiClient,isHostedAI} from './ai-client';

const unknown:AIProviderUsage={remainingFraction:null,state:'unknown'};
const empty:AIUsageSnapshot={updatedAt:null,providers:{groq:unknown,nvidia:unknown}};
const providers=[['groq','Groq'],['nvidia','NVIDIA']] as const;
function fraction(usage:AIProviderUsage){
 return usage.state==='limited'?0:usage.state==='reported'&&typeof usage.remainingFraction==='number'&&Number.isFinite(usage.remainingFraction)?Math.max(0,Math.min(1,usage.remainingFraction)):null;
}
function label(usage:AIProviderUsage){
 if(usage.state==='limited')return 'Temporarily limited';
 const value=fraction(usage);
 return value===null?'Usage unreported':value>.6?'High headroom':value>.25?'Moderate headroom':'Low headroom';
}
export function AIUsageRing(){
 const[usage,setUsage]=useState(empty);const[open,setOpen]=useState(false);
 const[refreshing,setRefreshing]=useState(false);const[refreshError,setRefreshError]=useState('');
 async function refreshUsage(){
  setRefreshing(true);setRefreshError('');
  try{setUsage(await aiClient.refreshUsage());}catch{setRefreshError('Unable to refresh usage. Your last reading is preserved.');}
  finally{setRefreshing(false);}
 }
 useEffect(()=>{
  if(isHostedAI())return;
  let mounted=true;let revision=0;
  const unsubscribe=aiClient.onUsage(value=>{revision++;if(mounted)setUsage(value);});
  const refresh=()=>{const current=++revision;void aiClient.usage().then(value=>{if(mounted&&current===revision)setUsage(value);}).catch(()=>{if(mounted&&current===revision)setUsage(empty);});};
  refresh();if(!isHostedAI())void aiClient.refreshUsage().then(value=>{if(mounted){revision++;setUsage(value);}}).catch(()=>{});
  const interval=window.setInterval(refresh,15000);
  return()=>{mounted=false;window.clearInterval(interval);unsubscribe?.();};
 },[]);
 const description=providers.map(([key,name])=>`${name} ${label(usage.providers[key]).toLowerCase()}`).join('; ');
 return <><button type="button" className="ai-usage-ring" aria-label={`AI usage: ${description}. View details.`} title={description} onClick={()=>setOpen(true)}>
  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
   {providers.map(([key],index)=>{const value=fraction(usage.providers[key]);return <g key={key} transform={`rotate(${index*180-80} 12 12)`}>
    <circle className={`ai-usage-track${value===null?' ai-usage-unknown':''}`} cx="12" cy="12" r="9" pathLength="100" strokeDasharray={value===null?'2 3 2 3 2 3 2 3 2 3 2 3 2 68':'40 100'}/>
    {value!==null&&value>0&&<circle className="ai-usage-fill" data-provider={key} cx="12" cy="12" r="9" pathLength="100" strokeDasharray={`${40*value} 100`}/>}
   </g>;})}
  </svg>
 </button><Modal title="AI usage" description={isHostedAI()?"Live provider usage is unavailable in the web app. Dotted rings indicate an unknown balance.":"Live headroom from reported API rate limits. These are temporary request and token windows, not a combined credit balance."} open={open} onClose={()=>setOpen(false)}>
  {isHostedAI()?<p>The hosted assistant is available after you sign in. Provider limits may apply; OrbitNotes will show a message if a request cannot be completed. No remaining balance is estimated.</p>:<>
  <div className="ai-usage-details">{providers.map(([key,name])=>{const value=usage.providers[key];return <div className="ai-usage-provider" key={key}><strong>{name}</strong><span>{label(value)}</span>{value.stale&&<small>Last reported reading · awaiting an updated balance</small>}{value.resetAt&&value.resetAt>Date.now()&&<small>Next reset {new Date(value.resetAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}</small>}{typeof value.totalTokens==='number'&&value.totalTokens>0&&<small>{value.totalTokens.toLocaleString()} tokens tracked by OrbitNotes</small>}{value.remainingFraction===null&&<small>The provider does not supply a remaining balance in its API responses.</small>}</div>;})}<button className="secondary-button" disabled={refreshing||(!isHostedAI()&&!window.joeDesktop?.refreshAIUsage)} onClick={()=>void refreshUsage()}>{refreshing?'Checking providers…':'Refresh usage'}</button>{refreshError&&<p role="status">{refreshError}</p>}<p>Solid purple shows reported capacity. Dotted sections mean the provider has not reported its remaining usage. {isHostedAI()?'Refresh retrieves observed usage from the server; no note content is sent.':'Refresh checks both connections with a tiny test request; no note content is sent.'}</p></div>
  </>}</Modal></>;
}
