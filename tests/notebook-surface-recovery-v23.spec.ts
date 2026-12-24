import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
import {createPage} from '../src/handwriting/model';
const frame=(page:Page)=>page.frameLocator('iframe.notebook-frame');
async function stored(page:Page){return page.evaluate(()=>new Promise<Vault>((resolve,reject)=>{const request=indexedDB.open('joenotes-vault',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,get=db.transaction('vault').objectStore('vault').get('current');get.onsuccess=()=>{resolve(get.result);db.close();};get.onerror=()=>reject(get.error);};}));}
test.beforeEach(async({page})=>{
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Saved pages with ink',null,'surface-recovery',1);
 vault.notes[0].notebook!.pages=Array.from({length:4},(_,index)=>({...createPage('blank'),id:`saved-page-${index}`,strokes:[{id:`saved-ink-${index}`,tool:'pen' as const,penStyle:'ballpoint' as const,color:'#ff0000',width:6,opacity:1,points:[{x:150,y:200,pressure:.5,time:1},{x:400,y:240,pressure:.5,time:2}]}]}));
 await page.addInitScript(vault=>{if(!sessionStorage.getItem('surface-seeded')){sessionStorage.setItem('surface-seeded','1');localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));}localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({tool:'pen',scribbleErase:false,circleLasso:false,holdToShape:false,stabilization:0}));},vault);
 await page.goto('/');await expect(frame(page).getByTestId('ink-canvas').first()).toBeVisible();
});
const redPixels=(page:Page)=>frame(page).getByTestId('ink-base').first().evaluate(element=>{const canvas=element as HTMLCanvasElement,data=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;let red=0;for(let i=0;i<data.length;i+=4)if(data[i]>180&&data[i+1]<60&&data[i+2]<60)red++;return red;});
test('a restored canvas redraws saved handwriting without switching notes or backups',async({page})=>{
 await expect.poll(()=>redPixels(page)).toBeGreaterThan(100);
 await frame(page).getByTestId('ink-base').first().evaluate(element=>{const canvas=element as HTMLCanvasElement;canvas.dispatchEvent(new Event('contextlost',{cancelable:true}));canvas.getContext('2d')!.clearRect(0,0,canvas.width,canvas.height);canvas.dispatchEvent(new Event('contextrestored'));});
 await expect.poll(()=>redPixels(page)).toBeGreaterThan(100);
 expect((await stored(page)).notes[0].notebook!.pages.map(page=>page.strokes.length)).toEqual([1,1,1,1]);
});
test('unvisited page ink stays attached to every saved page through writing and reopening',async({page})=>{
 expect((await stored(page)).notes[0].notebook!.pages.map(page=>page.strokes.length)).toEqual([1,1,1,1]);
 const canvas=frame(page).getByTestId('ink-canvas').first();await canvas.evaluate(element=>{const rect=element.getBoundingClientRect();element.setPointerCapture=()=>{};element.hasPointerCapture=()=>false;for(const [type,x,y]of[['pointerdown',200,350],['pointermove',250,370],['pointerup',300,350]] as const)element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:555,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+y*rect.height/1344}));});
 await page.reload();await expect(frame(page).getByTestId('ink-canvas').first()).toBeVisible();
 await expect.poll(async()=>(await stored(page)).notes[0].notebook!.pages.map(page=>page.strokes.length)).toEqual([2,1,1,1]);
 await frame(page).locator('[data-page-id="saved-page-3"]').evaluate(element=>element.scrollIntoView({block:'start'}));
 await expect.poll(async()=>frame(page).locator('[data-page-id="saved-page-3"]').getByTestId('ink-base').evaluate(element=>{const c=element as HTMLCanvasElement,d=c.getContext('2d')!.getImageData(0,0,c.width,c.height).data;let red=0;for(let i=0;i<d.length;i+=4)if(d[i]>180&&d[i+1]<60&&d[i+2]<60)red++;return red;})).toBeGreaterThan(100);
});
