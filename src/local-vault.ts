import {accountKey} from './cloud/browser-account';
import {normalizeVault,type Vault} from './vault';

export const LOCAL_VAULT_DATABASE='joenotes-vault';
export const LOCAL_VAULT_STORE='vault';
export const LEGACY_VAULT_KEY='joenotes.vault.v1';
export const MAX_LOCAL_VAULT_BYTES=128*1024*1024;
const key='current';
const fingerprint=(value:unknown|null)=>value===null?null:JSON.stringify(value);
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);

export class StaleVaultError extends Error{
 constructor(){super('This workspace changed in another window. Download a backup of your current work and reopen OrbitNotes.');this.name='StaleVaultError';}
}
export interface VaultDatabase{
 read():Promise<unknown|null>;
 writeIfUnchanged(vault:Vault,expected:string|null):Promise<void>;
}
export interface VaultRecoveryStore{read():string|null;write(value:string):void;clear():void;}
export interface VaultSaveOptions{discardRecoveryOnFailure?:boolean;}
type Path=(string|number)[];
type Patch={path:Path;kind:'set';value:unknown}|{path:Path;kind:'delete'}|{path:Path;kind:'array';start:number;remove:number;values:unknown[]}|{path:Path;kind:'text';start:number;remove:number;value:string};
type RecoveryStep={base:string;target:string;patch:Patch[]};
type Recovery={version:1;steps:RecoveryStep[];unprotectedTargets?:string[]};
const unsafeKey=(key:string|number)=>typeof key==='string'&&['__proto__','prototype','constructor'].includes(key);
/** A compact concurrency fingerprint, not an authentication or cryptographic primitive. */
function digest(raw:string|null):string{
 if(raw===null)return 'empty';let a=0x811c9dc5,b=0x9e3779b9,c=0x85ebca6b,d=0xc2b2ae35,length=0;
 const add=(text:string)=>{length+=text.length;for(let i=0;i<text.length;i++){const n=text.charCodeAt(i);a=Math.imul(a^n,16777619);b=Math.imul(b^n,2246822519);c=Math.imul(c^n,3266489917);d=Math.imul(d^n,668265263);}};
 const visit=(value:unknown)=>{if(Array.isArray(value)){add('[');value.forEach(item=>{visit(item);add(',');});add(']');}else if(record(value)){add('{');for(const key of Object.keys(value).sort()){add(JSON.stringify(key));add(':');visit(value[key]);add(',');}add('}');}else add(JSON.stringify(value));};
 visit(JSON.parse(raw));return `${length}:${[a,b,c,d].map(n=>(n>>>0).toString(16)).join(':')}`;
}
const same=(a:unknown,b:unknown)=>a===b||JSON.stringify(a)===JSON.stringify(b);
function difference(before:unknown,after:unknown,path:Path=[]):Patch[]{
 if(before===after)return [];
 if(typeof before==='string'&&typeof after==='string'){
  let start=0,end=0;while(start<before.length&&start<after.length&&before[start]===after[start])start++;
  while(end<before.length-start&&end<after.length-start&&before[before.length-1-end]===after[after.length-1-end])end++;
  return start===before.length&&start===after.length?[]:[{path,kind:'text',start,remove:before.length-start-end,value:after.slice(start,after.length-end)}];
 }
 if(Array.isArray(before)&&Array.isArray(after)){
  if(before.length===after.length)return before.flatMap((value,i)=>difference(value,after[i],[...path,i]));
  let start=0,end=0;while(start<before.length&&start<after.length&&same(before[start],after[start]))start++;
  while(end<before.length-start&&end<after.length-start&&same(before[before.length-1-end],after[after.length-1-end]))end++;
  return [{path,kind:'array',start,remove:before.length-start-end,values:after.slice(start,after.length-end)}];
 }
 if(record(before)&&record(after)){
  return [...Object.keys(before).filter(key=>!Object.hasOwn(after,key)).map(key=>({path:[...path,key],kind:'delete' as const})),...Object.keys(after).flatMap(key=>difference(before[key],after[key],[...path,key]))];
 }
 return same(before,after)?[]:[{path,kind:'set',value:after}];
}
function replay(value:unknown,patches:Patch[]):unknown{
 let result=structuredClone(value);
 if(!Array.isArray(patches)||patches.length>100000)throw new Error('Invalid recovery patch.');
 for(const patch of patches){
  if(!record(patch)||!Array.isArray(patch.path)||patch.path.length>70||patch.path.some(key=>typeof key!=='string'&&typeof key!=='number'||unsafeKey(key)))throw new Error('Invalid recovery location.');
  let parent=result as Record<string|number,unknown>;const path=patch.path;
  for(const key of path.slice(0,-1)){if(!parent||typeof parent!=='object'||!Object.hasOwn(parent,key))throw new Error('Missing recovery location.');parent=parent[key] as Record<string|number,unknown>;}
  const key=path.at(-1),current=key===undefined?result:parent?.[key];let next:unknown;
  if(patch.kind==='set')next=patch.value;
  else if(patch.kind==='delete'){if(key===undefined)throw new Error('Invalid deletion.');delete parent[key];continue;}
  else if(patch.kind==='text'&&typeof current==='string'&&typeof patch.value==='string'&&Number.isSafeInteger(patch.start)&&Number.isSafeInteger(patch.remove)&&patch.start>=0&&patch.remove>=0&&patch.start+patch.remove<=current.length)next=current.slice(0,patch.start)+patch.value+current.slice(patch.start+patch.remove);
  else if(patch.kind==='array'&&Array.isArray(current)&&Array.isArray(patch.values)&&Number.isSafeInteger(patch.start)&&Number.isSafeInteger(patch.remove)&&patch.start>=0&&patch.remove>=0&&patch.start+patch.remove<=current.length)next=[...current.slice(0,patch.start),...patch.values,...current.slice(patch.start+patch.remove)];
  else throw new Error('Invalid recovery operation.');
  if(key===undefined)result=next;else{if(!parent||typeof parent!=='object')throw new Error('Missing recovery parent.');parent[key]=next;}
 }
 return result;
}

