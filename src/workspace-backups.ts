import {accountKey} from './cloud/browser-account';
import type {Vault} from './vault';
export type WorkspaceBackup={id:string;createdAt:number;vault:Vault};
const database='joenotes-workspace-backups';
async function open(){
 return new Promise<IDBDatabase>((resolve,reject)=>{
  const request=indexedDB.open(accountKey(database),1);
  request.onupgradeneeded=()=>request.result.createObjectStore('backups',{keyPath:'id'});
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(new Error('A recovery copy could not be saved. Your current workspace was kept.'));
 });
}
export async function backupWorkspace(vault:Vault){
 const raw=JSON.stringify(vault),hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
 const id=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
 const db=await open();
 try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction('backups','readwrite'),store=tx.objectStore('backups');
  store.put({id,createdAt:Date.now(),vault:structuredClone(vault)} satisfies WorkspaceBackup);
  tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error('A recovery copy could not be saved. Your current workspace was kept.'));
 });}finally{db.close();}
}
export async function listWorkspaceBackups():Promise<WorkspaceBackup[]>{
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('backups'),request=tx.objectStore('backups').getAll();
  request.onsuccess=()=>resolve((request.result as WorkspaceBackup[]).sort((a,b)=>b.createdAt-a.createdAt));
  request.onerror=()=>reject(new Error('Recovery copies could not be opened.'));
 });}finally{db.close();}
}
