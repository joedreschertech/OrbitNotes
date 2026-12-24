import {_electron,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'joenotes-ai-test-'));
const note={id:'book',title:'Notebook test',folderId:null,createdAt:1,updatedAt:1,kind:'notebook',content:{type:'doc',content:[{type:'paragraph'}]},notebook:{id:'book',title:'Notebook test',version:1,updatedAt:new Date(1).toISOString(),pages:[{id:'page',paper:'blank',bookmarked:false,texts:[],strokes:[{id:'ink',tool:'pen',penStyle:'ballpoint',color:'#17191d',width:4,opacity:1,points:[{x:100,y:100,pressure:.5,time:1},{x:160,y:130,pressure:.5,time:2}]}]}]}};
await fs.writeFile(path.join(directory,'vault.json'),JSON.stringify({version:1,folders:[],activeNoteId:'book',notes:[note]}));
const app=await _electron.launch({executablePath:'/private/tmp/joenotes-v243-native/OrbitNotes.app/Contents/MacOS/OrbitNotes',env:{...process.env,JOENOTES_TEST_DATA_DIR:directory}});
try{
 const page=await app.firstWindow();
 await expect(page.frameLocator('.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
 await page.getByRole('button',{name:'Show AI assistant'}).click();
 await expect(page.getByRole('textbox',{name:'Ask AI'})).toBeVisible();
 await page.evaluate(()=>{
  // Count generated attachment requests through the same IPC bridge used by the panel.
  window.addEventListener('joenotes:ai-context',event=>{if(event.detail.handwriting)document.body.dataset.receivedNotebookPage=event.detail.handwriting.pageId;});
  window.dispatchEvent(new CustomEvent('joenotes:ai-request-context'));
 });
 await expect(page.locator('body')).toHaveAttribute('data-received-notebook-page','page');
 // Synthetic data and credentials, with the actual provider transport covered separately.
 await page.getByRole('textbox',{name:'Ask AI'}).fill('Read this page');
 await page.getByRole('button',{name:'Send to AI'}).click();
 await expect(page.getByText('Connect NVIDIA or Groq to start using AI.')).toBeVisible();
 await expect(page.getByRole('textbox',{name:'Ask AI'})).toHaveValue('Read this page');
 expect(await app.evaluate(({app})=>app.getVersion())).toBe('1.24.3');
 console.log('Mac package: notebook canvas, live page context, send and retained draft passed');
}finally{await app.close();await fs.rm(directory,{recursive:true,force:true});}