function readRecovery(raw:string):Recovery{
 const parsed=JSON.parse(raw);if(!record(parsed)||parsed.version!==1||!Array.isArray(parsed.steps)||parsed.steps.length>10000)throw new Error('Invalid recovery journal.');
 for(const step of parsed.steps)if(!record(step)||typeof step.base!=='string'||typeof step.target!=='string'||!Array.isArray(step.patch))throw new Error('Invalid recovery step.');
 if(parsed.unprotectedTargets!==undefined&&(!Array.isArray(parsed.unprotectedTargets)||parsed.unprotectedTargets.length>10000||parsed.unprotectedTargets.some(value=>typeof value!=='string')))throw new Error('Invalid recovery targets.');
 return parsed as unknown as Recovery;
}

/** Refuse a damaged workspace rather than normalize it into an apparently empty one. */
export function validateStoredVault(raw:unknown):Vault{
 try{
  if(!record(raw)||raw.version!==1||!Array.isArray(raw.notes)||!Array.isArray(raw.folders))throw new Error('Unsupported workspace format.');
  if(new TextEncoder().encode(JSON.stringify(raw)).length>MAX_LOCAL_VAULT_BYTES)throw new Error('Workspace exceeds the 128 MB cache limit.');
  const value=normalizeVault(raw);
  if(value.notes.length!==raw.notes.length||value.folders.length!==raw.folders.length)throw new Error('Invalid workspace records.');
  return value;
 }catch(cause){throw new Error(`Your saved workspace could not be opened. The original data has been preserved. ${cause instanceof Error?cause.message:'Invalid workspace.'}`);}
}

