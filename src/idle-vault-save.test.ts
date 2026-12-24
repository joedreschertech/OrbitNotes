import {afterEach,expect,it,vi} from 'vitest';
import {createIdleVaultSaver} from './idle-vault-save';
import {seed} from './seed';
afterEach(()=>vi.useRealTimers());
it('a stale render effect cannot overwrite the queued final letters or clear their idle save',async()=>{
 vi.useFakeTimers();const write=vi.fn().mockResolvedValue(undefined);
 const rendered={...seed,activeNoteId:'495-strokes'},latest={...seed,activeNoteId:'500-strokes'};
 let canonical=rendered;
 const saver=createIdleVaultSaver(write,vi.fn(),vi.fn(),1000,()=>canonical);
 canonical=latest;saver.schedule(latest);
 // React may flush an older render's passive effect after synchronous ink commits.
 await saver.saveNow(rendered);expect(write).not.toHaveBeenCalled();
 await vi.advanceTimersByTimeAsync(1000);expect(write).toHaveBeenCalledExactlyOnceWith(latest);
});
it('stale scheduling cannot replace a newer canonical snapshot',async()=>{
 vi.useFakeTimers();const write=vi.fn().mockResolvedValue(undefined),latest={...seed,activeNoteId:'latest'};
 const saver=createIdleVaultSaver(write,vi.fn(),vi.fn(),1000,()=>latest);
 saver.schedule(latest);saver.schedule(seed);await saver.flush();
 expect(write).toHaveBeenCalledExactlyOnceWith(latest);
});
it('coalesces fast handwriting without traversing or writing a vault until idle',async()=>{
 vi.useFakeTimers();const write=vi.fn().mockResolvedValue(undefined),saver=createIdleVaultSaver(write,vi.fn(),vi.fn());
 const first={...seed,activeNoteId:'first'},last={...seed,activeNoteId:'last'};
 saver.schedule(first);await vi.advanceTimersByTimeAsync(700);saver.schedule(last);await vi.advanceTimersByTimeAsync(999);expect(write).not.toHaveBeenCalled();
 await vi.advanceTimersByTimeAsync(1);expect(write).toHaveBeenCalledExactlyOnceWith(last);
});
it('flush synchronously starts protecting the final snapshot before a page closes',async()=>{
 vi.useFakeTimers();const write=vi.fn().mockResolvedValue(undefined),saver=createIdleVaultSaver(write,vi.fn(),vi.fn());
 saver.schedule(seed);const flushed=saver.flush();expect(write).toHaveBeenCalledExactlyOnceWith(seed);await flushed;
 await vi.runAllTimersAsync();expect(write).toHaveBeenCalledTimes(1);
});
it('an immediate newer save cancels an old notebook snapshot',async()=>{
 vi.useFakeTimers();const write=vi.fn().mockResolvedValue(undefined),saver=createIdleVaultSaver(write,vi.fn(),vi.fn());
 saver.schedule(seed);const replacement={...seed,activeNoteId:null};await saver.saveNow(replacement);await vi.runAllTimersAsync();expect(write).toHaveBeenCalledExactlyOnceWith(replacement);
});
it('reports a failure and retries the latest snapshot on lifecycle flush',async()=>{
 vi.useFakeTimers();const error=new Error('disk full'),write=vi.fn().mockRejectedValueOnce(error).mockResolvedValue(undefined),failed=vi.fn(),saved=vi.fn();
 const saver=createIdleVaultSaver(write,failed,saved);saver.schedule(seed);await vi.advanceTimersByTimeAsync(1000);expect(failed).toHaveBeenCalledWith(error);await saver.flush();expect(write).toHaveBeenCalledTimes(2);expect(saved).toHaveBeenCalledTimes(1);
});
it('drains an active write before a workspace replacement can proceed',async()=>{
 vi.useFakeTimers();let finish!:()=>void;const write=vi.fn(()=>new Promise<void>(resolve=>{finish=resolve;})),saver=createIdleVaultSaver(write,vi.fn(),vi.fn());
 saver.schedule(seed);await vi.advanceTimersByTimeAsync(1000);let drained=false;const flush=saver.flush().then(()=>{drained=true;});await Promise.resolve();expect(drained).toBe(false);finish();await flush;expect(drained).toBe(true);
});
it('never replaces a newer pending notebook when an older in-flight save fails',async()=>{
 vi.useFakeTimers();let reject!:(cause:Error)=>void;const write=vi.fn().mockImplementationOnce(()=>new Promise<void>((_resolve,rejectPromise)=>{reject=rejectPromise;})).mockResolvedValue(undefined);
 const saver=createIdleVaultSaver(write,vi.fn(),vi.fn());saver.schedule(seed);await vi.advanceTimersByTimeAsync(1000);
 const newer={...seed,activeNoteId:'newer'};saver.schedule(newer);reject(new Error('temporary database failure'));await Promise.resolve();await Promise.resolve();await saver.flush();
 expect(write).toHaveBeenLastCalledWith(newer);
});
it('pauses full local work for a held Pencil and starts idle time at release',async()=>{
 vi.useFakeTimers();const write=vi.fn().mockResolvedValue(undefined),saver=createIdleVaultSaver(write,vi.fn(),vi.fn());
 saver.schedule(seed);await vi.advanceTimersByTimeAsync(900);saver.setWriting(true);await vi.advanceTimersByTimeAsync(20000);expect(write).not.toHaveBeenCalled();
 saver.setWriting(false);await vi.advanceTimersByTimeAsync(999);expect(write).not.toHaveBeenCalled();await vi.advanceTimersByTimeAsync(1);expect(write).toHaveBeenCalledOnce();
});
it('keeps synchronous recovery failures retryable and avoids duplicate successful writes',async()=>{
 vi.useFakeTimers();const error=new Error('quota'),write=vi.fn().mockImplementationOnce(()=>{throw error;}).mockResolvedValue(undefined),failed=vi.fn();
 const saver=createIdleVaultSaver(write,failed,vi.fn());await saver.saveNow(seed);expect(failed).toHaveBeenCalledWith(error);await saver.flush();await saver.saveNow(seed);expect(write).toHaveBeenCalledTimes(2);
});
it('explicit workspace replacement clears scheduled old snapshots',async()=>{
 vi.useFakeTimers();const write=vi.fn().mockResolvedValue(undefined),saver=createIdleVaultSaver(write,vi.fn(),vi.fn());saver.schedule(seed);saver.cancelPending();await vi.runAllTimersAsync();await saver.flush();expect(write).not.toHaveBeenCalled();
});

it('continuous typing coalesces workspace writes and a lifecycle flush saves final text immediately',async()=>{
 vi.useFakeTimers();const write=vi.fn().mockResolvedValue(undefined);let current=seed;
 const saver=createIdleVaultSaver(write,vi.fn(),vi.fn(),1000,()=>current);
 for(let i=0;i<60;i++){current={...seed,activeNoteId:`typed-${i}`};saver.schedule(current);await vi.advanceTimersByTimeAsync(30);}
 expect(write).not.toHaveBeenCalled();await saver.flush();expect(write).toHaveBeenCalledExactlyOnceWith(current);await vi.advanceTimersByTimeAsync(2000);expect(write).toHaveBeenCalledTimes(1);
});
