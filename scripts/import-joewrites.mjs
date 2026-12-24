import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);
const {validateVault,saveVault}=require('../desktop/storage.cjs');
const {validateNotebook}=require('../desktop/notebook-validation.cjs');
const [vaultPath,notebookPath]=process.argv.slice(2);
if(!vaultPath||!notebookPath||!path.isAbsolute(vaultPath)||!path.isAbsolute(notebookPath))throw new Error('Supply absolute OrbitNotes vault and JoeWrites notebook paths.');
const vault=validateVault(await fs.readFile(vaultPath,'utf8'));
const notebook=validateNotebook(JSON.parse(await fs.readFile(notebookPath,'utf8')));
if(vault.notes.some(note=>note.kind==='notebook'&&note.notebook?.id===notebook.id)){
 console.log('This JoeWrites notebook is already in OrbitNotes.');
}else{
 const result=await build({entryPoints:[path.resolve('src/vault.ts')],bundle:true,write:false,format:'esm',platform:'node'});
 const {createNotebookNote,updateNote}=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
 const created=createNotebookNote(vault,(notebook.title||'JoeWrites notebook').slice(0,200));
 const imported=updateNote(created,created.activeNoteId,{notebook});
 const backup=`${vaultPath}.before-joewrites-import-${Date.now()}`;
 await fs.copyFile(vaultPath,backup);
 saveVault(path.dirname(vaultPath),JSON.stringify(imported));
 console.log(JSON.stringify({imported:true,preservedExistingRecords:vault.notes.length,importedPages:notebook.pages.length,importedStrokes:notebook.pages.reduce((sum,page)=>sum+page.strokes.length,0),backup}));
}
