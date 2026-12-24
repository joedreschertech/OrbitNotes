import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
const frame=(page:Page)=>page.frameLocator('iframe.notebook-frame');
const canvas=(page:Page)=>frame(page).getByTestId('ink-canvas').first();
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Retry circle selection',null,'circle-retry-v21',1);
 vault.notes[0].notebook!.pages[0].strokes=[{id:'selected',tool:'pen',penStyle:'ballpoint',color:'#243249',width:3,opacity:1,points:[{x:180,y:240,pressure:.5,time:1},{x:250,y:280,pressure:.5,time:2}]}];
 await page.addInitScript(vault=>{localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({tool:'pen',stylusOnly:true,holdToShape:false,circleLasso:true,scribbleErase:false,stabilization:0}));},vault);
 await page.goto('/');await expect(canvas(page)).toBeVisible();
});
async function send(page:Page,events:{type:string;x:number;y:number}[]){
 await canvas(page).evaluate((element,events)=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  for(const {type,x,y}of events)surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:981,pointerType:'pen',button:0,buttons:type==='pointerup'||type==='pointercancel'?0:1,pressure:type==='pointerup'||type==='pointercancel'?0:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+y*rect.height/1344}));
 },events);
}
async function circle(page:Page){await send(page,Array.from({length:49},(_,index)=>{const angle=index/48*Math.PI*2;return{type:index===0?'pointerdown':index===48?'pointerup':'pointermove',x:215+75*Math.cos(angle),y:260+60*Math.sin(angle)};}));}
async function strokes(page:Page){return page.evaluate(()=>new Promise<Vault>((resolve,reject)=>{const request=indexedDB.open('joenotes-vault',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve(read.result);db.close();};read.onerror=()=>reject(read.error);};})).then(vault=>vault.notes[0].notebook!.pages[0].strokes);}

test('the same circle can be held again after several early releases without adding ink',async({page})=>{
 await circle(page);await expect.poll(async()=>(await strokes(page)).length).toBe(2);
 for(let attempt=0;attempt<3;attempt++){
  await send(page,[{type:'pointerdown',x:290,y:260}]);await page.waitForTimeout(120);await send(page,[{type:'pointerup',x:290,y:260}]);
  await expect(frame(page).getByLabel('Selected ink actions')).toHaveCount(0);
  await expect.poll(async()=>(await strokes(page)).length).toBe(2);
 }
 await send(page,[{type:'pointerdown',x:290,y:260}]);await expect(frame(page).getByLabel('Selected ink actions')).toContainText('1 selected');await send(page,[{type:'pointerup',x:290,y:260}]);
 await expect.poll(async()=>(await strokes(page)).length).toBe(1);
 await frame(page).getByRole('button',{name:'Enlarge selection',exact:true}).click();await frame(page).getByRole('button',{name:'Rotate selection',exact:true}).click();await expect(frame(page).getByLabel('Selected ink actions')).toBeVisible();
 await frame(page).getByRole('button',{name:'Deselect ink',exact:true}).click();await expect(frame(page).getByRole('button',{name:'Pen (P)',exact:true})).toHaveAttribute('aria-pressed','true');
});

test('jitter then lifting or cancelling keeps the circle available for the next hold',async({page})=>{
 await circle(page);
 await send(page,[{type:'pointerdown',x:215,y:260}]);await page.waitForTimeout(150);await send(page,[{type:'pointermove',x:228,y:263},{type:'pointerup',x:228,y:263}]);
 await expect.poll(async()=>(await strokes(page)).length).toBe(2);
 await send(page,[{type:'pointerdown',x:215,y:260}]);await page.waitForTimeout(150);await send(page,[{type:'pointercancel',x:215,y:260}]);
 await expect.poll(async()=>(await strokes(page)).length).toBe(2);
 await send(page,[{type:'pointerdown',x:215,y:260}]);await expect(frame(page).getByLabel('Selected ink actions')).toContainText('1 selected');await send(page,[{type:'pointerup',x:215,y:260}]);await expect.poll(async()=>(await strokes(page)).length).toBe(1);
});

test('ordinary drawing outside the circle does not prevent returning to hold the circle',async({page})=>{
 await circle(page);await send(page,[{type:'pointerdown',x:500,y:400},{type:'pointermove',x:520,y:420},{type:'pointerup',x:530,y:430}]);
 await expect.poll(async()=>(await strokes(page)).length).toBe(3);
 await send(page,[{type:'pointerdown',x:215,y:260}]);await expect(frame(page).getByLabel('Selected ink actions')).toContainText('1 selected');await send(page,[{type:'pointerup',x:215,y:260}]);await expect.poll(async()=>(await strokes(page)).length).toBe(2);
});

test('a deliberate stroke inside the circle remains ink while the circle stays retryable',async({page})=>{
 await circle(page);await send(page,[{type:'pointerdown',x:170,y:300},{type:'pointermove',x:215,y:300},{type:'pointerup',x:260,y:300}]);
 await expect.poll(async()=>(await strokes(page)).length).toBe(3);
 await send(page,[{type:'pointerdown',x:215,y:260}]);await expect(frame(page).getByLabel('Selected ink actions')).toContainText('2 selected');await send(page,[{type:'pointerup',x:215,y:260}]);await expect.poll(async()=>(await strokes(page)).length).toBe(2);
});
