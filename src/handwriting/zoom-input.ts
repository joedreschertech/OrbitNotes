import {clampNotebookZoom} from './zoom-animation';
/** Wheel events may arrive faster than React commits. Accumulate against the
 * pending target, normalize browser units, and avoid one-event scale jumps. */
export function wheelNotebookZoom(current:number,delta:number,mode:number,viewportHeight=800){
 if(!Number.isFinite(current))return 1;
 if(!Number.isFinite(delta))return clampNotebookZoom(current);
 const pixels=delta*(mode===1?16:mode===2?Math.max(1,viewportHeight):1);
 return clampNotebookZoom(current*Math.exp(-Math.max(-100,Math.min(100,pixels))*.002));
}
