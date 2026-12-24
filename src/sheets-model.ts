import type {SafeNode} from "./document-schema";
import {updateNote,type Vault} from './vault';

export type SheetPreview={name:string;image:string};
export type EmbeddedSheet={id:string;title:string;format:'ods';data:string;previews?:SheetPreview[];updatedAt:number};
export const MAX_SHEET_BASE64_LENGTH=64*1024*1024;
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const name=(value:unknown):value is string=>typeof value==='string'&&!!value.trim()&&value.length<=200&&!/[\u0000-\u001f\u007f]/.test(value);
const invalid=()=>new Error('This embedded workbook could not be read. Its original data has been preserved.');

export function validateEmbeddedSheets(value:unknown):EmbeddedSheet[]{
 if(!Array.isArray(value)||value.length>100)throw invalid();
 const ids=new Set<string>();
 return value.map(item=>{
  if(!record(item)||!name(item.id)||ids.has(item.id)||!name(item.title)||item.format!=='ods'||typeof item.data!=='string'||item.data.length>MAX_SHEET_BASE64_LENGTH||!Number.isFinite(item.updatedAt))throw invalid();
  if(item.data&&(item.data.length%4!==0||!/^UEs[A-Za-z0-9+/]*={0,2}$/.test(item.data)))throw invalid();
  ids.add(item.id);
  let previews:SheetPreview[]|undefined;
  if(item.previews!==undefined){
   if(!Array.isArray(item.previews)||item.previews.length>50)throw invalid();
   previews=item.previews.map(preview=>{
    if(!record(preview)||!name(preview.name)||typeof preview.image!=='string'||preview.image.length>8*1024*1024||!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(preview.image))throw invalid();
    return {name:preview.name,image:preview.image};
   });
  }
  return {id:item.id,title:item.title.trim(),format:'ods',data:item.data,updatedAt:item.updatedAt as number,...(previews?{previews}:{})};
 });
}

export function addEmbeddedSheet(vault:Vault,noteId:string,title:string,id:string=crypto.randomUUID(),now=Date.now()):Vault{
 const note=vault.notes.find(item=>item.id===noteId);
 if(!note||note.kind==='notebook')throw new Error('Open a typed note to create a sheet.');
 if(note.embeddedSheets?.some(sheet=>sheet.id===id))throw new Error('This sheet already exists.');
 const embeddedSheets=validateEmbeddedSheets([...(note.embeddedSheets??[]),{id,title,format:'ods',data:'',updatedAt:now}]);
 return updateNote(vault,noteId,{embeddedSheets},now);
}

export function updateEmbeddedSheet(vault:Vault,noteId:string,sheetId:string,patch:Partial<Pick<EmbeddedSheet,'title'|'data'|'previews'>>,now=Date.now()):Vault{
 if(!record(patch)||Object.keys(patch).some(key=>!['title','data','previews'].includes(key)))throw new Error('Invalid sheet update.');
 const note=vault.notes.find(item=>item.id===noteId);
 if(!note?.embeddedSheets?.some(sheet=>sheet.id===sheetId))throw new Error('Sheet not found.');
 const embeddedSheets=validateEmbeddedSheets(note.embeddedSheets.map(sheet=>sheet.id===sheetId?{...sheet,...patch,updatedAt:now}:sheet));
 return updateNote(vault,noteId,{embeddedSheets},now);
}

/** Delete the owned workbook and every reference to it in one vault update. */
export function deleteEmbeddedSheet(vault:Vault,noteId:string,sheetId:string,now=Date.now()):Vault{
 const note=vault.notes.find(item=>item.id===noteId);
 if(!note?.embeddedSheets?.some(sheet=>sheet.id===sheetId))return vault;
 const removeReference=(node:SafeNode):SafeNode[]=>{
  if(node.type==='sheetReference'&&node.attrs?.sheetId===sheetId)return [];
  if(!node.content?.length)return [node];
  const content=node.content.flatMap(removeReference);
  if(content.length===node.content.length&&content.every((child,index)=>child===node.content![index]))return [node];
  if(!content.length){
   if(['doc','tableCell','tableHeader','listItem','taskItem'].includes(node.type))return [{...node,content:[{type:'paragraph'}]}];
   return [];
  }
  return [{...node,content}];
 };
 const [content]=removeReference(note.content as SafeNode);
 return updateNote(vault,noteId,{content,embeddedSheets:note.embeddedSheets.filter(sheet=>sheet.id!==sheetId)},now);
}
