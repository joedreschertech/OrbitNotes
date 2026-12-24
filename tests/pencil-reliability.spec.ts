import {test,expect} from '@playwright/test';
import type {Vault} from '../src/vault';
const initial={version:1,folders:[],notes:[{id:'note',title:'Baseline',folderId:null,content:{type:'doc',content:[{type:'paragraph'}]},createdAt:1,updatedAt:1}],activeNoteId:'note'};
test.beforeEach(async({page})=>{
 await page.addInitScript(vault=>{localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({stylusOnly:true,stabilization:0,holdToShape:false,circleLasso:false,scribbleErase:true}));},initial);
 await page.goto('/');await page.getByRole('button',{name:'New notebook',exact:true}).first().click();
 await page.getByRole('dialog').getByLabel('Notebook title',{exact:true}).fill('Pencil reliability');await page.getByRole('button',{name:'Create notebook',exact:true}).click();
 await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
});
async function strokes(page:import('@playwright/test').Page){return page.evaluate(()=>new Promise<number>((resolve,reject)=>{const request=indexedDB.open('joenotes-vault',1);request.onsuccess=()=>{const db=request.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{const vault=read.result as Vault;resolve(vault.notes.find(n=>n.title==='Pencil reliability')!.notebook!.pages[0].strokes.length);db.close();};read.onerror=()=>reject(read.error);};request.onerror=()=>reject(request.error);}));}
test('delayed capture loss from the preceding letter cannot end the next Pencil letter',async({page})=>{
 await page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first().evaluate(element=>{
  const rect=element.getBoundingClientRect(),surface=element as HTMLCanvasElement;surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;surface.releasePointerCapture=()=>{};
  const send=(type:string,x:number,y:number)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:81,pointerType:'pen',button:0,buttons:type==='pointerup'||type==='lostpointercapture'?0:1,pressure:.5,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344}));
  for(let i=0;i<24;i++){const x=100+i*20;send('pointerdown',x,200);send('lostpointercapture',x,200);send('pointermove',x+6,225);send('pointerup',x+12,200);}
 });
 await expect.poll(()=>strokes(page)).toBe(24);
 // Complete letters retain movement, not merely the first contact dot.
 const raw=await page.evaluate(()=>new Promise<any>(resolve=>{const request=indexedDB.open('joenotes-vault',1);request.onsuccess=()=>{const db=request.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve(read.result);db.close();};};}));
 expect(raw.notes.find((n:any)=>n.title==='Pencil reliability').notebook.pages[0].strokes.every((s:any)=>s.points.length>=3)).toBe(true);
 await page.reload();await expect.poll(()=>strokes(page)).toBe(24);
});
test('a fresh Pencil contact commits interrupted ink and immediately accepts the next letter',async({page})=>{
 await page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first().evaluate(element=>{
  const rect=element.getBoundingClientRect(),surface=element as HTMLCanvasElement;surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;surface.releasePointerCapture=()=>{};
  const send=(type:string,id:number,x:number)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:id,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.x+x*rect.width/816,clientY:rect.y+200*rect.height/1344}));
  send('pointerdown',81,100);send('pointermove',81,130);
  send('pointerdown',82,160);send('pointermove',82,180);send('pointerup',82,190);
 });
 await expect.poll(()=>strokes(page)).toBe(2);
});
