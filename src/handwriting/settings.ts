import {DEFAULT_SETTINGS} from './types';
import type {Settings} from './types';
const enums={tool:['pen','pencil','highlighter','eraser','lasso','hand','shape','laser','text','tape'],penStyle:['fountain','ballpoint','brush'],paper:['legal','white','grid','dots','blank','dark'],shape:['line','rectangle','ellipse','triangle','arrow','angle','polyline','diamond','pentagon','hexagon'],eraserMode:['stroke','segment'],lineStyle:['solid','dashed','dotted'],eraserFilter:['all','pen','pencil','highlighter','tape'],lassoMode:['freehand','rectangle']} as const;
const numeric={width:[.3,36],eraserSize:[4,80],stabilization:[0,.85],zoom:[.35,2.5],pressureSensitivity:[0,2],tipSharpness:[0,1],tipFlatness:[0,1],rulerAngle:[-180,180],rulerY:[0,1344]} as const;
const booleans=['eraseHighlighterOnly','autoDeselectEraser','scribbleErase','circleLasso','holdToShape','stylusOnly','fingerPan','straightHighlighter','rulerEnabled'] as const;
/** Saved preferences are untrusted: copy only supported keys and keep controls finite. */
export function loadSettings(raw:unknown):Settings{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return {...DEFAULT_SETTINGS};
 const source=raw as Record<string,unknown>;
 const own=(key:string)=>Object.prototype.hasOwnProperty.call(source,key)?source[key]:undefined;
 const enumValues=Object.fromEntries(Object.entries(enums).flatMap(([key,values])=>typeof own(key)==='string'&&(values as readonly string[]).includes(own(key) as string)?[[key,own(key)]]:[]));
 const numberValues=Object.fromEntries(Object.entries(numeric).flatMap(([key,[min,max]])=>typeof own(key)==='number'&&Number.isFinite(own(key))?[[key,Math.max(min,Math.min(max,own(key) as number))]]:[]));
 const booleanValues=Object.fromEntries(booleans.flatMap(key=>typeof own(key)==='boolean'?[[key,own(key)]]:[]));
 const color=typeof own('color')==='string'&&/^#[0-9a-f]{6}$/i.test(own('color') as string)?own('color') as string:DEFAULT_SETTINGS.color;
 const settings={...DEFAULT_SETTINGS,...enumValues,...numberValues,...booleanValues,color};
 return settings.tool==='highlighter'?{...settings,width:Math.max(1,Math.round(settings.width))}:settings;
}


type PreferencesStorage=Pick<Storage,'getItem'|'setItem'>;
export const notebookSettingsKey=(id:string)=>`joenotes.handwriting.settings.v2.${encodeURIComponent(id)}`;
const notebookPresetsKey=(id:string)=>`joenotes.handwriting.presets.v3.${encodeURIComponent(id)}`;
const presetKeys=['pen:fountain','pen:ballpoint','pen:brush','pencil','highlighter'] as const;
export type WritingPresets=Record<string,Partial<Settings>>;
function readSaved(storage:Pick<Storage,'getItem'>,key:string,legacy:string):unknown{
 try{return JSON.parse(storage.getItem(key)??storage.getItem(legacy)??'{}');}catch{return {};}
}
/** Existing global preferences seed a notebook once; edits never change another notebook. */
export function readNotebookSettings(storage:Pick<Storage,'getItem'>,id:string):Settings{
 return loadSettings(readSaved(storage,notebookSettingsKey(id),'joenotes.handwriting.settings.v1'));
}
export function writeNotebookSettings(storage:PreferencesStorage,id:string,settings:Settings){
 storage.setItem(notebookSettingsKey(id),JSON.stringify(loadSettings(settings)));
}
function normalizePresets(raw:unknown):WritingPresets{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return {};
 const entries=presetKeys.flatMap(key=>{
  const value=(raw as Record<string,unknown>)[key];if(!value||typeof value!=='object'||Array.isArray(value))return [];
  const loaded=loadSettings({...value,tool:key==='highlighter'?'highlighter':key==='pencil'?'pencil':'pen'});
  const {color,width,stabilization,pressureSensitivity,tipSharpness,tipFlatness,lineStyle}=loaded;
  return [[key,{color,width,stabilization,pressureSensitivity,tipSharpness,tipFlatness,lineStyle}]];
 });
 return Object.fromEntries(entries);
}
export function readNotebookPresets(storage:Pick<Storage,'getItem'>,id:string):WritingPresets{
 return normalizePresets(readSaved(storage,notebookPresetsKey(id),'joewrites-writing-presets-v2'));
}
export function writeNotebookPresets(storage:PreferencesStorage,id:string,presets:WritingPresets){
 storage.setItem(notebookPresetsKey(id),JSON.stringify(normalizePresets(presets)));
}
