import {folderTrail} from './folder-overview';
import {createPage} from './handwriting/model';
import type {Notebook} from './handwriting/types';
import {parseAIProse} from './ai-rich-content';
import {createFolder, createNote, createNotebookNote, moveFolder, updateNote, type Vault} from './vault';

export type WorkspaceAction =
  | {type:'create_folder';name:string;parentId?:string|null;ref?:string}
  | {type:'create_note';title:string;folderId?:string|null;markdown?:string;ref?:string}
  | {type:'create_notebook';title:string;folderId?:string|null;ref?:string}
  | {type:'rename_note';noteId:string;title:string}
  | {type:'move_note';noteId:string;folderId:string|null}
  | {type:'move_folder';folderId:string;parentId:string|null}
  | ({type:'move_pages';sourceNotebookId:string;pageIds:string[]} & (
    {destinationNotebookId:string;newNotebook?:never} | {newNotebook:{title:string;folderId?:string|null};destinationNotebookId?:never}
  ));

const MAX_ACTIONS = 20;
const MAX_PAGES_PER_MOVE = 500;
const MAX_FOLDER_DEPTH = 32;
const MAX_FOLDERS = 2000;
const MAX_NOTES = 5000;
const MAX_MARKDOWN_LENGTH = 100_000;
const refName = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;

type Fields = Record<string,unknown>;
type Refs = Map<string,string>;
type Change = {vault:Vault;description:string;changedNotebookIds?:string[]};

function fields(value:unknown, allowed:readonly string[]):Fields {
  if (!value || typeof value!=='object' || Array.isArray(value)) throw new Error('Invalid workspace action.');
  const input=value as Fields;
  if (Object.keys(input).some(key=>!allowed.includes(key))) throw new Error('The action has an unsupported field.');
  return input;
}

function name(value:unknown):string {
  if (typeof value!=='string' || !value.trim() || value.length>200 || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error('Use a single-line name between 1 and 200 characters.');
  }
  return value.trim();
}

function id(value:unknown, refs:Refs):string {
  if (typeof value!=='string' || !value.trim() || value.length>200) throw new Error('The action needs a valid workspace item ID.');
  if (!value.startsWith('@')) return value;
  const resolved=refs.get(value.slice(1));
  if (!resolved) throw new Error('The action refers to an item that has not been created yet.');
  return resolved;
}

function location(value:unknown, refs:Refs):string|null {
  return value===null ? null : id(value,refs);
}

function newId(ref:unknown, refs:Refs):string {
  const generated=crypto.randomUUID();
  if (ref===undefined) return generated;
  if (typeof ref!=='string' || !refName.test(ref) || refs.has(ref)) throw new Error('The action has an invalid or duplicate reference.');
  refs.set(ref,generated);
  return generated;
}

function locationName(vault:Vault, folderId:string|null):string {
  return folderTrail(vault.folders,folderId).map(folder=>folder.name).join(' / ') || 'workspace root';
}

function noteAt(vault:Vault, noteId:string) {
  const note=vault.notes.find(item=>item.id===noteId);
  if (!note) throw new Error('The note or notebook could not be found.');
  return note;
}

function noteName(vault:Vault,noteId:string):string {
  const note=noteAt(vault,noteId);
  const matches=vault.notes.filter(item=>item.title.toLowerCase()===note.title.toLowerCase());
  const location=matches.length>1?` in ${locationName(vault,note.folderId)}`:'';
  const identifier=matches.filter(item=>item.folderId===note.folderId).length>1?` (${note.id})`:'';
  return `“${note.title}”${location}${identifier}`;
}

function notebookAt(vault:Vault, noteId:string):Notebook {
  const note=noteAt(vault,noteId);
  if (note.kind!=='notebook'||!note.notebook) throw new Error('Choose a notebook for this page move.');
  return note.notebook;
}

