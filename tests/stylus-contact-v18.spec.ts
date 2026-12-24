import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Native stylus contacts',null,'stylus-book',1);
 await page.addInitScript(vault=>{localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({stylusOnly:true,holdToShape:false,circleLasso:false,scribbleErase:false,stabilization:0}));},vault);
 await page.goto('/');await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas')).toBeVisible();
});
async function ink(page:Page){return page.evaluate(()=>new Promise<NonNullable<Vault['notes'][number]['notebook']>['pages'][number]['strokes']>((resolve,reject)=>{const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve((read.result as Vault).notes[0].notebook!.pages[0].strokes);db.close();};read.onerror=()=>reject(read.error);};}));}
const canvas=(page:Page)=>page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas');

test('100 rapid native stylus contacts survive without any pointerdown, then reload',async({page})=>{
 const prevented=await canvas(page).evaluate(element=>{
  const rect=element.getBoundingClientRect();let prevented=0;
  for(let i=0;i<100;i++)for(const [type,dx]of [['touchstart',0],['touchmove',5],['touchend',10]] as const){
   const touch={identifier:1000+i,target:element,touchType:'stylus',force:type==='touchend'?0:.5,clientX:rect.left+(120+i%20*25+dx)*rect.width/816,clientY:rect.top+(200+Math.floor(i/20)*50)*rect.height/1344};
   const event=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(event,{changedTouches:{value:[touch]},touches:{value:type==='touchend'?[]:[touch]}});element.dispatchEvent(event);if(event.defaultPrevented)prevented++;
  }return prevented;
 });
 expect(prevented).toBe(300);await expect.poll(async()=>(await ink(page)).length).toBe(100);
 const strokes=await ink(page);expect(new Set(strokes.map(s=>s.id)).size).toBe(100);
 strokes.forEach((s,i)=>{expect(s.points[0].x).toBeCloseTo(120+i%20*25,1);expect(s.points.at(-1)!.x).toBeCloseTo(130+i%20*25,1);});
 await page.reload();await expect(canvas(page)).toBeVisible();expect((await ink(page)).map(s=>s.id)).toEqual(strokes.map(s=>s.id));
});

test('mixed pointer and stylus channels save once and keep contact through false hover',async({page})=>{
 await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const pointer=(type:string,x:number,pressure:number)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:81,button:type==='pointerdown'?0:-1,buttons:pressure?1:0,pressure,clientX:rect.left+x*rect.width/816,clientY:rect.top+260*rect.height/1344}));
  const touch=(type:string,id:number,x:number)=>{const contact={identifier:id,target:surface,touchType:'stylus',force:type==='touchend'?0:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+260*rect.height/1344},e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{changedTouches:{value:[contact]},touches:{value:type==='touchend'?[]:[contact]}});surface.dispatchEvent(e);};
  for(let i=0;i<20;i++){
   const x=140+i*20;pointer('pointerdown',x,.5);touch('touchstart',100+i,x);
   pointer('pointermove',x+4,.5);touch('touchmove',100+i,x+4);
   pointer('pointermove',x+6,0);pointer('pointercancel',x+6,0);
   touch('touchmove',100+i,x+8);pointer('pointerup',x+10,0);touch('touchend',100+i,x+10);
  }
 });
 await expect.poll(async()=>(await ink(page)).length).toBe(20);
 (await ink(page)).forEach((s,i)=>{expect(s.points[0].x).toBeCloseTo(140+i*20,1);expect(s.points.at(-1)!.x).toBeCloseTo(150+i*20,1);});
});

test('fingers and unspecified force-bearing touches cannot write as Pencil',async({page})=>{
 const canceled=await canvas(page).evaluate(element=>{
  const rect=element.getBoundingClientRect();let canceled=0;
  for(const touchType of ['direct',undefined])for(const type of ['touchstart','touchmove','touchend']){
   const contact={identifier:4,target:element,touchType,force:.7,clientX:rect.left+100,clientY:rect.top+100},e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{changedTouches:{value:[contact]},touches:{value:type==='touchend'?[]:[contact]}});element.dispatchEvent(e);if(e.defaultPrevented)canceled++;
  }return canceled;
 });
 expect(canceled).toBe(0);await page.waitForTimeout(1200);expect((await ink(page)).length).toBe(0);
});

