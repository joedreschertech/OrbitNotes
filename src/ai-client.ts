import type {AIRequest,AIResult,AIStatus,AIUsageSnapshot} from './ai-types';
import type {JSONContent} from '@tiptap/core';
import {getCloudAISession} from './cloud/transport';
const pending=new Map<string,AbortController>();
const unknownUsage:AIUsageSnapshot={updatedAt:null,providers:{groq:{remainingFraction:null,state:'unknown'},nvidia:{remainingFraction:null,state:'unknown'}}};
export const isHostedAI=()=>!window.joeDesktop;
// AI uses image descriptions, not image pixels. Preserve document structure and
// the untouched local snapshot while staying below the hosted transfer limit.
const imagePlaceholder='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=';
function withoutImagePixels(node:JSONContent,depth=0):JSONContent{
 if(depth>100)throw new Error('The note contains invalid document data.');
 return {...node,...(node.type==='image'?{attrs:{...node.attrs,src:imagePlaceholder}}:{}),...(node.content?{content:node.content.map(child=>withoutImagePixels(child,depth+1))}:{})};
}
function hostedInput(input:AIRequest):AIRequest{
 return {...input,note:{...input.note,content:withoutImagePixels(input.note.content as JSONContent)},...(input.selection?{selection:{...input.selection,...(input.selection.content?{content:input.selection.content.map(node=>withoutImagePixels(node))}:{})}}:{})};
}
async function hosted<T>(path:string,input?:AIRequest,signal?:AbortSignal,expectedUser?:string):Promise<T>{
 const session=await getCloudAISession();if(!session)throw new Error('Sign in to Supabase in Settings to use the assistant.');
 if(input&&expectedUser!==undefined&&session.user.id!==expectedUser)throw new Error('Your account changed. Please send your request again.');
 const response=await fetch(`/api/ai/${path}`,{method:input?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{Authorization:`Bearer ${session.access_token}`,...(input?{'Content-Type':'application/json'}:{})},...(input?{body:JSON.stringify(hostedInput(input))}:{}),signal});
 let result;try{result=await response.json();}catch{throw new Error('The assistant is unavailable. Please try again shortly.');}
 if(!response.ok)throw new Error(typeof result?.message==='string'?result.message:'The assistant is unavailable. Please try again shortly.');
 const current=await getCloudAISession();if(current?.user.id!==session.user.id)throw new Error('Your account changed. Please send your request again.');
 return result as T;
}
export const aiClient={
 async status():Promise<AIStatus>{
  if(window.joeDesktop?.aiStatus)return window.joeDesktop.aiStatus();
  return hosted<AIStatus>('status');
 },
 async usage():Promise<AIUsageSnapshot>{
  if(window.joeDesktop?.aiUsage)return window.joeDesktop.aiUsage();
  return hosted<AIUsageSnapshot>('usage');
 },
 async refreshUsage():Promise<AIUsageSnapshot>{
  if(window.joeDesktop?.refreshAIUsage)return window.joeDesktop.refreshAIUsage();
  if(window.joeDesktop)return window.joeDesktop.aiUsage?.()||unknownUsage;
  return hosted<AIUsageSnapshot>('usage');
 },
 onUsage(callback:(usage:AIUsageSnapshot)=>void){return window.joeDesktop?.onAIUsage?.(callback);},
 async request(input:AIRequest,expectedUser?:string):Promise<AIResult>{
  if(window.joeDesktop?.requestAI)return window.joeDesktop.requestAI(input);
  const controller=new AbortController();pending.set(input.requestId,controller);
  try{return await hosted<AIResult>('request',input,controller.signal,expectedUser);}
  catch(error){return {ok:false,message:controller.signal.aborted?'Stopped.':error instanceof Error?error.message:'The assistant is unavailable. Please try again shortly.',retryable:!controller.signal.aborted};}
  finally{if(pending.get(input.requestId)===controller)pending.delete(input.requestId);}
 },
 async cancel(requestId:string){
  if(window.joeDesktop?.cancelAI)return window.joeDesktop.cancelAI(requestId);
  const controller=pending.get(requestId);controller?.abort();pending.delete(requestId);return !!controller;
 },
};
