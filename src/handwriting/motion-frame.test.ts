import {describe,it,expect,vi} from 'vitest';
import {createMotionFrame} from './motion-frame';
describe('direct touch motion scheduling',()=>{
 function fixture(){let id=0;const frames=new Map<number,()=>void>();const motion=createMotionFrame(callback=>{frames.set(++id,callback);return id;},handle=>{frames.delete(handle);});const paint=()=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback());};return{motion,frames,paint};}
 it('applies the latest pointer position once per animation frame',()=>{const h=fixture(),apply=vi.fn();for(let i=0;i<20;i++)h.motion.schedule(()=>apply(i));expect(h.frames.size).toBe(1);h.paint();expect(apply).toHaveBeenCalledExactlyOnceWith(19);});
 it('flushes the final position on lift without leaving a late duplicate frame',()=>{const h=fixture(),apply=vi.fn();h.motion.schedule(apply);h.motion.flush();h.paint();expect(apply).toHaveBeenCalledTimes(1);expect(h.frames.size).toBe(0);});
 it('cancels pending scrolling as soon as writing or lifecycle interruption begins',()=>{const h=fixture(),apply=vi.fn();h.motion.schedule(apply);h.motion.cancel();h.paint();expect(apply).not.toHaveBeenCalled();});
});
