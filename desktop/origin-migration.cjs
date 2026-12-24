'use strict';
const {pathToFileURL}=require('node:url');
// The previous renderer uses file:// storage. Serve a script-free document at
// its exact URL while reading it, so no old application code can run or write.
async function readPreviousOrigin({WebContentsView,protocol,entry}){
 protocol.handle('file',()=>new Response('<!doctype html><title>Opening OrbitNotes</title>',{headers:{'Content-Type':'text/html'}}));
 const reader=new WebContentsView({webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true}});
 try{
  await reader.webContents.loadURL(pathToFileURL(entry).href);
  const snapshot=await reader.webContents.executeJavaScript(`(async()=>{
   const local={...localStorage};
   const databases=[];
   for(const description of await indexedDB.databases()){
    if(!['joenotes-vault','joenotes-workspace-backups'].includes(description.name))continue;
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(description.name);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    try{
     const stores=[];
     for(const name of db.objectStoreNames){
      const tx=db.transaction(name,'readonly'),store=tx.objectStore(name);
      const read=request=>new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
      const [keys,values]=await Promise.all([read(store.getAllKeys()),read(store.getAll())]);
      const indexes=Array.from(store.indexNames,key=>{const i=store.index(key);return {name:key,keyPath:i.keyPath,unique:i.unique,multiEntry:i.multiEntry};});
      stores.push({name,keyPath:store.keyPath,autoIncrement:store.autoIncrement,indexes,keys,values});
     }
     databases.push({name:description.name,version:db.version,stores});
    }finally{db.close();}
   }
   return JSON.stringify({local,databases});
  })()`);
  return {snapshot,release:()=>reader.webContents.close()};
 }catch(error){reader.webContents.close();throw error;}
 finally{protocol.unhandle('file');}
}
function migrationScript(entryScript){
 return `const snapshot=await window.joeDesktop.migrateOrigin();
const marker='joenotes.origin-migration.v1';
try{
 if(!localStorage.getItem(marker)){
  for(const [key,value] of Object.entries(snapshot.local))if(localStorage.getItem(key)===null)localStorage.setItem(key,value);
  for(const record of snapshot.databases){
   const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open(record.name,record.version);
    request.onupgradeneeded=()=>{for(const store of record.stores){
     if(request.result.objectStoreNames.contains(store.name))continue;
     const target=request.result.createObjectStore(store.name,{keyPath:store.keyPath,autoIncrement:store.autoIncrement});
     for(const index of store.indexes)target.createIndex(index.name,index.keyPath,{unique:index.unique,multiEntry:index.multiEntry});
    }};
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
   });
   try{for(const store of record.stores)await new Promise((resolve,reject)=>{
    const tx=db.transaction(store.name,'readwrite'),target=tx.objectStore(store.name);
    store.values.forEach((value,index)=>store.keyPath===null?target.put(value,store.keys[index]):target.put(value));
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(tx.error);
   });}finally{db.close();}
  }
  localStorage.setItem(marker,'complete');
 }
 await window.joeDesktop.completeOriginMigration();
 await import(${JSON.stringify(entryScript)});
}catch(error){
 const message=document.createElement('p');message.setAttribute('role','alert');
 message.textContent='Your saved OrbitNotes settings could not be opened. Close OrbitNotes and reopen it to retry. Your previous storage is preserved.';
 document.body.append(message);console.error('OrbitNotes origin migration failed',error?.name);
}`;
}
module.exports={readPreviousOrigin,migrationScript};
