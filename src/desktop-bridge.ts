import type {Vault} from './vault';
import type {AIRequest,AIResult,AIStatus,AIUsageSnapshot} from './ai-types';
import {loadBrowserVault,saveBrowserVault,validateStoredVault,type VaultSaveOptions} from './local-vault';
type SaveResult={ok:boolean;error?:string;canceled?:boolean};
declare global { interface Window {joeDesktop?:{initialVault:object|string|null;initialError?:string|null;openExternal?:(url:string)=>Promise<SaveResult>;pickPhotos?:()=>Promise<{ok:true;images:Array<{src:string;alt:string}>;canceled?:boolean}|{ok:false;error:string}>;importImageURL?:(url:string)=>Promise<{ok:true;src:string;alt:string}|{ok:false;error:string}>;onSheetClose?:(callback:()=>Promise<void>)=>()=>void;saveVault:(json:string)=>SaveResult;download:(filename:string,text:string)=>Promise<SaveResult>;onNewNote?:(callback:()=>void)=>()=>void;onFind?:(callback:()=>void)=>()=>void;onInsert?:(callback:(action:string)=>void)=>()=>void;aiStatus?:()=>Promise<AIStatus>;aiUsage?:()=>Promise<AIUsageSnapshot>;refreshAIUsage?:()=>Promise<AIUsageSnapshot>;onAIUsage?:(callback:(usage:AIUsageSnapshot)=>void)=>()=>void;configureAI?:(credentials:{nvidia?:string;groq?:string})=>Promise<{ok:boolean;message?:string}>;requestAI?:(input:AIRequest)=>Promise<AIResult>;cancelAI?:(requestId:string)=>Promise<boolean>;readAIHistory?:()=>Promise<unknown>;writeAIHistory?:(json:string)=>Promise<SaveResult>}} }
export const isDesktop = () => Boolean(window.joeDesktop);
export function initialDesktopVault(): unknown {
 const value=window.joeDesktop?.initialVault;
 return typeof value==='string'?JSON.parse(value):value;
}
let lastSaved: string | null = null;
export async function loadLocalVault():Promise<Vault|null>{
 if(!window.joeDesktop)return loadBrowserVault();
 if(window.joeDesktop.initialError)throw new Error(window.joeDesktop.initialError);
 const value=initialDesktopVault();return value==null?null:validateStoredVault(value);
}
export function persistVault(vault:Vault,options?:VaultSaveOptions):Promise<void>{
 if(window.joeDesktop){
  const raw=JSON.stringify(vault);
  if(raw===lastSaved)return Promise.resolve();
  const result=window.joeDesktop.saveVault(raw);if(!result.ok)throw new Error(result.error||'Unable to save your notes to disk.');
  lastSaved=raw;return Promise.resolve();
 }
 return saveBrowserVault(vault,options);
}
