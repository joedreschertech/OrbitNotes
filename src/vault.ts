import {validateEmbeddedSheets,type EmbeddedSheet} from './sheets-model';
import {repairDocument,type SafeNode} from './document-schema';
import {isChartData,normalizeChartData} from './chart-model';
import {isNoteIcon,isNoteColor,type NoteIconId,type NoteColorId} from './note-identity';
import {createNotebook,validateNotebook} from './handwriting/model';
import type {Notebook} from './handwriting/types';
export type Folder = { id: string; name: string; parentId: string | null };
export type Note = { id: string; title: string; folderId: string | null; content: object; createdAt: number; updatedAt: number; starred?: boolean; icon?:NoteIconId; iconColor?:NoteColorId; kind?:'note'|'notebook'; notebook?:Notebook; embeddedSheets?:EmbeddedSheet[] };
export type Vault = { version: 1; folders: Folder[]; notes: Note[]; activeNoteId: string | null };
const empty = (): Vault => ({ version: 1, folders: [], notes: [], activeNoteId: null });
const document = () => ({ type: 'doc', content: [{ type: 'paragraph' }] });
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const validName = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 200;
function name(v: unknown): string { if (!validName(v)) throw new Error('Use a name between 1 and 200 characters.'); return v.trim(); }
function destination(v: Vault, id: string | null) { if (id !== null && !v.folders.some(f => f.id === id)) throw new Error('Folder not found.'); }
function unique(v: Vault, id: string) { if (!validName(id) || [...v.folders, ...v.notes].some(x => x.id === id)) throw new Error('Identifier is missing or already exists.'); }
export function createFolder(v: Vault, title: string, parentId: string | null = null, id: string = crypto.randomUUID()): Vault {
  const clean = name(title); destination(v, parentId); unique(v, id);
  return { ...v, folders: [...v.folders, { id, name: clean, parentId }] };
}
export function createNote(v: Vault, title: string, folderId: string | null = null, id: string = crypto.randomUUID(), now = Date.now()): Vault {
  const clean = name(title); destination(v, folderId); unique(v, id);
  return { ...v, activeNoteId: id, notes: [...v.notes, { id, title: clean, folderId, content: document(), createdAt: now, updatedAt: now }] };
}
export function createNotebookNote(v:Vault,title:string,folderId:string|null=null,id:string=crypto.randomUUID(),now=Date.now()):Vault{
  const next=createNote(v,title,folderId,id,now),book=createNotebook();
  return {...next,notes:next.notes.map(note=>note.id===id?{...note,kind:'notebook',icon:'notebook',notebook:{...book,title:note.title,updatedAt:new Date(now).toISOString()}}:note)};
}
export function duplicateNote(v:Vault,id:string,newId:string=crypto.randomUUID(),now=Date.now()):Vault{
  const original=v.notes.find(note=>note.id===id);if(!original)throw new Error('Note not found.');
  const title=original.title.slice(0,193)+' (copy)';
  const next=original.kind==='notebook'?createNotebookNote(v,title,original.folderId,newId,now):createNote(v,title,original.folderId,newId,now);
  const notebook=original.notebook?{...structuredClone(original.notebook),id:crypto.randomUUID(),title,updatedAt:new Date(now).toISOString()}:undefined;
  return updateNote(next,newId,{content:structuredClone(original.content),starred:original.starred,icon:original.icon,iconColor:original.iconColor,...(notebook?{notebook}:{}),...(original.embeddedSheets?{embeddedSheets:structuredClone(original.embeddedSheets)}:{})},now);
}
export function moveFolder(v: Vault, id: string, parentId: string | null): Vault {
  if (!v.folders.some(f => f.id === id)) throw new Error('Folder not found.'); destination(v, parentId);
  let cursor = parentId;
  while (cursor !== null) { if (cursor === id) throw new Error('A folder cannot contain itself.'); cursor = v.folders.find(f => f.id === cursor)?.parentId ?? null; }
  return { ...v, folders: v.folders.map(f => f.id === id ? { ...f, parentId } : f) };
}
export function deleteFolder(v: Vault, id: string): Vault {
  if (!v.folders.some(f => f.id === id)) throw new Error('Folder not found.');
  const descendants = (parent: string): string[] => [parent, ...v.folders.filter(f => f.parentId === parent).flatMap(f => descendants(f.id))];
  const ids = descendants(id); const notes = v.notes.filter(n => n.folderId === null || !ids.includes(n.folderId));
  return { ...v, folders: v.folders.filter(f => !ids.includes(f.id)), notes, activeNoteId: notes.some(n => n.id === v.activeNoteId) ? v.activeNoteId : notes[0]?.id ?? null };
}
export function deleteNote(v: Vault, id: string): Vault {
  const notes = v.notes.filter(n => n.id !== id);
  return { ...v, notes, activeNoteId: v.activeNoteId === id ? notes[0]?.id ?? null : v.activeNoteId };
}
export function updateNote(v: Vault, id: string, patch: Partial<Pick<Note, 'title' | 'content' | 'folderId' | 'starred' | 'icon' | 'iconColor' | 'notebook' | 'embeddedSheets'>>, now = Date.now()): Vault {
  const original=v.notes.find(n=>n.id===id);if (!original) throw new Error('Note not found.');
  const title = patch.title === undefined ? undefined : name(patch.title);
  if (patch.folderId !== undefined) destination(v, patch.folderId);
  if (patch.icon !== undefined && !isNoteIcon(patch.icon)) throw new Error('Choose one of the available note icons.');
  if (patch.iconColor !== undefined && !isNoteColor(patch.iconColor)) throw new Error('Choose one of the available icon colors.');
  const embeddedSheets=patch.embeddedSheets===undefined?undefined:validateEmbeddedSheets(patch.embeddedSheets);
  const content = patch.content === undefined ? undefined : sanitizeDocument(patch.content);
  if(patch.notebook!==undefined&&original.kind!=='notebook')throw new Error('Handwriting belongs in a notebook.');
  const book=patch.notebook===undefined?original.notebook:validateNotebook(patch.notebook);
  const notebook=book?{...book,title:title??original.title,...(title!==undefined?{updatedAt:new Date(now).toISOString()}:{})}:undefined;
  return { ...v, notes: v.notes.map(n => n.id === id ? { ...n, ...patch, ...(title !== undefined ? { title } : {}), ...(content ? { content } : {}), ...(embeddedSheets?{embeddedSheets}:{}), ...(notebook?{notebook}:{}), updatedAt: now } : n) };
}
/** Internal immutable editor snapshots are already created by the notebook model.
 * Imported/cloud data still uses updateNote/normalizeVault; persistence validates
 * the complete snapshot after writing pauses instead of visiting every old point. */
