import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
const initial=()=>createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Rapid durable writing',null);
async function open(page:Page){
 await page.addInitScript(value=>localStorage.setItem('joenotes.vault.v1',JSON.stringify(value)),initial());
 await page.goto('/');const canvas=page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first();await expect(canvas).toBeVisible();return canvas;
}
async function stored(page:Page){return page.evaluate(()=>new Promise<Vault>((resolve,reject)=>{const request=indexedDB.open('joenotes-vault',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve(read.result);db.close();};read.onerror=()=>reject(read.error);};}));}
test('rapid strokes coalesce database work and the final stroke survives immediate reload',async({page})=>{
 await page.clock.install();const canvas=await open(page);await page.clock.runFor(1500);
 await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;(window as unknown as {vaultWrites:number}).vaultWrites=0;IDBObjectStore.prototype.put=function(value,key){if(this.name==='vault')(window as unknown as {vaultWrites:number}).vaultWrites++;return put.call(this,value,key);};});
 await canvas.evaluate(element=>{
  const rect=element.getBoundingClientRect();element.setPointerCapture=()=>{};element.hasPointerCapture=()=>false;element.releasePointerCapture=()=>{};
  for(let i=0;i<30;i++)for(const [type,offset] of [['pointerdown',0],['pointermove',6],['pointerup',12]] as const){const x=160+(i%10)*40+offset,y=250+Math.floor(i/10)*50;element.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:100+i,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344}));}
 });
 expect(await page.evaluate(()=>(window as unknown as {vaultWrites:number}).vaultWrites)).toBe(0);
 await page.reload();await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
 await expect.poll(async()=>(await stored(page)).notes[0].notebook?.pages[0].strokes.length).toBe(30);
});

test('switching notebooks while the final stroke is pending keeps both notebooks durable',async({page})=>{
 const other=createNotebookNote(initial(),'Other notebook',null),writing=other.notes.find(note=>note.title==='Rapid durable writing')!;
 await page.addInitScript(value=>localStorage.setItem('joenotes.vault.v1',JSON.stringify(value)),{...other,activeNoteId:writing.id});
 await page.goto('/');const canvas=page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first();await expect(canvas).toBeVisible();
 await canvas.evaluate(element=>{const rect=element.getBoundingClientRect();element.setPointerCapture=()=>{};element.hasPointerCapture=()=>false;element.releasePointerCapture=()=>{};for(const [type,x] of [['pointerdown',160],['pointermove',180],['pointerup',200]] as const)element.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:88,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.x+x*rect.width/816,clientY:rect.y+260*rect.height/1344}));});
 await page.getByRole('button',{name:'Other notebook',exact:true}).click();await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Other notebook');
 await page.reload();await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Other notebook');
 await expect.poll(async()=>(await stored(page)).notes.find(note=>note.id===writing.id)?.notebook?.pages[0].strokes.length).toBe(1);
 await page.getByRole('button',{name:'Rapid durable writing',exact:true}).click();await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Rapid durable writing');
 expect((await stored(page)).notes.find(note=>note.title==='Other notebook')?.notebook?.pages[0].strokes).toHaveLength(0);
});
