export const SHAPE_HOLD_MS=650;
export const SHAPE_STILL_MS=180;
export const SHAPE_STILL_RADIUS=3;
/** Recent motion hides the ring; the remaining still hold fills it before snapping. */
export function shapeHoldProgress(started:number,now:number):number|null{
 const quietFor=now-started;
 return quietFor<SHAPE_STILL_MS?null:Math.min(1,(quietFor-SHAPE_STILL_MS)/(SHAPE_HOLD_MS-SHAPE_STILL_MS));
}
