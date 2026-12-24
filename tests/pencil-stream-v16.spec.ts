import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
const initial=()=>createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Pencil stream',null,'stream-book',1);
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 await page.addInitScript(vault=>{localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({stylusOnly:true,stabilization:0,holdToShape:false,circleLasso:false,scribbleErase:false}));},initial());
 await page.goto('/');await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas')).toBeVisible();
});
const canvas=(page:Page)=>page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first();
async function strokes(page:Page){return page.evaluate(()=>new Promise<Vault['notes'][number]['notebook']>((resolve,reject)=>{const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve((read.result as Vault).notes[0].notebook);db.close();};read.onerror=()=>reject(read.error);};})).then(book=>book!.pages[0].strokes);}
for(const failure of ['capture','release'])test(`rapid Pencil letters survive ${failure} API failures`,async({page})=>{
 await canvas(page).evaluate((element,failure)=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();
  surface.setPointerCapture=()=>{if(failure==='capture')throw new DOMException('Pointer is not active','NotFoundError');};
  surface.hasPointerCapture=()=>failure==='release';surface.releasePointerCapture=()=>{if(failure==='release')throw new DOMException('Pointer already ended','NotFoundError');};
  for(let i=0;i<40;i++)for(const [type,offset] of [['pointerdown',0],['pointermove',7],['pointerup',14]] as const)surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.x+(140+i%10*40+offset)*rect.width/816,clientY:rect.y+(220+Math.floor(i/10)*40)*rect.height/1344}));
 },failure);
 await expect.poll(async()=>(await strokes(page)).length).toBe(40);
 expect((await strokes(page)).every(stroke=>stroke.points.length>=3)).toBe(true);
});
test('a Pencil release outside its canvas retains the entire letter when capture is unavailable',async({page})=>{
 await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const send=(target:EventTarget,type:string,x:number,y:number)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:82,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344}));
  send(surface,'pointerdown',140,220);send(document,'pointermove',155,245);send(document,'pointerup',175,220);
 });
 await expect.poll(async()=>(await strokes(page)).length).toBe(1);
 const points=(await strokes(page))[0].points;expect(points.length).toBeGreaterThanOrEqual(3);expect(points.at(-1)!.x-points[0].x).toBeGreaterThan(30);
});

test('capture failure never turns a resting palm into navigation during a letter',async({page})=>{
 const result=await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect(),scroll=surface.closest('.paper-scroll')!;
  surface.setPointerCapture=()=>{throw new DOMException('Not active','NotFoundError');};surface.hasPointerCapture=()=>false;
  const send=(type:string,id:number,pointerType:string,x:number,y:number)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType,button:0,buttons:type==='pointerup'?0:1,pressure:.5,width:10,height:10,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344}));
  scroll.scrollTop=100;const before=scroll.scrollTop;
  send('pointerdown',71,'pen',220,220);send('pointerdown',72,'touch',300,500);send('pointermove',72,'touch',300,300);
  send('pointermove',71,'pen',235,235);send('pointerup',71,'pen',250,220);send('pointerup',72,'touch',300,300);
  return {before,after:scroll.scrollTop};
 });
 expect(result.after).toBe(result.before);await expect.poll(async()=>(await strokes(page)).length).toBe(1);
});

test('an omitted release ends on Pencil hover without connecting the next letter',async({page})=>{
 await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const send=(type:string,x:number,buttons:number)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:0,buttons,pressure:buttons?.5:0,clientX:rect.x+x*rect.width/816,clientY:rect.y+220*rect.height/1344}));
  send('pointerdown',140,1);send('pointermove',160,1);send('pointermove',400,0);
  send('pointerdown',420,1);send('pointermove',435,1);send('pointerup',450,0);
 });
 await expect.poll(async()=>(await strokes(page)).length).toBe(2);
 const ink=await strokes(page);expect(ink[0].points.at(-1)!.x).toBeCloseTo(160,1);expect(ink[1].points[0].x).toBeCloseTo(420,1);
});
