import type {Vault} from './vault';
/** Keep the Pencil callback cheap. A lifecycle flush invokes the existing synchronous
 * recovery journal before yielding, even when IndexedDB still has an active write. */
export function createIdleVaultSaver(write:(vault:Vault)=>Promise<void>,failed:(error:unknown)=>void,saved:()=>void,delay=1000,getCurrent?:()=>Vault){
 let writing=false,pending:Vault|null=null,last:Vault|null=null,timer:ReturnType<typeof setTimeout>|undefined;
 let active=Promise.resolve(),lastWrite=active;
 const clear=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined;};
 function saveNow(snapshot:Vault,requireDurable=false):Promise<void>{
  // A passive effect from an older React render can run after newer Pencil
  // commits. It must not clear or replace the final snapshot waiting for idle.
  if(getCurrent&&snapshot!==getCurrent())return requireDurable?Promise.reject(new Error('The workspace changed before it could be saved.')):active;
  clear();pending=null;if(snapshot===last)return requireDurable?lastWrite:active;
  last=snapshot;
  try{
   // Do not defer this call into a Promise: it protects the journal on pagehide.
   const result=write(snapshot);lastWrite=result;
   active=Promise.all([active,result]).then(()=>{saved();},error=>{if(last===snapshot){last=null;pending=pending??snapshot;}failed(error);});
  }catch(error){last=null;pending=snapshot;failed(error);if(requireDurable)return Promise.reject(error);}
  return requireDurable?lastWrite:active;
 }
 function flush():Promise<void>{clear();return pending?saveNow(pending):active;}
 function schedule(snapshot:Vault){if(getCurrent&&snapshot!==getCurrent())return;clear();pending=snapshot;if(!writing)timer=setTimeout(()=>{void flush();},delay);}
 return {schedule,setWriting(active:boolean){writing=active;clear();if(!active&&pending)schedule(pending);},saveNow,flush,cancelPending(){clear();pending=null;last=null;}};
}
