import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
import type {Stroke} from '../src/handwriting/types';
const frame=(page:Page)=>page.frameLocator('iframe.notebook-frame');
const canvas=(page:Page)=>frame(page).getByTestId('ink-canvas');
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Selection controls',null,'selection-controls',1);
 vault.notes[0].notebook!.pages[0].strokes=[260,300,340].map((x,index):Stroke=>({id:`word-${index}`,tool:'pen',penStyle:'ballpoint',color:'#ff0000',width:4,opacity:1,points:[{x,y:230,pressure:.5,time:1},{x,y:310,pressure:.5,time:2}]}));
 await page.addInitScript(vault=>{const image=document.createElement('canvas');image.width=1;image.height=1;const context=image.getContext('2d')!;context.fillStyle='#0000ff';context.fillRect(0,0,1,1);vault.notes[0].notebook!.pages[0].images=[{id:'blue-image',src:image.toDataURL(),sourceName:'Blue image',x:100,y:100,width:80,height:80}];localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({tool:'pen',scribbleErase:true,circleLasso:true,holdToShape:false,stabilization:0}));},vault);
 await page.goto('/');await expect(canvas(page)).toBeVisible();
});
test('image drag preview clears the old placement, survives a pending paint, and cancels cleanly',async({page})=>{
 const blueAt=async(x:number,y:number)=>frame(page).getByTestId('ink-base').evaluate((element,{x,y})=>{const base=element as HTMLCanvasElement,rect=base.getBoundingClientRect(),input=base.parentElement!.querySelector('[data-testid="ink-canvas"]')!.getBoundingClientRect(),px=(input.left+x*input.width/816-rect.left)*base.width/rect.width,py=(input.top+y*input.height/1344-rect.top)*base.height/rect.height;const rgba=base.getContext('2d')!.getImageData(Math.floor(px),Math.floor(py),1,1).data;return rgba[2]>200&&rgba[0]<40&&rgba[1]<40;},{x,y});
 await expect.poll(()=>blueAt(140,140)).toBe(true);
 await canvas(page).evaluate(element=>{const pageId=element.closest('[data-page-id]')!.getAttribute('data-page-id'),image=JSON.parse(localStorage.getItem('joenotes.vault.v1')!).notes[0].notebook.pages[0].images[0];document.dispatchEvent(new CustomEvent('joenotes-image-preview',{detail:{pageId,images:[{...image,x:400}]}}));});
 expect(await blueAt(140,140)).toBe(false);
 expect(await blueAt(440,140)).toBe(true);
 await frame(page).locator('.paper-scroll').evaluate(async element=>{element.scrollTop+=40;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
 expect(await blueAt(140,140)).toBe(false);expect(await blueAt(440,140)).toBe(true);
 await canvas(page).evaluate(element=>{document.dispatchEvent(new CustomEvent('joenotes-image-preview',{detail:{pageId:element.closest('[data-page-id]')!.getAttribute('data-page-id'),images:null}}));});
 expect(await blueAt(140,140)).toBe(true);expect(await blueAt(440,140)).toBe(false);
});
async function strokes(page:Page){return page.evaluate(()=>new Promise<Stroke[]>((resolve,reject)=>{const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve((read.result as Vault).notes[0].notebook!.pages[0].strokes);db.close();};read.onerror=()=>reject(read.error);};}));}
async function drag(page:Page,points:{x:number;y:number}[]){
 await canvas(page).evaluate((element,points)=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  points.forEach((point,index)=>{const type=index===0?'pointerdown':index===points.length-1?'pointerup':'pointermove';surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:991,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.left+point.x*rect.width/816,clientY:rect.top+point.y*rect.height/1344}));});
 },points);
}
test('scribble removal paints immediately on release without scrolling or waiting for an animation frame',async({page})=>{
 await expect.poll(()=>frame(page).getByTestId('ink-base').evaluate(element=>{const canvas=element as HTMLCanvasElement,data=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;let red=0;for(let i=0;i<data.length;i+=4)if(data[i]>160&&data[i+1]<80&&data[i+2]<80)red++;return red;})).toBeGreaterThan(100);
 const remainingRed=await canvas(page).evaluate(element=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect(),start=performance.now();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  const steps=160;
  for(let i=0;i<=steps;i++){
   const angle=i/32*Math.PI*2,x=250+i/32*20+(24+2*Math.sin(angle*1.7))*Math.cos(angle),y=270+22*Math.sin(angle)+2*Math.sin(angle*2.3),type=i===0?'pointerdown':i===steps?'pointerup':'pointermove';
   const event=new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:993,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+y*rect.height/1344});Object.defineProperty(event,'timeStamp',{value:start+i*5});surface.dispatchEvent(event);
  }
  const base=surface.parentElement!.querySelector('[data-testid="ink-base"]') as HTMLCanvasElement,data=base.getContext('2d')!.getImageData(0,0,base.width,base.height).data;
  let red=0;for(let i=0;i<data.length;i+=4)if(data[i]>160&&data[i+1]<80&&data[i+2]<80)red++;return red;
 });
 expect(remainingRed).toBe(0);
 await expect.poll(async()=>(await strokes(page)).length).toBe(0);
 await frame(page).getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();
 await expect.poll(async()=>(await strokes(page)).length).toBe(3);
});
for(const corner of ['nw','ne','se','sw'] as const)test(`Pencil ${corner} corner stretches selected ink and does not create a new lasso`,async({page})=>{
 await frame(page).getByRole('button',{name:'Lasso (V)',exact:true}).click();
 await drag(page,[{x:240,y:210},{x:360,y:210},{x:360,y:330},{x:240,y:330},{x:240,y:210}]);
 await expect(frame(page).getByRole('button',{name:'Copy selected ink (⌘C)',exact:true})).toBeVisible();
 const right=corner.includes('e'),bottom=corner.includes('s'),start={x:right?361:239,y:bottom?331:209},end={x:start.x+(right?40:-40),y:start.y+(bottom?60:-60)};
 // Starts 12 page units outside both drawn handle coordinates, inside its hit target.
 await drag(page,[start,{x:(start.x+end.x)/2,y:(start.y+end.y)/2},end]);
 await expect.poll(async()=>{const saved=await strokes(page),points=saved.flatMap(stroke=>stroke.points),xs=points.map(point=>point.x),ys=points.map(point=>point.y);return {count:saved.length,left:Math.round(Math.min(...xs)),right:Math.round(Math.max(...xs)),top:Math.round(Math.min(...ys)),bottom:Math.round(Math.max(...ys))};}).toEqual({count:3,left:right?260:220,right:right?380:340,top:bottom?230:170,bottom:bottom?370:310});
});
