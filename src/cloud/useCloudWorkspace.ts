import {accountKey,isBrowserAccount,matchesBrowserAccount} from './browser-account';
import {displayAccount,usernameAddress,usesAppUsernames} from './username';
import {isStarterWorkspace} from './starter-workspace';
import {useEffect,useRef,useState} from 'react';
import type {Session,SupabaseClient} from '@supabase/supabase-js';
import type {Vault} from '../vault';
import {readCloudConfig,storeCloudConfig,vaultFingerprint,type CloudConfig,type RemoteWorkspace} from './config';
import {createCloudClient,releaseCloudClient,workspaceTransport} from './transport';
import {WorkspaceSync,CloudConflictError} from './sync';
import {createCloudRetry,cloudErrorMessage} from './retry';
import {planCloudWorkspace,readWorkspaceOwner,type WorkspaceBinding} from './bootstrap-workspace';

type Binding=WorkspaceBinding;
export const CLOUD_IDLE_SAVE_MS=10000;
const bindingKey=(config:CloudConfig,id:string)=>accountKey(`joenotes.cloud-binding.${new URL(config.url).hostname}.${id}`);
const ownerKey=(config:CloudConfig)=>accountKey(`joenotes.cloud-workspace-owner.${new URL(config.url).hostname}`);
function workspaceOwner(config:CloudConfig,userId:string):string|null{return isBrowserAccount()?localStorage.getItem(ownerKey(config)):readWorkspaceOwner(localStorage,new URL(config.url).hostname,userId);}
async function digest(vault:Vault){const bytes=new TextEncoder().encode(vaultFingerprint(vault)),hash=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');}
function binding(key:string):Binding|null{try{const item=JSON.parse(localStorage.getItem(key)||'null');return item&&Number.isSafeInteger(item.revision)&&typeof item.digest==='string'?item:null;}catch{return null;}}
const message=cloudErrorMessage;

export function useCloudWorkspace({vault,onRemote,localReady=true,beforeSignOut}:{vault:Vault;beforeSignOut?:()=>Promise<void>;onRemote:(vault:Vault,isCurrent:()=>boolean)=>Promise<void>;localReady?:boolean}){
 const [config,setConfig]=useState<CloudConfig|null>(readCloudConfig),[session,setSession]=useState<Session|null>(null);
 const [status,setStatus]=useState('Saved locally'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[needsChoice,setNeedsChoice]=useState(false),[remoteAvailable,setRemoteAvailable]=useState(false);
 const live=useRef({vault,onRemote,localReady});live.current={vault,onRemote,localReady};
 const client=useRef<SupabaseClient|null>(null),engine=useRef<WorkspaceSync|null>(null),remote=useRef<RemoteWorkspace|null>(null),epoch=useRef(0),lastSnapshot=useRef<Vault|null>(null),identity=useRef('');
 const retryGate=useRef(createCloudRetry()),bootstrapFailure=useRef<unknown>(null);
 const activeSession=useRef<Session|null>(null),bootstrapping=useRef<{run:number;task:Promise<boolean>}|null>(null),refreshing=useRef<number|null>(null);
 const bindingSequence=useRef(0),observed=useRef(vault),lastEditedAt=useRef(Date.now()),writing=useRef(false),idleTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 if(observed.current!==vault){observed.current=vault;lastEditedAt.current=Date.now();}

 async function recordSaved(snapshot:Vault,revision:number,run:number,userId:string,adoptedRemote=false){
  if(run!==epoch.current||!config)return;
  retryGate.current.reset();lastSnapshot.current=snapshot;setStatus(adoptedRemote||live.current.vault===snapshot?'Synced to Supabase':'Saved locally · sync pending');setError('');
  const sequence=++bindingSequence.current,savedDigest=await digest(snapshot);if(run===epoch.current&&sequence===bindingSequence.current)localStorage.setItem(bindingKey(config,userId),JSON.stringify({revision,digest:savedDigest}));
 }
 function startSync(revision:number,baseline:Vault,run:number,userId:string){
  if(!config)throw new Error('Connect your Supabase project first.');
  localStorage.setItem(ownerKey(config),userId);
  engine.current?.dispose();lastSnapshot.current=baseline;
  engine.current=new WorkspaceSync(workspaceTransport(client.current!,userId),revision,(snapshot,next)=>{void recordSaved(snapshot,next,run,userId).catch(error=>{if(run===epoch.current)setError(message(error));});});
  setNeedsChoice(false);setStatus('Synced to Supabase');
 }
 async function flush(propagateError=false){
  const sync=engine.current;if(!sync||!activeSession.current||!live.current.localReady)return;
  const run=epoch.current;
  if(!propagateError&&!retryGate.current.ready())return;
  if(!navigator.onLine){setStatus('Offline · saved locally');return;}
  if(live.current.vault!==lastSnapshot.current)sync.enqueue(live.current.vault);
  if(!sync.isDirty)return;
  setStatus('Syncing…');
  try{await sync.flush();if(run===epoch.current)retryGate.current.reset();}
  catch(error){if(run!==epoch.current)return;retryGate.current.failed();setError(message(error));setStatus(error instanceof CloudConflictError?'Cloud conflict · local notes kept':'Saved locally · sync pending');if(error instanceof CloudConflictError){setNeedsChoice(true);try{const loaded=await workspaceTransport(client.current!,activeSession.current!.user.id).load();if(run!==epoch.current)return;remote.current=loaded;setRemoteAvailable(!!loaded);}catch{if(run===epoch.current)setError(message(error));}}if(propagateError)throw error;}
 }
 function bootstrap(next:Session,run:number):Promise<boolean>{
  if(bootstrapping.current?.run===run)return bootstrapping.current.task;
  if(!config||!client.current||!live.current.localReady||!retryGate.current.ready())return Promise.resolve(false);
  const task=performBootstrap(next,run);bootstrapping.current={run,task};return task;
 }
 async function performBootstrap(next:Session,run:number):Promise<boolean>{
  if(!config||!client.current)return false;
  bootstrapFailure.current=null;setStatus('Opening cloud workspace…');
  try{
   const transport=workspaceTransport(client.current,next.user.id),metadata=await transport.metadata();if(run!==epoch.current)return false;
   const current=live.current.vault,remembered=binding(bindingKey(config,next.user.id)),localDigest=await digest(current);if(run!==epoch.current)return false;
   if(metadata&&remembered&&workspaceOwner(config,next.user.id)===next.user.id&&remembered.revision===metadata.revision){
    // A proven same-account baseline only needs the revision. Keep every local
    // edit, including edits made while this metadata request was in flight.
    remote.current=null;setRemoteAvailable(true);startSync(metadata.revision,current,run,next.user.id);
    if(localDigest!==remembered.digest)engine.current!.enqueue(current);
    if(localDigest!==remembered.digest||live.current.vault!==current)await flush(true);
    return true;
   }
   const loaded=metadata?await transport.load():null;if(run!==epoch.current)return false;
   remote.current=loaded;setRemoteAvailable(!!loaded);
   const choice=planCloudWorkspace({remote:loaded,owner:workspaceOwner(config,next.user.id),userId:next.user.id,remembered,localDigest});
   if(choice==='resume'&&loaded&&remembered){
    // Only a proven owner may upload offline edits over its unchanged revision.
    startSync(loaded.revision,localDigest===remembered.digest?current:loaded.vault,run,next.user.id);
    if(live.current.vault!==current||localDigest!==remembered.digest)await flush(true);return true;
   }
   if(choice==='cloud'&&loaded){
    await live.current.onRemote(loaded.vault,()=>run===epoch.current);
    if(run!==epoch.current)return false;
    startSync(loaded.revision,loaded.vault,run,next.user.id);
    await recordSaved(loaded.vault,loaded.revision,run,next.user.id,true);return true;
   }
   // Never silently seed a new cloud account with an existing Mac vault.
   if(choice==='initialize-local'&&window.joeDesktop&&!remembered&&current.notes.length&&!isStarterWorkspace(current)){
    setNeedsChoice(true);setStatus('Local workspace kept on this device · choose whether to upload');return true;
   }
   const initial=choice==='initialize-empty'?{version:1 as const,folders:[],notes:[],activeNoteId:null}:live.current.vault;
   if(choice==='initialize-empty'){
    await live.current.onRemote(initial,()=>run===epoch.current);if(run!==epoch.current)return false;
   }
   startSync(0,initial,run,next.user.id);const sync=engine.current!;sync.enqueue(initial);await sync.flush();return true;
  }catch(error){if(run===epoch.current){bootstrapFailure.current=error;retryGate.current.failed();setError(message(error));setStatus('Saved locally · cloud unavailable');}return false;}
  finally{if(bootstrapping.current?.run===run)bootstrapping.current=null;}
 }
 useEffect(()=>{
  epoch.current+=1;engine.current?.dispose();engine.current=null;identity.current='';activeSession.current=null;setSession(null);setNeedsChoice(false);setError('');
  if(!config){setStatus('Saved locally');return;}
  const connection=createCloudClient(config);client.current=connection;
  setStatus('Sign in to sync');
  const {data:{subscription}}=connection.auth.onAuthStateChange((_event,next)=>{
   if(client.current!==connection)return;
   if(!matchesBrowserAccount(new URL(config.url).hostname,next?.user.id??null)){
    epoch.current++;engine.current?.dispose();engine.current=null;activeSession.current=null;
    setSession(null);return;
   }
   activeSession.current=next;setSession(next);
   const nextIdentity=next?.user.id||'';if(nextIdentity===identity.current)return;identity.current=nextIdentity;retryGate.current.reset();const run=++epoch.current;engine.current?.dispose();engine.current=null;remote.current=null;setRemoteAvailable(false);setNeedsChoice(false);setError('');
   if(next)setTimeout(()=>{if(run===epoch.current)void bootstrap(next,run);},0);else{setNeedsChoice(false);setStatus('Sign in to sync');}
  });
  return()=>{epoch.current+=1;subscription.unsubscribe();connection.auth.stopAutoRefresh();releaseCloudClient(connection);engine.current?.dispose();engine.current=null;if(client.current===connection)client.current=null;};
 },[config]);
 useEffect(()=>{if(localReady&&activeSession.current&&!engine.current&&!needsChoice)void bootstrap(activeSession.current,epoch.current);},[localReady]);
 function scheduleAutomaticSave(){
  clearTimeout(idleTimer.current);
  if(writing.current||!engine.current||needsChoice||!live.current.localReady||live.current.vault===lastSnapshot.current)return;
  idleTimer.current=setTimeout(()=>{void flush();},Math.max(0,CLOUD_IDLE_SAVE_MS-(Date.now()-lastEditedAt.current)));
 }
 useEffect(()=>{if(!engine.current||needsChoice||!localReady||vault===lastSnapshot.current)return;setStatus(navigator.onLine?'Saved locally · sync pending':'Offline · saved locally');scheduleAutomaticSave();return()=>clearTimeout(idleTimer.current);},[vault,needsChoice,localReady]);
 useEffect(()=>{const activity=(event:Event)=>{writing.current=Boolean((event as CustomEvent<{active:boolean}>).detail?.active);lastEditedAt.current=Date.now();scheduleAutomaticSave();};window.addEventListener('joenotes-writing-activity',activity);return()=>{window.removeEventListener('joenotes-writing-activity',activity);clearTimeout(idleTimer.current);};},[needsChoice,config]);
 useEffect(()=>{const retry=()=>{retryGate.current.reset();if(activeSession.current&&!engine.current&&!needsChoice&&live.current.localReady)void bootstrap(activeSession.current,epoch.current);else if(!writing.current&&Date.now()-lastEditedAt.current>=CLOUD_IDLE_SAVE_MS)void flush();};window.addEventListener('online',retry);const interval=setInterval(()=>{void refresh();},15000);return()=>{window.removeEventListener('online',retry);clearInterval(interval);};},[config,needsChoice]);
 async function refresh(){
  const sync=engine.current,user=activeSession.current;if(!user||needsChoice||!navigator.onLine||writing.current||!retryGate.current.ready())return;
  if(!sync){if(live.current.localReady)await bootstrap(user,epoch.current);return;}
  if(sync.isDirty||live.current.vault!==lastSnapshot.current){if(!writing.current&&Date.now()-lastEditedAt.current>=CLOUD_IDLE_SAVE_MS)await flush();return;}
  const before=live.current.vault,run=epoch.current;if(refreshing.current===run)return;refreshing.current=run;
  try{const loaded=await workspaceTransport(client.current!,user.user.id).loadIfNewer(sync.revision);if(run!==epoch.current||writing.current||live.current.vault!==before||engine.current!==sync)return;
   retryGate.current.reset();setError('');if(!loaded){setStatus('Synced to Supabase');return;}await live.current.onRemote(loaded.vault,()=>run===epoch.current);if(run!==epoch.current)return;startSync(loaded.revision,loaded.vault,run,user.user.id);await recordSaved(loaded.vault,loaded.revision,run,user.user.id,true);}catch(error){if(run===epoch.current){setError(message(error));setStatus('Saved locally · sync pending');retryGate.current.failed();}}
  finally{if(refreshing.current===run)refreshing.current=null;}
 }
 async function action(work:()=>Promise<void>){setBusy(true);setError('');try{await work();return true;}catch(error){setError(message(error));return false;}finally{setBusy(false);}}
 return {
  config,status,error,busy,needsChoice,remoteAvailable,connected:!!session,userEmail:displayAccount(session?.user.email||''),
  assistantHistoryScope:config?`${new URL(config.url).hostname}:${session?.user.id??'offline'}`:'local',
  assistantGuard:()=>{
   const run=epoch.current,user=activeSession.current?.user.id;
   return {user,isCurrent:()=>run===epoch.current&&(!config||!user||!!engine.current)};
  },
  connect:(next:CloudConfig)=>action(async()=>{if(isBrowserAccount())throw new Error('Sign out before changing projects.');setConfig(storeCloudConfig(next));}),
  signIn:(email:string,password:string)=>action(async()=>{if(!client.current)throw new Error('Connect your Supabase project first.');const {error}=await client.current.auth.signInWithPassword({email:usesAppUsernames(config)?usernameAddress(email):email,password});if(error)throw error;}),
  signUp:(email:string,password:string)=>action(async()=>{if(!client.current)throw new Error('Connect your Supabase project first.');const {data,error}=await client.current.auth.signUp({email:usesAppUsernames(config)?usernameAddress(email):email,password});if(error)throw error;if(!data.session&&usesAppUsernames(config))throw new Error('Username signup is currently unavailable.');if(!data.session)setStatus('Check your email to confirm your account, then sign in.');}),
  resendConfirmation:(email:string)=>action(async()=>{if(!client.current)throw new Error('Connect your Supabase project first.');const {error}=await client.current.auth.resend({type:'signup',email});if(error)throw error;setStatus('Check your email to confirm your account, then sign in.');}),
  signOut:()=>action(async()=>{
   const run=epoch.current;
   await beforeSignOut?.();
   if(navigator.onLine&&engine.current&&!needsChoice)await flush(true);
   if(run!==epoch.current)throw new Error('The account changed. Reopen the app.');
   const {error}=await client.current!.auth.signOut(isBrowserAccount()?{scope:'local'}:undefined);
   if(error)throw error;if(isBrowserAccount())location.reload();
  }),
  syncNow:()=>action(async()=>{retryGate.current.reset();const user=activeSession.current;if(user&&!engine.current){if(!await bootstrap(user,epoch.current))throw bootstrapFailure.current||new Error('Cloud sync could not finish. Your notes remain saved on this device.');}else await flush(true);}),
  chooseLocal:()=>action(async()=>{const user=activeSession.current;if(!user)throw new Error('Sign in first.');const run=epoch.current,loaded=await workspaceTransport(client.current!,user.user.id).load();if(run!==epoch.current)return;startSync(loaded?.revision||0,loaded?.vault||live.current.vault,run,user.user.id);engine.current!.enqueue(live.current.vault);await flush();}),
  chooseCloud:()=>action(async()=>{const user=activeSession.current;if(!user)throw new Error('Sign in first.');const before=live.current.vault,run=epoch.current,loaded=await workspaceTransport(client.current!,user.user.id).load();if(!loaded)throw new Error('No saved cloud workspace was found.');if(run!==epoch.current)return;if(live.current.vault!==before)throw new Error('Local notes changed while the cloud workspace loaded. Review your changes and choose again.');await live.current.onRemote(loaded.vault,()=>run===epoch.current);if(run!==epoch.current)return;startSync(loaded.revision,loaded.vault,run,user.user.id);await recordSaved(loaded.vault,loaded.revision,run,user.user.id,true);}),
 };
}
export type CloudController=ReturnType<typeof useCloudWorkspace>;
