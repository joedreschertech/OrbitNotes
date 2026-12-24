import {describe,it,expect} from 'vitest';
import {createNote,normalizeVault,serializeVault,updateNote,type Vault} from '../src/vault';
import {createRequire} from 'node:module';
import {NOTE_ICON_IDS,NOTE_COLOR_IDS} from '../src/note-identity';
const {validateVault}=createRequire(import.meta.url)('../desktop/storage.cjs');
const empty:Vault={version:1,folders:[],notes:[],activeNoteId:null};
describe('note identity metadata',()=>{
 it('retains the chosen icon and color through frontend and native persistence',()=>{
  const created=createNote(empty,'Economics',null,'econ',1);
  const changed=updateNote(created,'econ',{icon:'chart-line',iconColor:'teal'},2);
  expect(created.notes[0]).not.toHaveProperty('icon');
  const restored=normalizeVault(validateVault(serializeVault(changed)));
  expect(restored.notes[0]).toMatchObject({icon:'chart-line',iconColor:'teal',title:'Economics'});
 });
 it('keeps legacy notes valid without metadata',()=>{
  const created=createNote(empty,'Notes',null,'note',1);
  expect(normalizeVault(validateVault(serializeVault(created))).notes[0]).toEqual(created.notes[0]);
 });
 it('accepts every curated icon and palette color in native saves',()=>{
  const created=createNote(empty,'Notes',null,'note',1);
  for(const icon of NOTE_ICON_IDS)for(const iconColor of NOTE_COLOR_IDS){
   const value=updateNote(created,'note',{icon,iconColor});
   expect(validateVault(serializeVault(value)).notes[0]).toMatchObject({icon,iconColor});
  }
 });
 it('rejects untrusted icon identifiers and colors at edit and native boundaries',()=>{
  const created=createNote(empty,'Notes',null,'note',1);
  for(const patch of [{icon:'<script>'},{iconColor:'url(https://tracking.test)'}]){
   expect(()=>updateNote(created,'note',patch as never)).toThrow();
   expect(()=>validateVault(JSON.stringify({...created,notes:[{...created.notes[0],...patch}]}))).toThrow();
  }
 });
 it('repairs invalid imported metadata without discarding note contents',()=>{
  const created=createNote(empty,'Notes',null,'note',1);
  expect(normalizeVault({...created,notes:[{...created.notes[0],icon:'unknown',iconColor:'#bad'}]}).notes[0]).toEqual(created.notes[0]);
 });
});
