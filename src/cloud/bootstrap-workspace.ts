import type {RemoteWorkspace} from './config';
export type WorkspaceBinding={revision:number;digest:string};
type BootstrapChoice={remote:RemoteWorkspace|null;owner:string|null;userId:string;remembered:WorkspaceBinding|null;localDigest:string};
/** A remembered binding alone is not proof that the displayed notes belong to
 * that account: another account may have replaced this device's workspace. */
export function planCloudWorkspace({remote,owner,userId,remembered,localDigest}:BootstrapChoice):'cloud'|'resume'|'initialize-local'|'initialize-empty'{
 if(!remote)return owner&&owner!==userId?'initialize-empty':'initialize-local';
 if(remembered&&owner===userId&&remembered.revision===remote.revision&&localDigest)return'resume';
 return'cloud';
}

/** Older releases only saved per-account bindings. Be conservative when a new
 * empty account is opened: those notes must never be copied from a prior account. */
export function readWorkspaceOwner(storage:Pick<Storage,'getItem'|'key'|'length'>,hostname:string,userId:string):string|null{
 const explicit=storage.getItem(`joenotes.cloud-workspace-owner.${hostname}`);
 if(explicit)return explicit;
 const prefix=`joenotes.cloud-binding.${hostname}.`;
 for(let index=0;index<storage.length;index++){
  const key=storage.key(index);if(!key?.startsWith(prefix))continue;
  const id=key.slice(prefix.length);if(!id||id===userId)continue;
  try{const value=JSON.parse(storage.getItem(key)||'null');if(value&&Number.isSafeInteger(value.revision)&&value.revision>0&&typeof value.digest==='string'&&/^[a-f0-9]{64}$/.test(value.digest))return id;}catch{/* Ignore malformed old preferences. */}
 }
 return null;
}
