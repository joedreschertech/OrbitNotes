import {createRequire} from 'node:module';
import {describe,expect,it} from 'vitest';
import {createNote,duplicateNote,normalizeVault,serializeVault,updateNote,type Vault} from './vault';
import {validateStoredVault} from './local-vault';
import {addEmbeddedSheet,deleteEmbeddedSheet,updateEmbeddedSheet,validateEmbeddedSheets} from './sheets-model';
import {encodeWorkspace,decodeWorkspace} from './cloud/codec';
const require=createRequire(import.meta.url);
const {validateVault}=require('../desktop/storage.cjs');
const empty:Vault={version:1,folders:[],notes:[],activeNoteId:null};
const image='data:image/png;base64,iVBORw0KGgo=';
const fixture=()=>addEmbeddedSheet(createNote(empty,'Economics',null,'note',1),'note','Supply','sheet',2);

describe('embedded sheet persistence',()=>{
 it('creates an immutable blank workbook record owned by a text note',()=>{
  const vault=createNote(empty,'Economics',null,'note',1);
  const next=addEmbeddedSheet(vault,'note','Supply','sheet',2);
  expect(vault.notes[0].embeddedSheets).toBeUndefined();
  expect(next.notes[0].embeddedSheets).toEqual([{id:'sheet',title:'Supply',format:'ods',data:'',updatedAt:2}]);
  expect(()=>addEmbeddedSheet(next,'note','Again','sheet',3)).toThrow();
  expect(()=>addEmbeddedSheet(next,'missing','Again')).toThrow();
 });
 it('retains sheet references and full workbook data through browser and native validation',()=>{
  const saved=updateEmbeddedSheet(fixture(),'note','sheet',{data:'UEsDBAoAAAA=',previews:[{name:'Sheet1',image}]},4);
  const withReference={...saved,notes:saved.notes.map(note=>({...note,content:{type:'doc',content:[{type:'sheetReference',attrs:{sheetId:'sheet'}}]}}))};
  const raw=serializeVault(withReference);
  expect(validateStoredVault(JSON.parse(raw))).toEqual(withReference);
  expect(validateVault(raw)).toEqual(withReference);
  expect(normalizeVault(JSON.parse(raw))).toEqual(withReference);
 });
 it('deletes the workbook and all its links from the owning note only',()=>{
  const saved=updateNote(fixture(),'note',{content:{type:'doc',content:[
   {type:'paragraph',content:[{type:'text',text:'Keep this'}]},
   {type:'sheetReference',attrs:{sheetId:'sheet'}},
   {type:'blockquote',content:[{type:'sheetReference',attrs:{sheetId:'sheet'}}]},
  ]}});
  const duplicated=duplicateNote(saved,'note','copy');
  const next=deleteEmbeddedSheet(duplicated,'note','sheet');
  expect(next.notes[0].embeddedSheets).toEqual([]);
  expect(next.notes[0].content).toEqual({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Keep this'}]}]});
  expect(next.notes[1]).toBe(duplicated.notes[1]);
  expect(deleteEmbeddedSheet(next,'note','sheet')).toBe(next);
 });
 it('round trips the workbook and previews through cloud compression',async()=>{
  const saved=updateEmbeddedSheet(fixture(),'note','sheet',{data:'UEsDBAoAAAA=',previews:[{name:'Sheet1',image}]},4);
  expect((await decodeWorkspace(await encodeWorkspace(saved),2)).vault).toEqual(saved);
 });
 it('duplicates a note with an independent complete workbook snapshot',()=>{
  const saved=updateEmbeddedSheet(fixture(),'note','sheet',{data:'UEsDBAoAAAA=',previews:[{name:'Sheet1',image}]},4);
  const next=duplicateNote(saved,'note','copy',5);
  expect(next.notes[1].embeddedSheets).toEqual(saved.notes[0].embeddedSheets);
  expect(next.notes[1].embeddedSheets).not.toBe(saved.notes[0].embeddedSheets);
  expect(updateEmbeddedSheet(next,'copy','sheet',{title:'Changed'},6).notes[0].embeddedSheets?.[0].title).toBe('Supply');
 });
 it('rejects damaged imported workbook records instead of dropping them',()=>{
  const bad={...fixture(),notes:fixture().notes.map(note=>({...note,embeddedSheets:[{id:'sheet',title:'Supply',format:'ods',data:'not workbook data',updatedAt:1}]}))};
  expect(()=>normalizeVault(bad)).toThrow();
  expect(()=>validateVault(JSON.stringify(bad))).toThrow();
  expect(()=>validateEmbeddedSheets([{id:'x',title:'x',format:'ods',data:'',updatedAt:1},{id:'x',title:'x',format:'ods',data:'',updatedAt:1}])).toThrow();
 });
 it('rejects active preview formats and oversized or invalid metadata',()=>{
  for(const patch of [{previews:[{name:'Sheet1',image:'data:image/svg+xml;base64,PHN2Zz4='}]},{title:' '},{data:'https://example.org/book.ods'}]){
   expect(()=>updateEmbeddedSheet(fixture(),'note','sheet',patch,5)).toThrow();
  }
  expect(()=>updateEmbeddedSheet(fixture(),'note','sheet',{},NaN)).toThrow();
  expect(()=>updateEmbeddedSheet(fixture(),'note','sheet',{id:'overridden'} as never,5)).toThrow();
 });
});
