import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
const frame=(page:Page)=>page.frameLocator('iframe.notebook-frame');
async function saved(page:Page){return page.evaluate(()=>new Promise<Vault>((resolve,reject)=>{const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve(read.result);db.close();};read.onerror=()=>reject(read.error);};}));}
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Shift resizing',null,'shift-resizing',1);
 vault.notes[0].notebook!.pages[0].strokes=[{id:'wide-ink',tool:'pen',color:'#ff0000',width:4,opacity:1,penStyle:'ballpoint',points:[{x:300,y:350,pressure:.5,time:1},{x:500,y:450,pressure:.5,time:2}]}];
 await page.addInitScript(vault=>{
  if(sessionStorage.getItem('aspect-seeded'))return;sessionStorage.setItem('aspect-seeded','1');
  const image=document.createElement('canvas');image.width=200;image.height=100;image.getContext('2d')!.fillRect(0,0,200,100);
  vault.notes[0].notebook!.pages[0].images=[{id:'wide-image',src:image.toDataURL(),sourceName:'Wide image',x:100,y:100,width:200,height:100}];
  localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({tool:'pen',scribbleErase:false,circleLasso:false,holdToShape:false,stabilization:0}));
 },vault);
 await page.goto('/');await expect(frame(page).getByTestId('ink-canvas')).toBeVisible();
});

test('Shift locks image resize proportions, releasing Shift restores independent stretching, and the size persists',async({page})=>{
 await frame(page).getByRole('button',{name:'Lasso (V)',exact:true}).click();
 await frame(page).getByRole('button',{name:'Select image Wide image',exact:true}).press('Enter');
 await frame(page).getByRole('button',{name:'Resize image se',exact:true}).evaluate(element=>{
  const rect=element.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  for(const[type,dx,dy,shiftKey]of[['pointerdown',0,0,false],['pointermove',70,10,false],['pointermove',70,10,true],['pointerup',70,10,true]] as const)element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:501,button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:x+dx,clientY:y+dy,shiftKey}));
 });
 await expect.poll(async()=>(await saved(page)).notes[0].notebook!.pages[0].images![0].width).toBeGreaterThan(250);
 expect((await saved(page)).notes[0].notebook!.pages[0].images![0].width/(await saved(page)).notes[0].notebook!.pages[0].images![0].height).toBeCloseTo(2,5);
 const first=(await saved(page)).notes[0].notebook!.pages[0].images![0];expect(first.width).toBeGreaterThan(250);
 await frame(page).getByRole('button',{name:'Resize image se',exact:true}).evaluate(element=>{
  const rect=element.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  for(const[type,shiftKey]of[['pointerdown',true],['pointermove',true],['pointerup',false]] as const)element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:502,button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:x+(type==='pointerdown'?0:80),clientY:y+(type==='pointerdown'?0:10),shiftKey}));
 });
 await expect.poll(async()=>{const image=(await saved(page)).notes[0].notebook!.pages[0].images![0];return Math.abs(image.width/image.height-2);}).toBeGreaterThan(.2);
 const final=(await saved(page)).notes[0].notebook!.pages[0].images![0];
 await page.reload();await expect(frame(page).getByTestId('ink-canvas')).toBeVisible();expect((await saved(page)).notes[0].notebook!.pages[0].images![0]).toEqual(final);
});

test('Shift keeps selected ink proportional while a corner drag anchors its opposite corner',async({page})=>{
 await frame(page).getByRole('button',{name:'Lasso (V)',exact:true}).click();
 await frame(page).getByTestId('ink-canvas').evaluate(element=>{
  const canvas=element as HTMLCanvasElement,rect=canvas.getBoundingClientRect();canvas.setPointerCapture=()=>{};canvas.hasPointerCapture=()=>false;
  const emit=(type:string,x:number,y:number,shiftKey=false)=>canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:503,button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+y*rect.height/1344,shiftKey}));
  [[280,330],[520,330],[520,470],[280,470],[280,330]].forEach(([x,y],index)=>emit(index===0?'pointerdown':index===4?'pointerup':'pointermove',x,y));
 });
 await expect(frame(page).getByRole('button',{name:'Copy selected ink (⌘C)',exact:true})).toBeVisible();
 await frame(page).getByTestId('ink-canvas').evaluate(element=>{
  const canvas=element as HTMLCanvasElement,rect=canvas.getBoundingClientRect();
  for(const[type,x,y]of[['pointerdown',509,459],['pointermove',589,469],['pointerup',589,469]] as const)canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:504,button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+y*rect.height/1344,shiftKey:true}));
 });
 await expect.poll(async()=>(await saved(page)).notes[0].notebook!.pages[0].strokes[0].points[1].x).toBeCloseTo(580);
 const points=(await saved(page)).notes[0].notebook!.pages[0].strokes[0].points;
 expect((points[1].x-points[0].x)/(points[1].y-points[0].y)).toBeCloseTo(2,5);
 expect(points[0].x).toBeCloseTo(300);expect(points[0].y).toBeCloseTo(350);expect(points[1].x).toBeCloseTo(580);expect(points[1].y).toBeCloseTo(490);
});
