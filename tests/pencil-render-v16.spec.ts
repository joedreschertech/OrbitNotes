import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
import type {Stroke} from '../src/handwriting/types';

const OLD_STROKES=300;
const notebook=(page:Page)=>page.frameLocator('iframe.notebook-frame');
const input=(page:Page)=>notebook(page).getByTestId('ink-canvas');
function initial(){
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Retina stream',null,'retina-book',1);
 vault.notes[0].notebook!.pages[0].strokes=Array.from({length:OLD_STROKES},(_,i):Stroke=>({id:`old-${i}`,tool:'pen',penStyle:'ballpoint',color:'#243249',width:1.5,opacity:1,points:[{x:140+i%20*25,y:170+Math.floor(i/20)*35,pressure:.5,time:1},{x:153+i%20*25,y:180+Math.floor(i/20)*35,pressure:.5,time:2}]}));
 return vault;
}
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 await page.addInitScript(vault=>{
  if(!localStorage.getItem('joenotes.vault.v1'))localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));
  localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({stylusOnly:true,stabilization:0,holdToShape:false,circleLasso:false,scribbleErase:false,tool:'pen',penStyle:'ballpoint',color:'#ff0000',width:2.4}));
 },initial());
 await page.goto('/');await expect(input(page)).toBeVisible();
});
async function strokes(page:Page){return page.evaluate(()=>new Promise<Stroke[]>((resolve,reject)=>{
 const request=indexedDB.open('joenotes-vault',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve((read.result as Vault).notes[0].notebook!.pages[0].strokes);db.close();};read.onerror=()=>reject(read.error);};
}));}
async function redPixels(page:Page){return notebook(page).getByTestId('ink-base').evaluate(element=>{
 const canvas=element as HTMLCanvasElement,data=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;
 let red=0;for(let i=0;i<data.length;i+=4)if(data[i]>140&&data[i+1]<90&&data[i+2]<90&&data[i+3]>100)red++;
 return red;
});}

test('maximum zoom renders visible ink at Retina density and retains it when panning away and back',async({page})=>{
 await notebook(page).locator('.paper-scroll').evaluate(root=>{
  const rect=root.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  const send=(type:string,id:number,dx:number)=>root.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:'touch',width:10,height:10,clientX:x+dx,clientY:y+dx,buttons:type==='pointerup'?0:1}));
  send('pointerdown',171,-30);send('pointerdown',172,30);send('pointermove',172,250);send('pointerup',172,250);send('pointerup',171,-30);
 });
 await expect.poll(()=>notebook(page).locator('.paper').evaluate(el=>el.getBoundingClientRect().width)).toBeCloseTo(2040,0);
 const density=await notebook(page).getByTestId('ink-base').evaluate(element=>{const canvas=element as HTMLCanvasElement,rect=canvas.getBoundingClientRect();return {x:canvas.width/rect.width,y:canvas.height/rect.height,pixels:canvas.width*canvas.height};});
 expect(density.x).toBeGreaterThan(1.95);expect(density.y).toBeGreaterThan(1.95);expect(density.pixels).toBeLessThanOrEqual(8_000_000);
 await input(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,root=element.closest('.paper-scroll')!,rect=root.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;surface.releasePointerCapture=()=>{};
  const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  for(const [type,dx,dy] of [['pointerdown',-35,-20],['pointermove',0,20],['pointerup',35,-20]] as const)surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:181,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:x+dx,clientY:y+dy}));
 });
 await expect.poll(()=>redPixels(page)).toBeGreaterThan(100);
 const original=await notebook(page).locator('.paper-scroll').evaluate(el=>({left:el.scrollLeft,top:el.scrollTop}));
 await notebook(page).locator('.paper-scroll').evaluate(el=>{el.scrollBy({top:1200,left:180});});
 await expect.poll(()=>redPixels(page)).toBeLessThan(30);
 await notebook(page).locator('.paper-scroll').evaluate((el,original)=>{el.scrollTo(original);},original);
 await expect.poll(()=>redPixels(page)).toBeGreaterThan(100);
 await expect.poll(async()=>(await strokes(page)).length).toBe(OLD_STROKES+1);
});

test('200 rapid Pencil recontacts on a filled page retain every letter and painted ink through reload',async({page})=>{
 await input(page).evaluate(async element=>{
  const surface=element as HTMLCanvasElement;surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;surface.releasePointerCapture=()=>{};
  for(let i=0;i<200;i++){
   const rect=surface.getBoundingClientRect(),x=145+i%20*25,y=210+Math.floor(i/20)*35;
   const send=(type:string,dx:number,dy:number)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:0,buttons:type==='pointerup'||type==='lostpointercapture'?0:1,pressure:.5,clientX:rect.x+(x+dx)*rect.width/816,clientY:rect.y+(y+dy)*rect.height/1344}));
   send('pointerdown',0,0);send('lostpointercapture',0,0);send('pointermove',5,12);send('pointerup',10,0);
   // Yield often enough to include real render/save scheduling between letters.
   if(i%5===4)await new Promise(resolve=>setTimeout(resolve,4));
  }
 });
 const expectedStarts=Array.from({length:200},(_,i)=>`${145+i%20*25},${210+Math.floor(i/20)*35}`);
 await expect.poll(async()=>{const saved=await strokes(page),starts=new Set(saved.slice(OLD_STROKES).map(s=>`${Math.round(s.points[0].x)},${Math.round(s.points[0].y)}`));return {count:saved.length,missing:expectedStarts.filter(start=>!starts.has(start))};}).toEqual({count:OLD_STROKES+200,missing:[]});
 const saved=await strokes(page);expect(saved.slice(OLD_STROKES).every(s=>s.points.length>=3)).toBe(true);
 const actualStarts=saved.slice(OLD_STROKES).map(s=>`${Math.round(s.points[0].x)},${Math.round(s.points[0].y)}`);
 expect(actualStarts).toEqual(expectedStarts);
 expect(new Set(saved.map(s=>s.id)).size).toBe(OLD_STROKES+200);await expect.poll(()=>redPixels(page)).toBeGreaterThan(2000);
 await page.reload();await expect(input(page)).toBeVisible();await expect.poll(async()=>(await strokes(page)).length).toBe(OLD_STROKES+200);await expect.poll(()=>redPixels(page)).toBeGreaterThan(2000);
});
