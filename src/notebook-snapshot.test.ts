import {expect,it} from 'vitest';
import {createNotebookNote,updateNotebookSnapshot,type Vault} from './vault';
import {createNotebook} from './handwriting/model';
const empty:Vault={version:1,notes:[],folders:[],activeNoteId:null};
it('retains immutable ink objects on the synchronous writing path',()=>{
 const initial=createNotebookNote(empty,'Writing',null),note=initial.notes[0],book=note.notebook!;
 const next={...book,pages:[{...book.pages[0],bookmarked:true}]};
 const updated=updateNotebookSnapshot(initial,note.id,next,123);
 expect(updated.notes[0].notebook).toBe(next);expect(updated.notes[0].notebook!.pages[0]).toBe(next.pages[0]);expect(initial.notes[0].notebook).toBe(book);expect(updated.notes[0].updatedAt).toBe(123);
});
it('rejects snapshots from a different notebook session',()=>{
 const initial=createNotebookNote(empty,'Writing',null);
 expect(()=>updateNotebookSnapshot(initial,initial.notes[0].id,createNotebook())).toThrow('session');
});
it('retains the parent notebook title when accepting a current writing snapshot',()=>{
 const initial=createNotebookNote(empty,'Renamed notebook',null),note=initial.notes[0],book=note.notebook!;
 const updated=updateNotebookSnapshot(initial,note.id,{...book,title:'Old title'});
 expect(updated.notes[0].notebook!.title).toBe('Renamed notebook');expect(updated.notes[0].notebook!.pages).toBe(book.pages);
});