/** Injectable storage keeps serial writes and stale-window protection testable. */
export function createVaultCache(database:VaultDatabase,legacy:()=>string|null,recovery?:VaultRecoveryStore){
 let baseline:string|null=null,opened=false,lastSaved:string|null=null,queue:Promise<unknown>=Promise.resolve();
 let pending:{value:Vault;raw:string;token:object}[]=[],unprotected=false;
 const protect=()=>{
  if(!recovery)return;
  if(!pending.length){recovery.clear();unprotected=false;return;}
  let previous:unknown=baseline===null?null:JSON.parse(baseline),expected=baseline;const steps:RecoveryStep[]=[];
  for(const item of pending){steps.push({base:digest(expected),target:digest(item.raw),patch:difference(previous,item.value)});previous=item.value;expected=item.raw;}
  const serialized=JSON.stringify({version:1,steps} satisfies Recovery);
  if(serialized.length>1024*1024){
   // A large import must not discard earlier, already journaled handwriting.
   const previous=recovery.read();if(previous){const retained=readRecovery(previous);recovery.write(JSON.stringify({...retained,unprotectedTargets:steps.map(step=>step.target)}));}
   unprotected=true;return;
  }
  try{recovery.write(serialized);unprotected=false;}catch{throw new Error('The browser recovery journal could not be saved. Keep this window open and download a backup; storage may be full.');}
 };
 const enqueue=<T>(work:()=>Promise<T>):Promise<T>=>{const operation=queue.then(work);queue=operation.catch(()=>{});return operation;};
 const load=()=>enqueue(async()=>{
  let stored=await database.read();
  const journal=recovery?.read();
  if(journal){
   const retained=readRecovery(journal),steps=retained.steps;let raw=fingerprint(stored),current=digest(raw),index=steps.findIndex(step=>step.base===current);
   if(index<0){if(steps.at(-1)?.target!==current&&!retained.unprotectedTargets?.includes(current))throw new StaleVaultError();}
   else{
    let latest:unknown=stored;
    for(const step of steps.slice(index)){if(step.base!==current)throw new Error('Your recovery journal is incomplete. Download a backup before continuing.');latest=replay(latest,step.patch);raw=fingerprint(latest);if(digest(raw)!==step.target)throw new Error('Your recovery journal is damaged. The original data has been preserved.');current=step.target;}
    const value=validateStoredVault(latest);await database.writeIfUnchanged(value,fingerprint(stored));stored=value;
   }
   recovery?.clear();
  }
  if(stored!==null){const value=validateStoredVault(stored);baseline=fingerprint(stored);opened=true;lastSaved=null;return value;}
  const old=legacy();
  if(old!==null){
   let parsed:unknown;try{parsed=JSON.parse(old);}catch{throw new Error('Your old workspace could not be read. The original browser data has been preserved.');}
   const value=validateStoredVault(parsed);await database.writeIfUnchanged(value,null);
   baseline=fingerprint(value);lastSaved=null;opened=true;return value;
  }
  baseline=null;lastSaved=null;opened=true;return null;
 });
 const save=(input:Vault,options:VaultSaveOptions={})=>{
  // Capture a fresh, validated snapshot before waiting on earlier writes.
  let value:Vault;try{if(!opened)throw new Error('Your workspace has not been opened. Saving is paused to protect existing notes.');value=validateStoredVault(input);}catch(error){return Promise.reject(error);}
  const raw=JSON.stringify(value),token={};if(raw===lastSaved&&!pending.length)return Promise.resolve();
  pending=[...pending,{value,raw,token}];
  try{protect();}catch(error){pending=pending.filter(item=>item.token!==token);return Promise.reject(error);}
  return enqueue(async()=>{
   try{if(raw!==lastSaved){await database.writeIfUnchanged(value,baseline);baseline=raw;lastSaved=raw;}const committed=pending.findIndex(item=>item.token===token);if(committed>=0)pending=pending.slice(committed+1);protect();}
   catch(error){if(options.discardRecoveryOnFailure){pending=pending.filter(item=>item.token!==token);protect();}throw error;}
  });
 };
 return {load,save,hasUnprotectedChanges:()=>unprotected};
}

function openDatabase():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  if(typeof indexedDB==='undefined'){reject(new Error('This browser cannot open offline storage. Your notes have not been replaced.'));return;}
  const request=indexedDB.open(accountKey(LOCAL_VAULT_DATABASE),1);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(LOCAL_VAULT_STORE))request.result.createObjectStore(LOCAL_VAULT_STORE);};
  request.onerror=()=>reject(request.error||new Error('Offline storage could not be opened.'));
  request.onblocked=()=>reject(new Error('Close other OrbitNotes windows so offline storage can open.'));
  request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();resolve(db);};
 });
}
export function indexedVaultDatabase():VaultDatabase{
 let connection:IDBDatabase|null=null,opening:Promise<IDBDatabase>|null=null;
 const database=()=>{
  if(connection)return Promise.resolve(connection);
  if(opening)return opening;
  opening=openDatabase().then(db=>{connection=db;opening=null;db.onversionchange=()=>{db.close();connection=null;};db.onclose=()=>{connection=null;};return db;},error=>{opening=null;throw error;});
  return opening;
 };
 return {
  async read(){
   const db=await database();
   return new Promise((resolve,reject)=>{
    const transaction=db.transaction(LOCAL_VAULT_STORE,'readonly'),request=transaction.objectStore(LOCAL_VAULT_STORE).get(key);
    let value:unknown|null=null;request.onsuccess=()=>{value=request.result??null;};
    transaction.oncomplete=()=>{resolve(value);};
    transaction.onabort=transaction.onerror=()=>{reject(transaction.error||request.error||new Error('Your offline workspace could not be read.'));};
   });
  },
  async writeIfUnchanged(vault,expected){
   const db=await database();
   return new Promise((resolve,reject)=>{
    const transaction=db.transaction(LOCAL_VAULT_STORE,'readwrite'),store=transaction.objectStore(LOCAL_VAULT_STORE),request=store.get(key);
    let conflict=false;
    request.onsuccess=()=>{
     if(fingerprint(request.result??null)!==expected){conflict=true;transaction.abort();return;}
     store.put(vault,key);
    };
    transaction.oncomplete=()=>{resolve();};
    transaction.onabort=transaction.onerror=()=>{reject(conflict?new StaleVaultError():transaction.error||request.error||new Error('Your offline workspace could not be saved. Download a backup before closing.'));};
   });
  },
 };
}

