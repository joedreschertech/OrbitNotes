import {it,expect} from 'vitest';
import {mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createNote,createNotebookNote,type Vault} from '../src/vault';

it('imports a complete JoeWrites notebook once and preserves existing records and backup',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'joenotes-import-'));
 const vaultPath=join(directory,'vault.json'),bookPath=join(directory,'notebook.json');
 const empty:Vault={version:1,folders:[],notes:[],activeNoteId:null};
 const existing=createNote(empty,'Existing text',null,'existing',1);
 const notebook=createNotebookNote(empty,'Handwriting',null,'source',2).notes[0].notebook!;
 const stroke={id:'ink',tool:'pen',color:'#243249',width:2,opacity:1,penStyle:'ballpoint',points:[{x:120,y:200,pressure:.6,time:1,tiltX:14,tiltY:3},{x:180,y:210,pressure:.8,time:2}]};
 const written={...notebook,pages:[{...notebook.pages[0],strokes:[stroke]}]};
 await writeFile(vaultPath,JSON.stringify(existing));await writeFile(bookPath,JSON.stringify(written));
 const run=()=>execFileSync(process.execPath,[resolve('scripts/import-joewrites.mjs'),vaultPath,bookPath],{encoding:'utf8'});
 const result=JSON.parse(run()),saved=JSON.parse(await readFile(vaultPath,'utf8'));
 expect(saved.notes[0]).toEqual(existing.notes[0]);
 expect(saved.notes[1].notebook).toEqual(written);
 expect(JSON.parse(await readFile(result.backup,'utf8'))).toEqual(existing);
 expect(run()).toContain('already in OrbitNotes');
 expect(JSON.parse(await readFile(vaultPath,'utf8'))).toEqual(saved);
});
