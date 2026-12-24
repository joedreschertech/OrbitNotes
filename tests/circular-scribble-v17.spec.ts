import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
import type {Stroke} from '../src/handwriting/types';
const frame=(page:Page)=>page.frameLocator('iframe.notebook-frame');
const canvas=(page:Page)=>frame(page).getByTestId('ink-canvas');
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Circular erase',null,'circular-erase',1);
 vault.notes[0].notebook!.pages[0].strokes=[260,300,340,600].map((x,index):Stroke=>({id:`word-${index}`,tool:'pen',penStyle:'ballpoint',color:'#243249',width:2,opacity:1,points:[{x,y:230,pressure:.5,time:1},{x,y:310,pressure:.5,time:2}]}));
 await page.addInitScript(vault=>{localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({tool:'pen',scribbleErase:true,circleLasso:true,holdToShape:true,stabilization:.35}));},vault);
 await page.goto('/');await expect(canvas(page)).toBeVisible();
});
async function strokes(page:Page){return page.evaluate(()=>new Promise<Stroke[]>((resolve,reject)=>{const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve((read.result as Vault).notes[0].notebook!.pages[0].strokes);db.close();};read.onerror=()=>reject(read.error);};}));}
async function circularGesture(page:Page,loops:number,advance:number,y=270){
 await canvas(page).evaluate((element,{loops,advance,y})=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect(),start=performance.now(),steps=loops*32;
  surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;surface.releasePointerCapture=()=>{};
  for(let i=0;i<=steps;i++){
   const angle=i/32*Math.PI*2,x=250+i/32*advance+(24+2*Math.sin(angle*1.7))*Math.cos(angle),py=y+22*Math.sin(angle)+2*Math.sin(angle*2.3);
   const type=i===0?'pointerdown':i===steps?'pointerup':'pointermove';
   const event=new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:91,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+py*rect.height/1344});
   Object.defineProperty(event,'timeStamp',{value:start+i*5});surface.dispatchEvent(event);
  }
 },{loops,advance,y});
}
test('connected circular scribbles erase all contacted writing, preserve nearby ink, and support Undo',async({page})=>{
 await circularGesture(page,5,20);
 await expect.poll(async()=>(await strokes(page)).map(stroke=>stroke.id)).toEqual(['word-3']);
 await frame(page).getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();
 await expect.poll(async()=>(await strokes(page)).map(stroke=>stroke.id)).toEqual(['word-0','word-1','word-2','word-3']);
 await frame(page).getByRole('button',{name:'Redo (⇧⌘Z)',exact:true}).click();
 await expect.poll(async()=>(await strokes(page)).map(stroke=>stroke.id)).toEqual(['word-3']);
});
test('single circles stay writing and circular scribbles in empty space add ink',async({page})=>{
 await circularGesture(page,1,0);
 await expect.poll(async()=>(await strokes(page)).length).toBe(5);
 expect((await strokes(page)).slice(0,4).map(stroke=>stroke.id)).toEqual(['word-0','word-1','word-2','word-3']);
 await circularGesture(page,5,20,600);
 await expect.poll(async()=>(await strokes(page)).length).toBe(6);
 expect((await strokes(page)).slice(0,4).map(stroke=>stroke.id)).toEqual(['word-0','word-1','word-2','word-3']);
});

test('a continuous row of adjacent circular scribbles erases the words it crosses',async({page})=>{
 await circularGesture(page,4,48);
 await expect.poll(async()=>(await strokes(page)).map(stroke=>stroke.id)).toEqual(['word-3']);
});