function createWorkspaceItem(vault:Vault, input:unknown, refs:Refs, now:number, notebook:boolean):Change {
  const action=fields(input,notebook?['type','title','folderId','ref']:['type','title','folderId','ref','markdown']);
  if (vault.notes.length>=MAX_NOTES) throw new Error('The workspace has reached its note limit.');
  const title=name(action.title);
  const folderId=location(action.folderId??null,refs);
  const noteId=newId(action.ref,refs);
  const created=(notebook?createNotebookNote:createNote)(vault,title,folderId,noteId,now);
  const markdown=action.markdown;
  if (markdown!==undefined && (typeof markdown!=='string' || markdown.length>MAX_MARKDOWN_LENGTH)) {
    throw new Error('The note text must be at most 100,000 characters.');
  }
  const next=typeof markdown==='string' ? updateNote(created,noteId,{content:{type:'doc',content:parseAIProse(markdown)}},now) : created;
  return {vault:next,description:`Create ${notebook?'notebook':'note'} “${title}” in ${locationName(next,folderId)}.`};
}

function createWorkspaceFolder(vault:Vault, input:unknown, refs:Refs):Change {
  const action=fields(input,['type','name','parentId','ref']);
  if (vault.folders.length>=MAX_FOLDERS) throw new Error('The workspace has reached its folder limit.');
  const title=name(action.name);
  const parentId=location(action.parentId??null,refs);
  if (folderTrail(vault.folders,parentId).length>MAX_FOLDER_DEPTH) throw new Error('The destination is nested too deeply.');
  const next=createFolder(vault,title,parentId,newId(action.ref,refs));
  return {vault:next,description:`Create folder “${title}” in ${locationName(next,parentId)}.`};
}

function moveWorkspaceFolder(vault:Vault, input:unknown, refs:Refs):Change {
  const action=fields(input,['type','folderId','parentId']);
  const folderId=id(action.folderId,refs);
  const parentId=location(action.parentId,refs);
  const next=moveFolder(vault,folderId,parentId);
  const depth=folderTrail(next.folders,folderId).length;
  const children=new Map<string|null,string[]>();
  for (const folder of next.folders) children.set(folder.parentId,[...(children.get(folder.parentId)??[]),folder.id]);
  const descendantsFit=(item:string,level:number):boolean=>level<=MAX_FOLDER_DEPTH+1&&(children.get(item)??[]).every(child=>descendantsFit(child,level+1));
  if (!descendantsFit(folderId,depth)) throw new Error('The destination is nested too deeply.');
  const folder=vault.folders.find(item=>item.id===folderId)!;
  return {vault:next,description:`Move folder “${folder.name}” to ${locationName(next,parentId)}.`};
}

function editWorkspaceNote(vault:Vault, input:unknown, refs:Refs, now:number, rename:boolean):Change {
  const action=fields(input,rename?['type','noteId','title']:['type','noteId','folderId']);
  const note=noteAt(vault,id(action.noteId,refs));
  if (rename) {
    const title=name(action.title);
    return {vault:updateNote(vault,note.id,{title},now),description:`Rename ${noteName(vault,note.id)} to “${title}”.`};
  }
  const folderId=location(action.folderId,refs);
  const next=updateNote(vault,note.id,{folderId},now);
  return {vault:next,description:`Move ${noteName(vault,note.id)} to ${locationName(next,folderId)}.`};
}

function selectPages(book:Notebook, pageIds:unknown) {
  if (!Array.isArray(pageIds) || !pageIds.length || pageIds.length>MAX_PAGES_PER_MOVE || pageIds.some(pageId=>typeof pageId!=='string'||!pageId.length||pageId.length>200)) {
    throw new Error(`Choose between 1 and ${MAX_PAGES_PER_MOVE} valid pages to move.`);
  }
  const selectedIds=new Set(pageIds);
  if (selectedIds.size!==pageIds.length) throw new Error('Each page may only appear once in a move.');
  const selected=book.pages.filter(page=>selectedIds.has(page.id));
  if (selected.length!==selectedIds.size) throw new Error('Some pages have changed or no longer belong to the source notebook.');
  const remaining=book.pages.filter(page=>!selectedIds.has(page.id));
  const numbers=book.pages.flatMap((page,index)=>selectedIds.has(page.id)?[index+1]:[]);
  return {selected,remaining,numbers};
}

