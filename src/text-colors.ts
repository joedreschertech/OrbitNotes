export type NoteColor = Readonly<{name:string;value:string}>;

export const TEXT_COLORS: readonly NoteColor[] = [
  {name:'White',value:'#f4f2f7'},
  {name:'Gray',value:'#b7b5c0'},
  {name:'Purple',value:'#c4a8ef'},
  {name:'Blue',value:'#96bcf4'},
  {name:'Teal',value:'#86d1ce'},
  {name:'Green',value:'#a4d5a1'},
  {name:'Yellow',value:'#e9d68d'},
  {name:'Orange',value:'#eeb891'},
  {name:'Pink',value:'#e5a8cf'},
  {name:'Red',value:'#ef9e9e'},
  {name:'Black',value:'#19191d'},
];

export const HIGHLIGHT_COLORS: readonly NoteColor[] = [
  {name:'Yellow',value:'#66562b'},
  {name:'Green',value:'#315a41'},
  {name:'Blue',value:'#304e73'},
  {name:'Purple',value:'#574078'},
  {name:'Pink',value:'#704661'},
  {name:'Orange',value:'#724b30'},
];

/** Stored colors are literals only, so imported content cannot inject CSS. */
export function normalizeTextColor(value:unknown):string|null {
  return typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():null;
}

/** Browsers serialize style.color as rgb() when copying rich text. */
export function normalizeCSSColor(value:unknown):string|null {
  const hex=normalizeTextColor(value);
  if(hex)return hex;
  if(typeof value!=='string')return null;
  const rgb=value.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i)
    ??value.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\)$/i);
  if(!rgb)return null;
  const channels=rgb.slice(1).map(Number);
  return channels.every(channel=>channel>=0&&channel<=255)
    ?`#${channels.map(channel=>channel.toString(16).padStart(2,'0')).join('')}`:null;
}

function luminance(color:string):number {
  const channels=[1,3,5].map(index=>{
    const channel=parseInt(color.slice(index,index+2),16)/255;
    return channel<=0.04045?channel/12.92:((channel+0.055)/1.055)**2.4;
  });
  return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722;
}

/** Pick the ink with the greater WCAG contrast against the highlight itself. */
export function highlightForeground(value:unknown):string {
  const color=normalizeTextColor(value);
  if(!color)return '#f4f2f7';
  const background=luminance(color);
  const contrast=(ink:string)=>{
    const foreground=luminance(ink);
    return (Math.max(background,foreground)+0.05)/(Math.min(background,foreground)+0.05);
  };
  return contrast('#19191d')>=contrast('#f4f2f7')?'#19191d':'#f4f2f7';
}