test('touch-first contacts accept coalesced pointer detail without duplicate letters',async({page})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const sample=(type:string,x:number)=>new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:81,button:type==='pointerdown'?0:-1,buttons:type==='pointerup'?0:1,pressure:type==='pointerup'?0:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+260*rect.height/1344});
  const touch=(type:string,x:number)=>{const contact={identifier:701,target:surface,touchType:'stylus',force:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+260*rect.height/1344},e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{changedTouches:{value:[contact]},touches:{value:type==='touchend'?[]:[contact]}});surface.dispatchEvent(e);};
  touch('touchstart',140);surface.dispatchEvent(sample('pointerdown',140));
  const move=sample('pointermove',160);Object.defineProperty(move,'getCoalescedEvents',{value:()=>[sample('pointermove',148),sample('pointermove',154),sample('pointermove',160)]});surface.dispatchEvent(move);
  touch('touchmove',165);surface.dispatchEvent(sample('pointerup',170));touch('touchend',170);
 });
 expect(errors).toEqual([]);
 await expect.poll(async()=>(await ink(page)).length).toBe(1);
 const points=(await ink(page))[0].points;expect(points.at(-1)!.x).toBeCloseTo(170,1);expect(points.some(p=>Math.abs(p.x-154)<.1)).toBe(true);
});

test('a delayed old native touch end does not terminate the next contact',async({page})=>{
 await canvas(page).evaluate(element=>{
  const rect=element.getBoundingClientRect();
  const send=(type:string,id:number,x:number)=>{const contact={identifier:id,target:element,touchType:'stylus',force:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+260*rect.height/1344},e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{changedTouches:{value:[contact]},touches:{value:type==='touchend'?[]:[contact]}});element.dispatchEvent(e);};
  send('touchstart',901,140);send('touchmove',901,150);
  send('touchstart',902,200);send('touchend',901,155);send('touchmove',902,220);send('touchend',902,240);
 });
 await expect.poll(async()=>(await ink(page)).length).toBe(2);
 const strokes=await ink(page);expect(strokes[0].points.at(-1)!.x).toBeCloseTo(150,1);expect(strokes[1].points[0].x).toBeCloseTo(200,1);expect(strokes[1].points.at(-1)!.x).toBeCloseTo(240,1);
});

test('a missing touchend cannot swallow the next pointer-only letters',async({page})=>{
 await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const pointer=(type:string,x:number)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:81,button:type==='pointerdown'?0:-1,buttons:type==='pointerup'?0:1,pressure:type==='pointerup'?0:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+260*rect.height/1344}));
  pointer('pointerdown',140);
  const contact={identifier:701,target:surface,touchType:'stylus',force:.5,clientX:rect.left+140*rect.width/816,clientY:rect.top+260*rect.height/1344},e=new Event('touchstart',{bubbles:true,cancelable:true});Object.defineProperties(e,{changedTouches:{value:[contact]},touches:{value:[contact]}});surface.dispatchEvent(e);
  pointer('pointermove',155);pointer('pointerup',160);
  pointer('pointerdown',200);pointer('pointermove',215);pointer('pointerup',220);
  pointer('pointerdown',260);pointer('pointermove',275);pointer('pointerup',280);
 });
 await expect.poll(async()=>(await ink(page)).length).toBe(3);
 const strokes=await ink(page);expect(strokes.map(s=>Math.round(s.points[0].x))).toEqual([140,200,260]);expect(strokes[1].points.at(-1)!.x).toBeCloseTo(220,1);expect(strokes[2].points.at(-1)!.x).toBeCloseTo(280,1);
});

test('native stylus priority survives the paired pointer ending before the Pencil touch',async({page})=>{
 const scroll=await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,root=element.closest('.paper-scroll')!,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const touch=(type:string)=>{const contact={identifier:701,target:surface,touchType:'stylus',force:.5,clientX:rect.left+140,clientY:rect.top+200},e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{changedTouches:{value:[contact]},touches:{value:type==='touchend'?[]:[contact]}});surface.dispatchEvent(e);};
  const pen=(type:string)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:81,button:0,buttons:type==='pointerdown'?1:0,pressure:type==='pointerdown'?.5:0,clientX:rect.left+140,clientY:rect.top+200}));
  const finger=(type:string,id:number,y:number)=>root.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:id,width:10,height:10,clientX:rect.left+140,clientY:y,buttons:type==='pointerup'?0:1}));
  root.scrollTop=0;touch('touchstart');pen('pointerdown');pen('pointerup');
  finger('pointerdown',301,600);finger('pointermove',301,400);finger('pointerup',301,400);
  const held=root.scrollTop;touch('touchend');
  finger('pointerdown',302,600);finger('pointermove',302,400);finger('pointerup',302,400);
  return {held,released:root.scrollTop,available:root.scrollHeight-root.clientHeight};
 });
 expect(scroll.held).toBe(0);expect(scroll.available).toBeGreaterThan(0);expect(scroll.released).toBeCloseTo(Math.min(200,scroll.available),0);
});
