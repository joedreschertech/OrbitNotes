import type {Vault} from '../vault';
import {validateStoredVault} from '../local-vault';
export type CloudConfig={url:string;publishableKey:string};
export type RemoteWorkspace={vault:Vault;revision:number};
const CONFIG_KEY='joenotes.supabase.public-config.v1';
export function validateCloudConfig(value:unknown):CloudConfig{
 if(!value||typeof value!=='object')throw new Error('Enter your Supabase project URL and public key.');
 const raw=value as Record<string,unknown>;
 const url=new URL(String(raw.url||''));
 if(url.protocol!=='https:'||!/^[-a-z0-9]+\.supabase\.(co|in)$/.test(url.hostname)||url.pathname!=='/'||url.search||url.hash||url.username||url.password||url.port)throw new Error('Use the HTTPS URL of your Supabase project.');
 const key=String(raw.publishableKey||'').trim();let isPublic=/^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
 if(!isPublic&&key.split('.').length===3){
  try{const part=key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');isPublic=JSON.parse(atob(part)).role==='anon';}catch{isPublic=false;}
 }
 if(!isPublic)throw new Error('Use a publishable or legacy anon public key, never a secret or service-role key.');
 return {url:url.origin,publishableKey:key};
}
export function readCloudConfig():CloudConfig|null{
 try{
  const web=typeof window!=='undefined'&&!window.joeDesktop;
  if(web&&sessionStorage.getItem('orbit.local.session'))return null;
  const env=import.meta.env,configured=env.VITE_SUPABASE_URL&&env.VITE_SUPABASE_PUBLISHABLE_KEY
   ? validateCloudConfig({url:env.VITE_SUPABASE_URL,publishableKey:env.VITE_SUPABASE_PUBLISHABLE_KEY}) : null;
  // A hosted production sign-in sends credentials to its configured identity
  // provider, never a stale per-browser project preference.
  if(web&&env.PROD&&configured)return configured;
  const raw=localStorage.getItem(CONFIG_KEY);
  if(raw&&!raw.includes("nedopuaaopnuksodprsq.supabase.co"))return validateCloudConfig(JSON.parse(raw));
  return configured;
 }catch{return null;}
}
export function storeCloudConfig(value:CloudConfig){const config=validateCloudConfig(value);localStorage.setItem(CONFIG_KEY,JSON.stringify(config));return config;}
export function parseRemoteWorkspace(value:unknown):RemoteWorkspace{
 if(!value||typeof value!=='object')throw new Error('The cloud workspace has an invalid format.');
 const row=value as Record<string,unknown>,raw=row.vault as Record<string,unknown>;
 if(!Number.isSafeInteger(row.revision)||(row.revision as number)<1||!raw||raw.version!==1||!Array.isArray(raw.notes)||!Array.isArray(raw.folders))throw new Error('The cloud workspace has an invalid format.');
 const vault=validateStoredVault(raw);
 return {vault,revision:row.revision as number};
}
/** Validation reconstructs objects and Postgres JSONB reorders keys. Neither is
 * an edit: only saved values and array order should dirty the cloud baseline. */
export const vaultFingerprint=(vault:Vault)=>JSON.stringify(vault,(_key,value:unknown)=>{
 if(!value||typeof value!=='object'||Array.isArray(value))return value;
 return Object.fromEntries(Object.keys(value).sort().map(key=>[key,(value as Record<string,unknown>)[key]]));
});