export function updateNotebookSnapshot(v:Vault,id:string,book:Notebook,now=Date.now()):Vault{
 const original=v.notes.find(note=>note.id===id);
 if(!original||original.kind!=='notebook'||!original.notebook)throw new Error('Notebook not found.');
 if(book.version!==1||book.id!==original.notebook.id||!Array.isArray(book.pages)||!book.pages.length)throw new Error('Invalid notebook session.');
 const notebook=book.title===original.title?book:{...book,title:original.title};
 return {...v,notes:v.notes.map(note=>note.id===id?{...note,notebook,updatedAt:now}:note)};
}
export function extractText(node: unknown): string {
  if (!record(node)) return ''; const text = typeof node.text === 'string' ? node.text : '';
  const latex = node.type === 'equation' && record(node.attrs) && typeof node.attrs.latex === 'string' ? node.attrs.latex : '';
  const chart = node.type === 'chart' && record(node.attrs) && isChartData(node.attrs.data) ? [node.attrs.data.title,...node.attrs.data.categories,...node.attrs.data.series.map(s=>s.name)].join(' ') : '';
  return [text, latex, chart, ...(Array.isArray(node.content) ? node.content.map(extractText) : [])].filter(Boolean).join(' ');
}
const nodes = ['doc','paragraph','text','heading','bulletList','orderedList','listItem','taskList','taskItem','blockquote','codeBlock','hardBreak','horizontalRule','table','tableRow','tableHeader','tableCell','equation','image','chart','sheetReference'];
const marks = ['bold','italic','underline','strike','code','highlight','link','textSize','textColor','superscript','subscript'];
export const safeLink = (href: unknown): href is string => typeof href === 'string' && /^(https?:\/\/|mailto:|joenote:)/i.test(href);
function cleanAttrs(attrs: unknown, type: string): Record<string, unknown> {
  if (!record(attrs)) return {};
  if (type === 'sheetReference') return validName(attrs.sheetId)?{sheetId:attrs.sheetId}:{};
  if (type === 'chart') return isChartData(attrs.data) ? {data:normalizeChartData(attrs.data)} : {};
  return Object.fromEntries(Object.entries(attrs).filter(([k,v]) => {
    if (k === 'href') return safeLink(v);
    if (k === 'color') return ['highlight','textColor'].includes(type) && typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
    if (k === 'colwidth') return Array.isArray(v) && v.length > 0 && v.length <= 100 && v.every(width => typeof width === 'number' && Number.isInteger(width) && width >= 0 && width <= 1600);
    if (k === 'display') return typeof v === 'boolean';
    if (k === 'src') return typeof v === 'string' && v.length <= 2800000 && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v);
    if (k === 'width') return typeof v === 'number' && Number.isInteger(v) && v >= 100 && v <= 1200;
    if (k === 'align') return type === 'image' && ['left','center','right'].includes(String(v));
    if (k === 'layout') return type === 'image' && ['inline','square','topBottom','behind','front'].includes(String(v));
    if (k === 'offsetX' || k === 'offsetY') return type === 'image' && typeof v === 'number' && Number.isInteger(v) && v >= -1200 && v <= 1200;
    if (k === 'alt' || k === 'title') return typeof v === 'string' && v.length <= 500;
    if (k === 'latex') return typeof v === 'string' && v.length <= 10000;
    if (k === 'level') return typeof v === 'number' && v >= 1 && v <= 6;
    if (k === 'textAlign') return ['left','center','right','justify'].includes(String(v));
    if (k === 'fontSize') return typeof v === 'string' && /^(1[0-9]|[2-6][0-9]|7[0-2])px$/.test(v);
    if (k === 'indent') return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 6;
    if (k === 'checked') return typeof v === 'boolean';
    if (['colspan','rowspan','start'].includes(k)) return typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= 1000;
    if (k === 'language') return typeof v === 'string' && v.length <= 50;
    return false;
  }));
}
function sanitizeNode(node: unknown, depth = 0): Record<string, unknown> | null {
  if (!record(node) || typeof node.type !== 'string' || !nodes.includes(node.type) || depth > 30) return null;
  if (node.type === 'text') {
    if (typeof node.text !== 'string' || !node.text) return null;
    const safeMarks = Array.isArray(node.marks) ? node.marks.filter(m => record(m) && typeof m.type === 'string' && marks.includes(m.type)).flatMap(m => {
      if (m.type === 'link' && (!record(m.attrs) || !safeLink(m.attrs.href))) return [];
      return [{type:m.type,...(record(m.attrs) ? {attrs:cleanAttrs(m.attrs,m.type)} : {})}];
    }) : [];
    return {type:'text',text:node.text.slice(0,1000000),...(safeMarks.length ? {marks:safeMarks} : {})};
  }
  const attrs = cleanAttrs(node.attrs, node.type);
  if (node.type === 'image' && !attrs.src) return null;
  if (node.type === 'sheetReference') return attrs.sheetId?{type:'sheetReference',attrs}:null;
  if (node.type === 'chart') return attrs.data ? {type:'chart',attrs} : null;
  const content = Array.isArray(node.content) ? node.content.slice(0,10000).map(n => sanitizeNode(n,depth+1)).filter(Boolean) : [];
  return {type:node.type,...(Object.keys(attrs).length ? {attrs} : {}),...(content.length ? {content} : {})};
}
export function sanitizeDocument(value: unknown): object {
  const node = sanitizeNode(value); return node?.type === 'doc' ? repairDocument(node as SafeNode) : document();
}
export function normalizeVault(value: unknown): Vault {
  if (!record(value) || value.version !== 1 || !Array.isArray(value.folders) || !Array.isArray(value.notes)) return empty();
  const uniqueRecords = (items: unknown[]) => items.filter((x,i) => record(x) && validName(x.id) && items.findIndex(y => record(y) && y.id === x.id) === i) as Record<string,unknown>[];
  const candidates = uniqueRecords(value.folders.slice(0,2000)).filter(f => validName(f.name));
  const validParent = (f: Record<string,unknown>, trail: string[] = []): boolean => f.parentId === null || (typeof f.parentId === 'string' && trail.length < 32 && !trail.includes(f.id as string) && candidates.some(p => p.id === f.parentId && validParent(p,[...trail,f.id as string])));
  const folders: Folder[] = candidates.filter(f => validParent(f)).map(f => ({id:f.id as string,name:(f.name as string).trim(),parentId:f.parentId as string|null}));
  // Invalid handwriting must stop recovery instead of silently becoming an empty text note.
  for(const candidate of value.notes){if(record(candidate)&&(candidate.kind==='notebook'||candidate.notebook!==undefined)){if(candidate.kind!=='notebook'||!validName(candidate.id)||!validName(candidate.title)||!record(candidate.content)||!Number.isFinite(candidate.createdAt)||!Number.isFinite(candidate.updatedAt))throw new Error('Unsupported handwriting record.');validateNotebook(candidate.notebook);}}
  for(const candidate of value.notes){if(record(candidate)&&candidate.embeddedSheets!==undefined)validateEmbeddedSheets(candidate.embeddedSheets);}
  const notes: Note[] = uniqueRecords(value.notes.slice(0,5000)).filter(n => validName(n.title) && !folders.some(f => f.id === n.id) && record(n.content) && typeof n.createdAt === 'number' && Number.isFinite(n.createdAt) && typeof n.updatedAt === 'number' && Number.isFinite(n.updatedAt)).map(n => ({id:n.id as string,title:(n.title as string).trim(),folderId:folders.some(f => f.id === n.folderId) ? n.folderId as string : null,content:sanitizeDocument(n.content),createdAt:n.createdAt as number,updatedAt:n.updatedAt as number,...(typeof n.starred === 'boolean' ? {starred:n.starred} : {}),...(isNoteIcon(n.icon)?{icon:n.icon}:{}),...(isNoteColor(n.iconColor)?{iconColor:n.iconColor}:{}),...(n.embeddedSheets!==undefined?{embeddedSheets:validateEmbeddedSheets(n.embeddedSheets)}:{}),...(n.kind==='notebook'?{kind:'notebook' as const,notebook:{...validateNotebook(n.notebook),title:(n.title as string).trim()}}:n.kind==='note'?{kind:'note' as const}:{})}));
  return {version:1,folders,notes,activeNoteId:notes.some(n => n.id === value.activeNoteId) ? value.activeNoteId as string : notes[0]?.id ?? null};
}
export const serializeVault = (v: Vault): string => JSON.stringify(v);
export function exportNoteFilename(title: string): string { return (title.replace(/[\\/\u0000-\u001f<>:"|?*]/g,'_').replace(/^\.+/,'').trim().slice(0,150) || 'Untitled') + '.json'; }
