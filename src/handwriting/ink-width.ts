import type {Point,Stroke} from './types';

/** The pressure curve shared by rendering and visible-ink interaction geometry. */
export function pressureWidth(stroke:Stroke,p:Point):number {
  if(stroke.penStyle==='ballpoint')return stroke.width;
  const sensitivity=Math.max(0,Math.min(2,stroke.pressureSensitivity??1));
  const pressure=Math.max(.05,Math.min(1,.5+(p.pressure-.5)*sensitivity));
  const sharpness=Math.max(0,Math.min(1,stroke.tipSharpness??.5));
  const base=stroke.penStyle==='brush'?.1+(1-sharpness)*.16:.2+(1-sharpness)*.5;
  const tilt=stroke.tool==='pencil'?Math.min(1,Math.hypot(p.tiltX??0,p.tiltY??0)/80):0;
  return stroke.width*(base+pressure*(stroke.penStyle==='brush'?2.3:1.15))*(1+tilt*2.5);
}

/** Conservative radius covering the rendered nib, including tilted graphite grain. */
export function effectiveInkRadius(stroke:Stroke,p:Point):number {
  if(stroke.tool==='tape')return stroke.width*(stroke.points.length===1?Math.SQRT2:1)/2;
  if(stroke.lineStyle==='dotted')return pressureWidth(stroke,p)/2;
  if(stroke.tool==='highlighter')return stroke.width*(stroke.points.length===1?Math.SQRT2:1)/2;
  if(stroke.shape||stroke.tool==='shape')return stroke.width/2;
  if(stroke.tool!=='pencil')return pressureWidth(stroke,p)/2;
  // Graphite always renders with the fountain pressure curve, regardless of the last pen selected.
  const nib=pressureWidth({...stroke,penStyle:'fountain'},p)/2;
  const grain=Math.hypot(.37,.3)*stroke.width+Math.max(.35,stroke.width*.22)/2;
  return Math.max(nib,grain);
}
