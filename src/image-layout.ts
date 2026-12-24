export const imageLayouts=['inline','square','topBottom','behind','front'] as const;
export type ImageLayout=typeof imageLayouts[number];

export function normalizeImageLayout(value:unknown):ImageLayout{
  return typeof value==='string'&&(imageLayouts as readonly string[]).includes(value)?value as ImageLayout:'inline';
}

export function imageOffset(value:unknown):number{
  return typeof value==='number'&&Number.isFinite(value)?Math.max(-1200,Math.min(1200,Math.round(value))):0;
}

export function floatingImage(layout:unknown):boolean{
  return layout==='behind'||layout==='front';
}
