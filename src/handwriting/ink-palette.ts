export type InkPaletteKind='pen'|'highlighter';
export type InkPalettes={pen:string[];highlighter:string[]};
export const PALETTE_KEY='joenotes.handwriting.palette.v1';
export const PALETTE_EVENT='joenotes:handwriting-palette-changed';
export const DEFAULT_PALETTES:InkPalettes={
 pen:['#243249','#386db3','#bf4d50','#3d8060','#8863a0','#dc982b','#17191d','#ffffff','#4c9eac','#da7c9a','#775c40','#74807c'],
 highlighter:['#efcd54','#b8deaa','#c7c2f0','#8fd7ed','#f2a9c3','#ffc698','#d5e79c','#b3e3d3','#e1b7ec','#ffa890','#e5dfbc','#dadde4'],
};
const normalize=(value:unknown)=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():null;
export function parsePalette(raw:string|null):InkPalettes{
 let value:unknown;try{value=raw?JSON.parse(raw):null;}catch{value=null;}
 const record=value&&typeof value==='object'?value as Record<string,unknown>:{};
 const colors=(key:InkPaletteKind)=>Array.isArray(record[key])?[...new Set((record[key] as unknown[]).flatMap(value=>normalize(value)?[normalize(value)!]:[]))].slice(0,32):[...DEFAULT_PALETTES[key]];
 return {pen:colors('pen'),highlighter:colors('highlighter')};
}
export function addPaletteColor(palettes:InkPalettes,kind:InkPaletteKind,value:string):InkPalettes{
 const color=normalize(value);if(!color||palettes[kind].includes(color)||palettes[kind].length>=32)return palettes;
 return {...palettes,[kind]:[...palettes[kind],color]};
}
export function removePaletteColor(palettes:InkPalettes,kind:InkPaletteKind,value:string):InkPalettes{
 return {...palettes,[kind]:palettes[kind].filter(color=>color!==value.toLowerCase())};
}
export function reorderPaletteColor(palettes:InkPalettes,kind:InkPaletteKind,value:string,destination:number):InkPalettes{
 const colors=palettes[kind],source=colors.indexOf(value.toLowerCase());
 if(source<0||!Number.isInteger(destination)||destination<0||destination>=colors.length||source===destination)return palettes;
 const remaining=colors.filter((_,index)=>index!==source);
 return {...palettes,[kind]:[...remaining.slice(0,destination),colors[source],...remaining.slice(destination)]};
}
