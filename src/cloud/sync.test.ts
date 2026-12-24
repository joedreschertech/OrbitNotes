import {describe,it,expect,vi} from 'vitest';
import type {Vault} from '../vault';
import {WorkspaceSync,CloudConflictError,CloudTimeoutError} from './sync';
const vault=(title:string)=>({version:1 as const,folders:[],notes:[{id:'n',title,folderId:null,content:{type:'doc',content:[{type:'paragraph'}]},createdAt:1,updatedAt:1}],activeNoteId:'n'});
describe('serialized cloud writes',()=>{
 it('does not upload the active immutable snapshot again during repeated flushes',async()=>{
  let release!:(n:number)=>void;const snapshot=vault('same ink');
  const save=vi.fn().mockImplementationOnce(()=>new Promise<number>(r=>{release=r;})).mockResolvedValue(10);
  const sync=new WorkspaceSync({save},8);sync.enqueue(snapshot);const running=sync.flush();
  sync.enqueue(snapshot);expect(sync.flush()).toBe(running);sync.enqueue(snapshot);expect(sync.flush()).toBe(running);
  release(9);await running;
  expect(save).toHaveBeenCalledTimes(1);expect(sync.revision).toBe(9);expect(sync.isDirty).toBe(false);
 });
 it('keeps the newest distinct queued snapshot when an active snapshot is enqueued again',async()=>{
  let release!:(n:number)=>void;const first=vault('first'),latest=vault('latest');
  const save=vi.fn().mockImplementationOnce(()=>new Promise<number>(r=>{release=r;})).mockResolvedValue(10);
  const sync=new WorkspaceSync({save},8);sync.enqueue(first);const running=sync.flush();
  sync.enqueue(vault('intermediate'));sync.enqueue(latest);sync.enqueue(first);release(9);await running;
  expect(save).toHaveBeenCalledTimes(2);expect(save).toHaveBeenLastCalledWith(latest,9);expect(sync.isDirty).toBe(false);
 });
 it('retains an active snapshot for retry after duplicate enqueue and failure',async()=>{
  let reject!:(error:Error)=>void;const snapshot=vault('unsaved ink');
  const save=vi.fn().mockImplementationOnce(()=>new Promise<number>((_resolve,no)=>{reject=no;})).mockResolvedValue(9);
  const sync=new WorkspaceSync({save},8);sync.enqueue(snapshot);const running=sync.flush();sync.enqueue(snapshot);
  reject(new CloudTimeoutError());await expect(running).rejects.toBeInstanceOf(CloudTimeoutError);
  expect(sync.isDirty).toBe(true);expect(sync.revision).toBe(8);await sync.flush();
  expect(save).toHaveBeenCalledTimes(2);expect(save).toHaveBeenLastCalledWith(snapshot,8);expect(sync.isDirty).toBe(false);
 });
 it('retries the uncertain active save before the latest distinct queued edit',async()=>{
  let reject!:(error:Error)=>void;const first=vault('first'),latest=vault('latest');
  const save=vi.fn().mockImplementationOnce(()=>new Promise<number>((_resolve,no)=>{reject=no;})).mockImplementation(async(_snapshot,revision)=>revision+1);
  const sync=new WorkspaceSync({save},8);sync.enqueue(first);const running=sync.flush();
  sync.enqueue(latest);sync.enqueue(first);reject(new CloudTimeoutError());await expect(running).rejects.toBeInstanceOf(CloudTimeoutError);await sync.flush();
  expect(save).toHaveBeenCalledTimes(3);expect(save.mock.calls[1]).toEqual([first,8]);expect(save).toHaveBeenLastCalledWith(latest,9);expect(sync.isDirty).toBe(false);
 });
 it('reconciles a committed save with a lost response before uploading newer edits',async()=>{
  const first=vault('committed ink'),latest=vault('newer ink');let serverRevision=5,serverSnapshot:Vault|null=null,lostResponse=false;
  const saved=vi.fn(),save=vi.fn(async(snapshot:Vault,expectedRevision:number)=>{
   if(serverRevision===expectedRevision){
    serverSnapshot=snapshot;serverRevision+=1;
    if(!lostResponse){lostResponse=true;throw new Error('Response lost after commit');}
    return serverRevision;
   }
   if(serverRevision===expectedRevision+1&&serverSnapshot===snapshot)return serverRevision;
   throw new CloudConflictError();
  });
  const sync=new WorkspaceSync({save},5,saved);sync.enqueue(first);const running=sync.flush();sync.enqueue(latest);
  await expect(running).rejects.toThrow('Response lost after commit');expect(sync.isDirty).toBe(true);expect(sync.revision).toBe(5);
  // Repeated UI retries must not replace either the uncertain save or newer ink.
  sync.enqueue(first);await sync.flush();
  expect(save.mock.calls).toEqual([[first,5],[first,5],[latest,6]]);expect(saved.mock.calls).toEqual([[first,6],[latest,7]]);
  expect(serverSnapshot).toBe(latest);expect(sync.revision).toBe(7);expect(sync.isDirty).toBe(false);
 });
 it('coalesces changes during a save and advances the expected revision',async()=>{
  let release!:(n:number)=>void;const save=vi.fn().mockImplementationOnce(()=>new Promise<number>(r=>{release=r;})).mockResolvedValue(9);
  const sync=new WorkspaceSync({save},8);sync.enqueue(vault('first'));const running=sync.flush();
  sync.enqueue(vault('second'));sync.enqueue(vault('latest'));release(9);await running;
  expect(save).toHaveBeenCalledTimes(2);expect(save.mock.calls[0][1]).toBe(8);expect(save.mock.calls[1]).toEqual([vault('latest'),9]);expect(sync.isDirty).toBe(false);
 });
 it('retains unsaved handwriting on an offline failure and retries it',async()=>{
  const save=vi.fn().mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(3),sync=new WorkspaceSync({save},2);
  sync.enqueue(vault('ink'));await expect(sync.flush()).rejects.toThrow('Offline');expect(sync.isDirty).toBe(true);
  await sync.flush();expect(save).toHaveBeenLastCalledWith(vault('ink'),2);expect(sync.isDirty).toBe(false);
 });
 it('blocks retries after a revision conflict until a new baseline is explicitly selected',async()=>{
  const save=vi.fn().mockRejectedValue(new CloudConflictError()),sync=new WorkspaceSync({save},4);
  sync.enqueue(vault('local'));await expect(sync.flush()).rejects.toThrow(/another device/);await expect(sync.flush()).rejects.toThrow(/another device/);expect(save).toHaveBeenCalledTimes(1);expect(sync.isDirty).toBe(true);
 });
 it('never runs simultaneous writers and abandons queued work when disposed',async()=>{
  let release!:(n:number)=>void;const save=vi.fn(()=>new Promise<number>(r=>{release=r;})),sync=new WorkspaceSync({save},0);
  sync.enqueue(vault('one'));const first=sync.flush(),second=sync.flush();sync.enqueue(vault('two'));sync.dispose();release(1);await Promise.all([first,second]);expect(save).toHaveBeenCalledTimes(1);
 });
 it('retains the latest complete notebook while retrying an uncertain earlier timeout',async()=>{
  let reject!:(error:Error)=>void;
  const save=vi.fn().mockImplementationOnce(()=>new Promise<number>((_resolve,no)=>{reject=no;})).mockImplementation(async(_snapshot,revision)=>revision+1);
  const first=vault('older ink'),sync=new WorkspaceSync({save},5);sync.enqueue(first);const running=sync.flush();
  const latest={...vault('latest pages'),notes:[...vault('latest pages').notes,{...vault('offscreen ink').notes[0],id:'other-page-note'}]};
  sync.enqueue(latest);reject(new CloudTimeoutError());await expect(running).rejects.toBeInstanceOf(CloudTimeoutError);expect(sync.isDirty).toBe(true);
  await sync.flush();expect(save.mock.calls[1]).toEqual([first,5]);expect(save).toHaveBeenLastCalledWith(latest,6);expect(sync.revision).toBe(7);expect(sync.isDirty).toBe(false);
 });
});
