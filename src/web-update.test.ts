import {describe,it,expect,vi} from 'vitest';
import {applyWebUpdate,isNewRelease,waitForWorkerActivation} from './web-update';

describe('safe web updates',()=>{
 it('detects new builds even when their version label is unchanged',()=>{
  expect(isNewRelease({version:'1.21.0',build:'new'},{version:'1.21.0',build:'old'})).toBe(true);
  expect(isNewRelease({version:'1.21.0',build:'old'},{version:'1.21.0',build:'old'})).toBe(false);
  expect(isNewRelease({version:'bad',build:'new'},{version:'1.21.0',build:'old'})).toBe(false);
 });
 it('waits for the durable save before activating or reloading',async()=>{
  const calls:string[]=[];let finish!:()=>void;
  const saving=new Promise<void>(resolve=>{finish=resolve;});
  const task=applyWebUpdate({isWriting:()=>false,save:()=>saving,activate:async()=>{calls.push('activate');},reload:()=>{calls.push('reload');}});
  expect(calls).toEqual([]);finish();await task;expect(calls).toEqual(['activate','reload']);
 });
 it('keeps the current window and worker when a save fails',async()=>{
  const activate=vi.fn(),reload=vi.fn();await expect(applyWebUpdate({isWriting:()=>false,save:async()=>{throw Error('Disk full');},activate,reload})).rejects.toThrow('Disk full');expect(activate).not.toHaveBeenCalled();expect(reload).not.toHaveBeenCalled();
 });
 it('does not interrupt a stroke or activate if writing resumes during the save',async()=>{
  const save=vi.fn(),activate=vi.fn(),reload=vi.fn();await expect(applyWebUpdate({isWriting:()=>true,save,activate,reload})).rejects.toThrow('Finish writing');expect(save).not.toHaveBeenCalled();
  let writing=false;await expect(applyWebUpdate({isWriting:()=>writing,save:async()=>{writing=true;},activate,reload})).rejects.toThrow('Finish writing');expect(activate).not.toHaveBeenCalled();expect(reload).not.toHaveBeenCalled();
 });
 it('waits for controller activation instead of reloading into the old worker',async()=>{
  const events=new EventTarget();const worker={postMessage:vi.fn(()=>queueMicrotask(()=>events.dispatchEvent(new Event('controllerchange'))))};
  await waitForWorkerActivation(worker,events);expect(worker.postMessage).toHaveBeenCalledWith({type:'JOENOTES_ACTIVATE_UPDATE'});
 });
 it('does not reload if the update worker fails to activate',async()=>{
  vi.useFakeTimers();const task=waitForWorkerActivation({postMessage:vi.fn()},new EventTarget(),20);const rejected=expect(task).rejects.toThrow('could not activate');await vi.advanceTimersByTimeAsync(21);await rejected;vi.useRealTimers();
 });
});