function pageDestination(vault:Vault, action:Fields, refs:Refs, now:number) {
  const creating=action.newNotebook!==undefined;
  if (creating===(action.destinationNotebookId!==undefined)) throw new Error('Choose exactly one destination notebook.');
  if (!creating) return {vault,noteId:id(action.destinationNotebookId,refs),creating};
  const input=fields(action.newNotebook,['title','folderId']);
  const next=createWorkspaceItem(vault,{...input,type:'create_notebook'},refs,now,true).vault;
  return {vault:next,noteId:next.activeNoteId!,creating};
}

function moveWorkspacePages(vault:Vault, input:unknown, refs:Refs, now:number):Change {
  const action=fields(input,['type','sourceNotebookId','pageIds','destinationNotebookId','newNotebook']);
  const sourceId=id(action.sourceNotebookId,refs);
  const source=notebookAt(vault,sourceId);
  const {selected,remaining,numbers}=selectPages(source,action.pageIds);
  const {vault:withDestination,noteId,creating}=pageDestination(vault,action,refs,now);
  if (sourceId===noteId) throw new Error('Choose a different destination notebook.');
  const destination=notebookAt(withDestination,noteId);
  const destinationPages=creating?[]:destination.pages;
  const usedPageIds=new Set(destinationPages.map(page=>page.id));
  const transferred=selected.map(page=>usedPageIds.has(page.id)?{...page,id:crypto.randomUUID()}:page);
  const updatedAt=new Date(now).toISOString();
  const sourcePages=remaining.length?remaining:[createPage(source.pages[0].paper)];
  const nextSource=updateNote(withDestination,sourceId,{notebook:{...source,pages:sourcePages,updatedAt}},now);
  const next=updateNote(nextSource,noteId,{notebook:{...destination,pages:[...destinationPages,...transferred],updatedAt}},now);
  const label=numbers.length>10?`${numbers.length} pages`:`${numbers.length===1?'page':'pages'} ${numbers.join(', ')}`;
  const blank=remaining.length?'':' The source will keep one blank page.';
  const target=creating?`new notebook “${destination.title}” in ${locationName(next,noteAt(next,noteId).folderId)}`:noteName(next,noteId);
  return {vault:next,description:`Move ${label} from ${noteName(vault,sourceId)} to ${target}.${blank}`,changedNotebookIds:[sourceId,noteId]};
}

function runAction(vault:Vault, input:unknown, refs:Refs, now:number):Change {
  const type=input&&typeof input==='object'&&'type' in input?input.type:undefined;
  switch (type) {
    case 'create_folder': return createWorkspaceFolder(vault,input,refs);
    case 'create_note': return createWorkspaceItem(vault,input,refs,now,false);
    case 'create_notebook': return createWorkspaceItem(vault,input,refs,now,true);
    case 'rename_note': return editWorkspaceNote(vault,input,refs,now,true);
    case 'move_note': return editWorkspaceNote(vault,input,refs,now,false);
    case 'move_folder': return moveWorkspaceFolder(vault,input,refs);
    case 'move_pages': return moveWorkspacePages(vault,input,refs,now);
    default: throw new Error('This workspace action is not supported.');
  }
}

/** Resolve model output against the live vault. Every action must succeed before the caller commits anything. */
export function applyWorkspaceActions(original:Vault, actions:unknown, now=Date.now()) {
  if (!Array.isArray(actions)||!actions.length||actions.length>MAX_ACTIONS) throw new Error(`Choose between 1 and ${MAX_ACTIONS} workspace actions.`);
  const refs:Refs=new Map();
  const changes:string[]=[];
  const changedNotebookIds=new Set<string>();
  let vault=original;
  for (const input of actions) {
    const change=runAction(vault,input,refs,now);
    vault=change.vault;
    changes.push(change.description);
    change.changedNotebookIds?.forEach(noteId=>changedNotebookIds.add(noteId));
  }
  return {vault:{...vault,activeNoteId:original.activeNoteId},changes,changedNotebookIds:[...changedNotebookIds]};
}
