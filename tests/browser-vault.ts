import type {Page} from '@playwright/test';
import type {Vault} from '../src/vault';

export function readBrowserVault(page:Page):Promise<Vault>{
 return page.evaluate(()=>new Promise<Vault>((resolve,reject)=>{
  const open=indexedDB.open('joenotes-vault',1);
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
   const db=open.result,transaction=db.transaction('vault'),request=transaction.objectStore('vault').get('current');
   transaction.oncomplete=()=>{db.close();request.result?resolve(request.result):reject(new Error('No saved browser workspace.'));};
   transaction.onerror=()=>{db.close();reject(transaction.error);};
  };
 }));
}

/** Replace a fixture only immediately before reloading the page. */
export function writeBrowserVault(page:Page,vault:Vault):Promise<void>{
 return page.evaluate(value=>new Promise<void>((resolve,reject)=>{
  const open=indexedDB.open('joenotes-vault',1);
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
   const db=open.result,transaction=db.transaction('vault','readwrite');
   transaction.objectStore('vault').put(value,'current');
   transaction.oncomplete=()=>{db.close();resolve();};
   transaction.onerror=()=>{db.close();reject(transaction.error);};
  };
 }),vault);
}
