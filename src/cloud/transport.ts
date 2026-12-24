import {matchesBrowserAccount} from './browser-account';
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import type {Vault} from '../vault';
import {parseRemoteWorkspace,type CloudConfig} from './config';
import {encodeWorkspace,decodeWorkspace} from './codec';
import {CloudConflictError,CloudTimeoutError} from './sync';
let activeCloudClient:SupabaseClient|null=null;
let activeConfig:CloudConfig|null=null;
export function createCloudClient(config:CloudConfig){
 if(activeCloudClient&&activeConfig?.url===config.url&&activeConfig.publishableKey===config.publishableKey)return activeCloudClient;
 const client=createClient(config.url,config.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:`joenotes.auth.${new URL(config.url).hostname}`}});
 activeCloudClient=client;activeConfig={...config};return client;
}
export async function getCloudAISession():Promise<{access_token:string;user:{id:string}}|null>{
 if(!activeCloudClient||!activeConfig)return null;
 const current=activeCloudClient;
 const {data,error}=await current.auth.getSession();if(current!==activeCloudClient)return null;if(error)throw new Error('Sign in again to use the assistant.');
 if(data.session&&!matchesBrowserAccount(new URL(activeConfig.url).hostname,data.session.user.id))throw new Error('Your account changed. Reopen the app.');
 return data.session;
}
export function releaseCloudClient(client:SupabaseClient){if(activeCloudClient===client){activeCloudClient=null;activeConfig=null;}}
function readError(error:{code?:string;message:string}){
 if(error.code==='57014'||error.message.includes('statement timeout'))return new CloudTimeoutError();
 return new Error(error.message);
}
export function workspaceTransport(client:SupabaseClient,userId:string){
 async function load(minRevision:number){
  // The read RPC gives JSON serialization the same bounded budget as saving.
  // Never fall back to the old SELECT-vault path with its eight-second limit.
  const {data,error}=await client.rpc('load_joenotes_workspace',{p_expected_user_id:userId,p_min_revision:minRevision});
  if(error)throw readError(error);return data?(data.encoding?await decodeWorkspace(data,data.revision):parseRemoteWorkspace(data)):null;
 }
 return {
  async metadata(){
   const {data,error}=await client.rpc('joenotes_workspace_metadata',{p_expected_user_id:userId});
   if(error)throw readError(error);if(!data)return null;
   if(!Number.isSafeInteger(data.revision)||data.revision<1)throw new Error('The cloud workspace returned an invalid revision.');
   return {revision:data.revision as number};
  },
  load:()=>load(-1),
  loadIfNewer:(revision:number)=>load(revision),
  async save(vault:Vault,expectedRevision:number){
   const packed=await encodeWorkspace(vault);
   const {data,error}=await client.rpc('save_joenotes_workspace_compressed',{p_payload:packed.payload,p_content_hash:packed.content_hash,p_raw_bytes:packed.raw_bytes,p_expected_revision:expectedRevision,p_expected_user_id:userId});
   if(error){if(error.code==='40001'||error.message.includes('workspace_revision_conflict'))throw new CloudConflictError();throw readError(error);}
   if(!Number.isSafeInteger(data)||data!==expectedRevision+1)throw new Error('The cloud save returned an invalid revision.');return data as number;
  },
 };
}
