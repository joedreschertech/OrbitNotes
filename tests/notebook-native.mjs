import {_electron,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'joenotes-notebook-native-'));
const executable=path.join(os.homedir(),'.cache','joenotes-build','OrbitNotes.app','Contents','MacOS','OrbitNotes');
const stored=async()=>JSON.parse(await fs.readFile(path.join(directory,'vault.json'),'utf8'));
let app;
async function launch(){app=await _electron.launch({executablePath:executable,env:{...process.env,JOENOTES_TEST_DATA_DIR:directory}});const page=await app.firstWindow();await expect(page.getByRole('button',{name:'New notebook',exact:true})).toBeVisible();return page;}
try{
 let page=await launch();const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.getByRole('button',{name:'New notebook',exact:true}).click();await page.locator('#new-name').fill('Native integrated notebook');await page.getByRole('button',{name:'Create notebook',exact:true}).click();
 const frame=page.frameLocator('.notebook-frame');await expect(frame.getByTestId('ink-canvas').first()).toBeVisible();
 await frame.getByTestId('ink-canvas').first().evaluate(element=>{
  const r=element.getBoundingClientRect();element.setPointerCapture=()=>{};element.hasPointerCapture=()=>false;
  const event=(type,x,y)=>element.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:8,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.6,clientX:r.x+x*r.width/816,clientY:r.y+y*r.height/1344}));
  for(let i=0;i<24;i++){const x=160+i%6*70,y=220+Math.floor(i/6)*60;event('pointerdown',x,y);event('pointermove',x+30,y+10);event('pointerup',x+40,y);}
 });
 await expect.poll(async()=> (await stored()).notes.find(note=>note.kind==='notebook')?.notebook.pages[0].strokes.length).toBe(24);
 const before=(await stored()).notes.find(note=>note.kind==='notebook');
 await page.getByRole('button',{name:'New note',exact:false}).first().click();await page.locator('#new-name').fill('Native text still works');await page.getByRole('button',{name:'Create note',exact:true}).click();await page.locator('.note-editor').fill('A text note alongside my handwritten notebook.');
 await page.getByRole('button',{name:'Native integrated notebook',exact:true}).first().click();await expect(page.frameLocator('.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
 expect((await stored()).notes.find(note=>note.id===before.id).notebook.pages[0].strokes).toEqual(before.notebook.pages[0].strokes);
 await app.close();app=null;page=await launch();await expect(page.frameLocator('.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
 expect((await stored()).notes.find(note=>note.id===before.id).notebook.pages[0].strokes).toEqual(before.notebook.pages[0].strokes);
 await page.getByRole('button',{name:'Workspace settings',exact:true}).click();await expect(page.getByRole('region',{name:'Supabase sync'})).toBeVisible();
 await page.getByRole('button',{name:'Close dialog',exact:true}).click();await fs.mkdir('verification',{recursive:true});await page.screenshot({path:'verification/integrated-native.png'});
 expect(errors).toEqual([]);const report={passed:true,checks:['packaged native iframe editor','24 rapid ink strokes','native validated disk save','text and notebook switching','close and relaunch persistence','Supabase settings available'],rendererErrors:errors};await fs.writeFile('verification/integrated-native.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{if(app)await app.close();}