const RECOVERY_SESSION='joenotes.recovery-session';
const RECOVERY_PREFIX='joenotes.recovery.v1.';
function browserRecovery():VaultRecoveryStore&{open():Promise<void>}{
 let recoveryKey:string|undefined;
 let opening:Promise<void>|null=null,release:(()=>void)|undefined;
 const session=()=>{let value=sessionStorage.getItem(accountKey(RECOVERY_SESSION));if(!value){value=crypto.randomUUID();sessionStorage.setItem(accountKey(RECOVERY_SESSION),value);}return value;};
 const replaceSession=()=>{const value=crypto.randomUUID();sessionStorage.setItem(accountKey(RECOVERY_SESSION),value);recoveryKey=undefined;return value;};
 const claimChannel=async(initial:string)=>{
  if(typeof BroadcastChannel==='undefined')return;
  let id=initial;
  for(;;){
   const channel=new BroadcastChannel(accountKey(RECOVERY_PREFIX)+id),nonce=crypto.randomUUID();let occupied=false,owned=false;
   channel.onmessage=event=>{const data=event.data;if(data?.type==='probe'){if(owned)channel.postMessage({type:'occupied'});else if(typeof data.nonce==='string'&&data.nonce<nonce)occupied=true;}else if(data?.type==='occupied')occupied=true;};
   channel.postMessage({type:'probe',nonce});await new Promise(resolve=>setTimeout(resolve,100));
   if(!occupied){owned=true;release=()=>channel.close();return;}channel.close();id=replaceSession();
  }
 };
 const open=()=>{
  if(typeof window==='undefined')return Promise.resolve();if(opening)return opening;
  opening=(async()=>{
   let id=session();
   if(navigator.locks){
    for(;;){
     const acquired=await new Promise<boolean>((resolve,reject)=>{void navigator.locks.request(accountKey(RECOVERY_PREFIX)+id,{ifAvailable:true},lock=>{if(!lock){resolve(false);return;}resolve(true);return new Promise<void>(done=>{release=done;});}).catch(reject);});
     if(acquired)break;
     id=replaceSession();
    }
   }else await claimChannel(id);
   window.addEventListener('pagehide',event=>{if(!event.persisted){release?.();release=undefined;}});
  })();return opening;
 };
 const key=()=>{
  if(recoveryKey)return recoveryKey;
  recoveryKey=accountKey(RECOVERY_PREFIX)+session();return recoveryKey;
 };
 return {open,read:()=>typeof localStorage==='undefined'?null:localStorage.getItem(key()),write:value=>localStorage.setItem(key(),value),clear:()=>{if(typeof localStorage!=='undefined')localStorage.removeItem(key());}};
}
const recovery=browserRecovery(),browserCache=createVaultCache(indexedVaultDatabase(),()=>localStorage.getItem(accountKey(LEGACY_VAULT_KEY)),recovery);
export const loadBrowserVault=()=>recovery.open().then(()=>browserCache.load());
export const saveBrowserVault=(vault:Vault,options?:VaultSaveOptions)=>browserCache.save(vault,options);
if(typeof window!=='undefined')window.addEventListener('beforeunload',event=>{if(browserCache.hasUnprotectedChanges()){event.preventDefault();event.returnValue='';}});
