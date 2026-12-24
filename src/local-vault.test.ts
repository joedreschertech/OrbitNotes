import {describe,it,expect} from 'vitest';
import {createVaultCache,StaleVaultError,validateStoredVault,type VaultDatabase,type VaultRecoveryStore} from './local-vault';
import {createNote,type Vault} from './vault';

const empty:Vault={version:1,folders:[],notes:[],activeNoteId:null};
const book=createNote(empty,'Local notes',null,'note-one',100);
function memory(initial:unknown|null=null){
 let value=initial,writes=0,fail=false;
 const database:VaultDatabase={read:async()=>value,writeIfUnchanged:async(next,expected)=>{
  if(fail)throw new Error('Quota exceeded');
  if((value===null?null:JSON.stringify(value))!==expected)throw new StaleVaultError();
  value=structuredClone(next);writes+=1;
 }};
 return {database,get value(){return value;},get writes(){return writes;},external(next:unknown){value=next;},failWrites(){fail=true;},recover(){fail=false;}};
}
function journal(){let value:string|null=null;return {store:{read:()=>value,write:(next:string)=>{value=next;},clear:()=>{value=null;}} satisfies VaultRecoveryStore,get value(){return value;}};}
describe('durable local workspace cache',()=>{
 it('migrates the legacy workspace only into an empty IndexedDB and keeps legacy data',async()=>{
  const db=memory(),legacy=JSON.stringify(book),store=createVaultCache(db.database,()=>legacy);
  expect(await store.load()).toEqual(book);expect(db.value).toEqual(book);expect(db.writes).toBe(1);
  const other=createNote(empty,'Cloud notes',null,'other',200),existing=memory(other);
  expect(await createVaultCache(existing.database,()=>legacy).load()).toEqual(other);expect(existing.writes).toBe(0);
 });
 it('persists every queued edit in order and resolves only after commit',async()=>{
  const db=memory(),store=createVaultCache(db.database,()=>null);expect(await store.load()).toBeNull();
  const second={...book,notes:book.notes.map(n=>({...n,title:'Second'}))};
  await Promise.all([store.save(book),store.save(second)]);expect(db.value).toEqual(second);expect(db.writes).toBe(2);
  await store.save(second);expect(db.writes).toBe(2);
 });
 it('rejects stale window saves without replacing newer handwriting',async()=>{
  const db=memory(book),first=createVaultCache(db.database,()=>null),second=createVaultCache(db.database,()=>null);
  await first.load();await second.load();const changed={...book,notes:book.notes.map(n=>({...n,title:'Newer'}))};
  await first.save(changed);await expect(second.save(book)).rejects.toBeInstanceOf(StaleVaultError);expect(db.value).toEqual(changed);
 });
 it('preserves unreadable legacy data and rejects records normalization would silently drop',async()=>{
  const db=memory(),store=createVaultCache(db.database,()=>'{bad');await expect(store.load()).rejects.toThrow(/preserved/);
  expect(db.value).toBeNull();expect(db.writes).toBe(0);
  expect(()=>validateStoredVault({...book,notes:[...book.notes,{id:'broken'}]})).toThrow(/preserved/);
  expect(()=>validateStoredVault({version:2,notes:[],folders:[]})).toThrow(/preserved/);
 });
 it('does not cache failed writes and can retry after storage recovers',async()=>{
  const db=memory(),store=createVaultCache(db.database,()=>null);await store.load();db.failWrites();
  await expect(store.save(book)).rejects.toThrow('Quota exceeded');expect(db.writes).toBe(0);db.recover();
  await store.save(book);expect(db.value).toEqual(book);expect(db.writes).toBe(1);
 });
 it('blocks saves before successful hydration and stops corrupt IDB from being overwritten',async()=>{
  const db=memory({version:1,folders:[],notes:[{id:'invalid'}]}),store=createVaultCache(db.database,()=>null);
  await expect(store.save(book)).rejects.toThrow(/opened/);await expect(store.load()).rejects.toThrow(/preserved/);
  await expect(store.save(book)).rejects.toThrow(/opened/);expect(db.writes).toBe(0);
 });
 it('returns empty cache without inventing a workspace',async()=>{
  const db=memory(),store=createVaultCache(db.database,()=>null);expect(await store.load()).toBeNull();expect(db.writes).toBe(0);
 });
 it('recovers the latest edit after reload even when every asynchronous write was still queued',async()=>{
  const db=memory(book),recovery=journal(),blocked:VaultDatabase={read:db.database.read,writeIfUnchanged:()=>new Promise(()=>{})};
  const old=createVaultCache(blocked,()=>null,recovery.store);await old.load();
  void old.save({...book,notes:book.notes.map(n=>({...n,title:'Typed words'}))});
  const final={...book,notes:book.notes.map(n=>({...n,title:'Fraction saved',content:{type:'doc',content:[{type:'paragraph',content:[{type:'equation',attrs:{latex:'\\frac{1}{2}',display:false}}]}]}}))};
  void old.save(final);
  const reopened=createVaultCache(db.database,()=>null,recovery.store);expect(await reopened.load()).toEqual(final);expect(db.value).toEqual(final);expect(recovery.value).toBeNull();
 });
 it('keeps recovery sparse when an unchanged image makes a workspace larger than localStorage',async()=>{
  const image='data:image/png;base64,'+'A'.repeat(2000000),large={...book,notes:[...book.notes,...Array.from({length:4},(_,i)=>({...book.notes[0],id:`image-${i}`,content:{type:'doc',content:[{type:'image',attrs:{src:image}}]}}))]};
  const db=memory(large),recovery=journal(),blocked:VaultDatabase={read:db.database.read,writeIfUnchanged:()=>new Promise(()=>{})};
  const cache=createVaultCache(blocked,()=>null,recovery.store);await cache.load();void cache.save({...large,notes:large.notes.map((n,i)=>i===0?{...n,title:'Small edit'}:n)});
  expect(recovery.value!.length).toBeLessThan(2000);
 });
 it('does not replay a stale journal over changes committed by another window',async()=>{
  const db=memory(book),recovery=journal(),blocked:VaultDatabase={read:db.database.read,writeIfUnchanged:()=>new Promise(()=>{})};
  const old=createVaultCache(blocked,()=>null,recovery.store);await old.load();void old.save({...book,notes:book.notes.map(n=>({...n,title:'Stale pending'}))});
  const external={...book,notes:book.notes.map(n=>({...n,title:'Newer external'}))};db.external(external);
  await expect(createVaultCache(db.database,()=>null,recovery.store).load()).rejects.toBeInstanceOf(StaleVaultError);expect(db.value).toEqual(external);
 });
 it('replays only the remaining chain when a first transaction committed before reload',async()=>{
  const db=memory(book),recovery=journal(),first={...book,notes:book.notes.map(n=>({...n,title:'First committed edit'}))},latest={...first,notes:first.notes.map(n=>({...n,title:'Last pending edit'}))};
  const delayed:VaultDatabase={read:db.database.read,writeIfUnchanged:async(value,expected)=>{await db.database.writeIfUnchanged(value,expected);await new Promise(()=>{});}};
  const old=createVaultCache(delayed,()=>null,recovery.store);await old.load();void old.save(first);void old.save(latest);await new Promise(resolve=>setTimeout(resolve,0));
  expect(db.value).toEqual(first);expect(await createVaultCache(db.database,()=>null,recovery.store).load()).toEqual(latest);expect(recovery.value).toBeNull();
 });
 it('preserves original data when a journal has been damaged',async()=>{
  const db=memory(book),recovery=journal(),blocked:VaultDatabase={read:db.database.read,writeIfUnchanged:()=>new Promise(()=>{})};
  const old=createVaultCache(blocked,()=>null,recovery.store);await old.load();void old.save({...book,notes:book.notes.map(n=>({...n,title:'Pending title'}))});
  const changed=JSON.parse(recovery.value!);changed.steps[0].patch[0].value='tampered';recovery.store.write(JSON.stringify(changed));
  await expect(createVaultCache(db.database,()=>null,recovery.store).load()).rejects.toThrow(/damaged|preserved/);expect(db.value).toEqual(book);
 });
 it('rejects a recovery quota failure before claiming or queuing a successful save',async()=>{
  const db=memory(book),recovery:VaultRecoveryStore={read:()=>null,write:()=>{throw new Error('Storage quota');},clear:()=>{}};
  const cache=createVaultCache(db.database,()=>null,recovery);await cache.load();
  await expect(cache.save({...book,activeNoteId:null})).rejects.toThrow(/recovery|quota/i);expect(db.writes).toBe(0);
 });
 it('removes failed work from the recovery journal instead of resurrecting it on reload',async()=>{
  const db=memory(book),recovery=journal(),cache=createVaultCache(db.database,()=>null,recovery.store);await cache.load();db.failWrites();
  await expect(cache.save({...book,notes:book.notes.map(n=>({...n,title:'Rejected restore'}))},{discardRecoveryOnFailure:true})).rejects.toThrow();expect(recovery.value).toBeNull();db.recover();expect(await createVaultCache(db.database,()=>null,recovery.store).load()).toEqual(book);
 });
 it('retains failed ordinary user edits so they can recover after a storage interruption',async()=>{
  const db=memory(book),recovery=journal(),cache=createVaultCache(db.database,()=>null,recovery.store);await cache.load();db.failWrites();
  const latest={...book,notes:book.notes.map(n=>({...n,title:'Recover my handwriting'}))};await expect(cache.save(latest)).rejects.toThrow();expect(recovery.value).not.toBeNull();db.recover();
  expect(await createVaultCache(db.database,()=>null,recovery.store).load()).toEqual(latest);
 });
 it('allows a new large image import to commit directly in IDB without filling a tiny recovery quota',async()=>{
  const image='data:image/png;base64,'+'A'.repeat(2000000),large={...book,notes:book.notes.map(n=>({...n,content:{type:'doc',content:[{type:'image',attrs:{src:image}}]}}))};
  const db=memory(book),recovery:VaultRecoveryStore={read:()=>null,write:()=>{throw new Error('Tiny localStorage quota');},clear:()=>{}};
  const cache=createVaultCache(db.database,()=>null,recovery);await cache.load();await cache.save(large,{discardRecoveryOnFailure:true});expect(db.value).toEqual(large);expect(cache.hasUnprotectedChanges()).toBe(false);
 });
 it('recovers legitimate workspaces with different object property insertion order',async()=>{
  const reordered={version:1,activeNoteId:book.activeNoteId,folders:[],notes:book.notes},db=memory(reordered),recovery=journal(),blocked:VaultDatabase={read:db.database.read,writeIfUnchanged:()=>new Promise(()=>{})};
  const old=createVaultCache(blocked,()=>null,recovery.store);await old.load();const latest={...book,notes:book.notes.map(n=>({...n,title:'Reordered source survives'}))};void old.save(latest);
  expect(await createVaultCache(db.database,()=>null,recovery.store).load()).toEqual(latest);
 });
 it('retains earlier journaled ink when a later large import has not committed',async()=>{
  const db=memory(book),recovery=journal(),blocked:VaultDatabase={read:db.database.read,writeIfUnchanged:()=>new Promise(()=>{})};
  const old=createVaultCache(blocked,()=>null,recovery.store);await old.load();const written={...book,notes:book.notes.map(n=>({...n,title:'Earlier handwriting'}))};void old.save(written);
  const image='data:image/png;base64,'+'A'.repeat(2000000),large={...written,notes:written.notes.map(n=>({...n,content:{type:'doc',content:[{type:'image',attrs:{src:image}}]}}))};void old.save(large);
  expect(recovery.value!.length).toBeLessThan(2000);expect(old.hasUnprotectedChanges()).toBe(true);
  expect(await createVaultCache(db.database,()=>null,recovery.store).load()).toEqual(written);
 });
});
