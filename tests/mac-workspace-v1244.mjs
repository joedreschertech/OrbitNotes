import {_electron,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'joenotes-workspace-mac-'));
const app=await _electron.launch({executablePath:'/Applications/OrbitNotes.app/Contents/MacOS/OrbitNotes',env:{...process.env,JOENOTES_TEST_DATA_DIR:directory}});
try{
 const page=await app.firstWindow();
 expect(await app.evaluate(({app})=>app.getVersion())).toBe('1.24.4');
 await app.evaluate(({ipcMain})=>{
  ipcMain.removeHandler('ai:request');
  ipcMain.handle('ai:request',(_event,request)=>{
   if(!request.workspace?.notes.some(note=>note.id==='welcome'))throw new Error('Missing workspace metadata');
   return {ok:true,reply:'I can set up this notebook.',placement:'reply',model:'test',provider:'test',workspaceActions:[{type:'create_notebook',title:'Native test notebook',folderId:'learning'}]};
  });
 });
 await page.getByRole('button',{name:'Show AI assistant'}).click();
 await page.getByRole('textbox',{name:'Ask AI'}).fill('Make a notebook called Native test notebook in Learning.');
 await page.getByRole('button',{name:'Send to AI'}).click();
 await expect(page.getByRole('region',{name:'Proposed workspace changes'})).toContainText('Native test notebook');
 await page.getByRole('button',{name:'Apply changes'}).click();
 await expect(page.getByText('Workspace updated.',{exact:true})).toBeVisible();
 await expect.poll(async()=>JSON.parse(await fs.readFile(path.join(directory,'vault.json'),'utf8')).notes.find(note=>note.title==='Native test notebook')?.kind).toBe('notebook');
 console.log('Installed Mac workspace assistant preview, native IPC, apply and disk persistence passed');
}finally{await app.close();await fs.rm(directory,{recursive:true,force:true});}
