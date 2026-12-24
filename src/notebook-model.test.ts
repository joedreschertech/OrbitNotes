import {describe,it,expect} from 'vitest';
import {createNote,createNotebookNote,duplicateNote,normalizeVault,serializeVault,updateNote,type Vault} from './vault';
import {notePreview,previewKey} from './folder-overview';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {validateVault,MAX_BYTES}=require('../desktop/storage.cjs');
const empty=():Vault=>({version:1,folders:[],notes:[],activeNoteId:null});
const stroke={id:'stroke',tool:'pen' as const,color:'#243249',width:2.4,opacity:1,penStyle:'fountain' as const,shape:'angle' as const,points:[{x:1,y:2,pressure:.7,time:1,tiltX:20,tiltY:-10},{x:20,y:2,pressure:.5,time:2},{x:20,y:40,pressure:.8,time:3}]};
function written(){const v=createNotebookNote(empty(),'Handwriting',null,'notebook',100),book=v.notes[0].notebook!;return updateNote(v,'notebook',{notebook:{...book,pages:[{...book.pages[0],strokes:[stroke]}]}},200);}
describe('first class handwriting notebooks',()=>{
 it('creates a named legal notebook without converting ordinary notes',()=>{
  const original=createNote(empty(),'Typed',null,'typed',1),next=createNotebookNote(original,'Handwriting',null,'hand',2);
  expect(next.notes[0]).toEqual(original.notes[0]);expect(next.notes[1]).toMatchObject({kind:'notebook',title:'Handwriting',icon:'notebook',notebook:{title:'Handwriting',pages:[{paper:'legal',strokes:[]}]}});expect(original.notes).toHaveLength(1);
 });
 it('preserves every stroke and all metadata in renderer and native round trips',()=>{
  const v=written(),raw=serializeVault(v);expect(normalizeVault(JSON.parse(raw))).toEqual(v);expect(validateVault(raw)).toEqual(v);expect(MAX_BYTES).toBe(128*1024*1024);
  expect(v.notes[0].notebook!.pages[0].strokes[0]).toEqual(stroke);
 });
 it('renames both the notebook record and editable book, and rejects malformed ink',()=>{
  const original=written(),renamed=updateNote(original,'notebook',{title:'New title'});
  expect(renamed.notes[0].notebook!.title).toBe('New title');expect(original.notes[0].title).toBe('Handwriting');
  const malformed={...original.notes[0].notebook!,pages:[{...original.notes[0].notebook!.pages[0],strokes:[{...stroke,points:[{x:NaN,y:0,pressure:.5,time:0}]}]}]};
  expect(()=>updateNote(original,'notebook',{notebook:malformed})).toThrow();
  expect(()=>normalizeVault({...original,notes:[{...original.notes[0],notebook:malformed}]})).toThrow();
  expect(()=>validateVault(JSON.stringify({...original,notes:[{...original.notes[0],notebook:malformed}]}))).toThrow();
 });
 it('does not permit handwritten data on text notes or a missing notebook payload',()=>{
  const v=createNote(empty(),'Typed',null,'typed');expect(()=>updateNote(v,'typed',{notebook:written().notes[0].notebook})).toThrow();
  const broken={...written(),notes:[{...written().notes[0],notebook:undefined}]};expect(()=>normalizeVault(broken)).toThrow();expect(()=>validateVault(JSON.stringify(broken))).toThrow();
 });
 it('duplicates independent notebook pages and ink while preserving full fidelity',()=>{
  const original=written(),result=duplicateNote(original,'notebook','copy',400),copy=result.notes[1];
  expect(copy.kind).toBe('notebook');expect(copy.title).toBe('Handwriting (copy)');expect(copy.notebook!.id).not.toBe(original.notes[0].notebook!.id);
  expect(copy.notebook!.pages[0]).not.toBe(original.notes[0].notebook!.pages[0]);expect(copy.notebook!.pages[0].strokes).toEqual(original.notes[0].notebook!.pages[0].strokes);
  expect(result.activeNoteId).toBe('copy');expect(()=>duplicateNote(original,'missing')).toThrow();
 });
 it('previews notebook page and stroke counts and changes keys when ink changes',()=>{
  const blank=createNotebookNote(empty(),'Handwriting',null,'notebook'),ink=written();
  expect(notePreview(ink.notes[0])).toBe('Notebook · 1 page · 1 stroke');expect(previewKey(blank.notes[0])).not.toBe(previewKey(ink.notes[0]));
 });
});
