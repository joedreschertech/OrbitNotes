import {afterEach,expect,it,vi} from 'vitest';
import {createThumbnailPainter} from './thumbnail-painter';
afterEach(()=>vi.useRealTimers());
it('paints the opening page immediately and coalesces writing until idle',async()=>{
 vi.useFakeTimers();const paint=vi.fn(),painter=createThumbnailPainter(paint);
 const first={strokes:0},second={strokes:1},third={strokes:2};
 painter.schedule(first);expect(paint).toHaveBeenCalledExactlyOnceWith(first);
 painter.schedule(second);await vi.advanceTimersByTimeAsync(400);painter.schedule(third);
 await vi.advanceTimersByTimeAsync(499);expect(paint).toHaveBeenCalledTimes(1);
 await vi.advanceTimersByTimeAsync(1);expect(paint).toHaveBeenLastCalledWith(third);expect(paint).toHaveBeenCalledTimes(2);
});
it('does not redraw unchanged page identities or a canceled pending edit',async()=>{
 vi.useFakeTimers();const paint=vi.fn(),painter=createThumbnailPainter(paint),first={strokes:0};
 painter.schedule(first);painter.schedule(first);await vi.runAllTimersAsync();expect(paint).toHaveBeenCalledTimes(1);
 painter.schedule({strokes:1});painter.schedule(first);await vi.runAllTimersAsync();expect(paint).toHaveBeenCalledTimes(1);
});
it('never paints after unmount and a fresh mount paints immediately',async()=>{
 vi.useFakeTimers();const paint=vi.fn(),painter=createThumbnailPainter(paint);
 painter.schedule('opening');painter.schedule('pending');painter.dispose();await vi.runAllTimersAsync();painter.schedule('late');expect(paint).toHaveBeenCalledTimes(1);
 createThumbnailPainter(paint).schedule('remount');expect(paint).toHaveBeenLastCalledWith('remount');
});
it('pauses a pending thumbnail throughout a long held stroke and resumes after release',async()=>{
 vi.useFakeTimers();const paint=vi.fn(),painter=createThumbnailPainter(paint);
 painter.schedule('opening');painter.schedule('first letter');await vi.advanceTimersByTimeAsync(400);
 painter.setWriting(true);await vi.advanceTimersByTimeAsync(20000);expect(paint).toHaveBeenCalledTimes(1);
 painter.schedule('finished long stroke');painter.setWriting(false);await vi.advanceTimersByTimeAsync(499);expect(paint).toHaveBeenCalledTimes(1);
 await vi.advanceTimersByTimeAsync(1);expect(paint).toHaveBeenLastCalledWith('finished long stroke');expect(paint).toHaveBeenCalledTimes(2);
});
