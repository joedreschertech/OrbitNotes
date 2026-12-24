import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Contact recovery',null,'contact-book',1);
 await page.addInitScript(vault=>{localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({stylusOnly:true,holdToShape:false,circleLasso:false,scribbleErase:false,stabilization:0}));},vault);
 await page.goto('/');await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas')).toBeVisible();
});
const canvas=(page:Page)=>page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas');
async function ink(page:Page){return page.evaluate(()=>new Promise<NonNullable<Vault['notes'][number]['notebook']>['pages'][number]['strokes']>((resolve,reject)=>{const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve((read.result as Vault).notes[0].notebook!.pages[0].strokes);db.close();};read.onerror=()=>reject(read.error);};}));}

test('pressure-bearing empty-button samples retain the entire letter',async({page})=>{
 await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const send=(type:string,x:number,buttons:number,pressure:number)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:type==='pointerdown'?0:-1,buttons,pressure,clientX:rect.left+x*rect.width/816,clientY:rect.top+260*rect.height/1344}));
  send('pointerdown',140,1,.5);send('pointermove',155,0,.4);send('pointermove',175,0,.3);send('pointermove',195,1,.4);send('pointerup',210,0,0);
 });
 await expect.poll(async()=>(await ink(page)).length).toBe(1);
 const points=(await ink(page))[0].points;expect(points.at(-1)!.x).toBeCloseTo(210,1);expect(points.length).toBeGreaterThanOrEqual(5);
});

test('contact can resume after cancellation or a missed down without accepting hover',async({page})=>{
 const activity=await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const activity:boolean[]=[];document.addEventListener('joenotes-pen-activity',event=>activity.push((event as CustomEvent<{active:boolean}>).detail.active));
  const send=(type:string,x:number,pressure:number,buttons=pressure?1:0)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:type==='pointerdown'?0:-1,buttons,pressure,clientX:rect.left+x*rect.width/816,clientY:rect.top+260*rect.height/1344}));
  send('pointerdown',140,.5);send('pointermove',155,.5);send('pointercancel',155,0);
  send('pointermove',175,.4,0);send('pointermove',195,.5);send('pointerup',210,0);
  send('pointermove',400,0);send('pointermove',500,0);
  send('pointermove',300,.3,0);send('pointermove',320,.5);send('pointerup',340,0);
  return activity;
 });
 expect(activity).toEqual([true,false,true,false,true,false]);
 await expect.poll(async()=>(await ink(page)).length).toBe(3);
 const strokes=await ink(page);expect(strokes[1].points[0].x).toBeCloseTo(175,1);expect(strokes[1].points.at(-1)!.x).toBeCloseTo(210,1);expect(strokes[2].points[0].x).toBeCloseTo(300,1);expect(strokes[2].points.at(-1)!.x).toBeCloseTo(340,1);
});

test('true Pencil hover ends a missing release and cannot draw a phantom connecting line',async({page})=>{
 await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const send=(type:string,x:number,pressure:number,buttons:number)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:type==='pointerdown'?0:-1,buttons,pressure,clientX:rect.left+x*rect.width/816,clientY:rect.top+260*rect.height/1344}));
  send('pointerdown',140,.5,1);send('pointermove',155,.5,1);send('pointermove',500,0,0);
  send('pointermove',550,0,0);send('pointerdown',300,.5,1);send('pointerup',320,0,0);
 });
 await expect.poll(async()=>(await ink(page)).length).toBe(2);
 const strokes=await ink(page);expect(strokes[0].points.at(-1)!.x).toBeCloseTo(155,1);expect(strokes[1].points[0].x).toBeCloseTo(300,1);
});

test('coalesced contact is retained before a hovering carrier ends the recovered stroke',async({page})=>{
 await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect(),time=performance.now();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const sample=(type:string,x:number,pressure:number,offset:number)=>{const event=new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:-1,buttons:0,pressure,clientX:rect.left+x*rect.width/816,clientY:rect.top+260*rect.height/1344});Object.defineProperty(event,'timeStamp',{value:time+offset});return event;};
  const batch=sample('pointermove',650,0,40);Object.defineProperty(batch,'getCoalescedEvents',{value:()=>[sample('pointermove',140,.4,10),sample('pointermove',160,.5,20),sample('pointermove',180,.4,30)]});
  surface.dispatchEvent(batch);surface.dispatchEvent(sample('pointerup',190,0,50));
 });
 await expect.poll(async()=>(await ink(page)).length).toBe(1);
 const points=(await ink(page))[0].points;expect(points[0].x).toBeCloseTo(140,1);expect(points.at(-1)!.x).toBeCloseTo(180,1);expect(points.length).toBeGreaterThanOrEqual(3);
});

test('stale contact samples and pen movement over controls cannot create ghost letters',async({page})=>{
 await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect(),time=performance.now();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const sample=(type:string,x:number,pressure:number,offset:number)=>{const event=new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:type==='pointerdown'?0:-1,buttons:pressure?1:0,pressure,clientX:rect.left+x*rect.width/816,clientY:rect.top+260*rect.height/1344});Object.defineProperty(event,'timeStamp',{value:time+offset});return event;};
  surface.dispatchEvent(sample('pointerdown',140,.4,10));surface.dispatchEvent(sample('pointerup',160,0,40));
  surface.dispatchEvent(sample('pointermove',500,.5,30));document.querySelector('button')!.dispatchEvent(sample('pointermove',550,.5,60));
 });
 await expect.poll(async()=>(await ink(page)).length).toBe(1);expect((await ink(page))[0].points.at(-1)!.x).toBeCloseTo(160,1);
});

test('a delayed older release cannot end a fresh letter or its writing activity',async({page})=>{
 const activity=await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect(),time=performance.now();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const activity:boolean[]=[];document.addEventListener('joenotes-pen-activity',event=>activity.push((event as CustomEvent<{active:boolean}>).detail.active));
  const send=(type:string,x:number,offset:number)=>{const pressure=type==='pointerup'?0:.4,event=new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:type==='pointerdown'?0:-1,buttons:pressure?1:0,pressure,clientX:rect.left+x*rect.width/816,clientY:rect.top+260*rect.height/1344});Object.defineProperty(event,'timeStamp',{value:time+offset});surface.dispatchEvent(event);};
  send('pointerdown',140,10);send('pointermove',155,20);send('pointerup',170,30);
  send('pointerdown',300,40);send('pointerup',170,35);send('pointermove',320,50);send('pointerup',340,60);
  return activity;
 });
 expect(activity).toEqual([true,false,true,false]);await expect.poll(async()=>(await ink(page)).length).toBe(2);
 const strokes=await ink(page);expect(strokes[1].points[0].x).toBeCloseTo(300,1);expect(strokes[1].points.at(-1)!.x).toBeCloseTo(340,1);
});
