import {test,expect,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
const frame=(page:Page)=>page.frameLocator('iframe.notebook-frame');
const canvas=(page:Page)=>frame(page).getByTestId('ink-canvas').first();
test.beforeEach(async({page})=>{
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Deliberate gestures',null,'gesture-v23',1);
 vault.notes[0].notebook!.pages[0].strokes=[{id:'old',tool:'pen',penStyle:'ballpoint',color:'#243249',width:2,opacity:1,points:[{x:180,y:240,pressure:.5,time:1},{x:250,y:280,pressure:.5,time:2}]}];
 await page.addInitScript(vault=>{localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({tool:'pen',stylusOnly:true,holdToShape:false,circleLasso:true,scribbleErase:false,stabilization:0}));},vault);
 await page.goto('/');await expect(canvas(page)).toBeVisible();
});
async function send(page:Page,events:{type:string;x:number;y:number}[]){await canvas(page).evaluate((element,events)=>{const r=element.getBoundingClientRect();(element as HTMLCanvasElement).setPointerCapture=()=>{};(element as HTMLCanvasElement).hasPointerCapture=()=>false;for(const {type,x,y}of events)element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:75,button:0,buttons:type==='pointerup'?0:1,pressure:type==='pointerup'?0:.5,clientX:r.left+x*r.width/816,clientY:r.top+y*r.height/1344}));},events);}
async function circle(page:Page,cx=215,cy=260,rx=75,ry=60){await send(page,Array.from({length:49},(_,i)=>({type:i===0?'pointerdown':i===48?'pointerup':'pointermove',x:cx+rx*Math.cos(i/24*Math.PI),y:cy+ry*Math.sin(i/24*Math.PI)})));}
async function strokes(page:Page){return page.evaluate(()=>new Promise<Vault>((resolve,reject)=>{const r=indexedDB.open('joenotes-vault',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,get=db.transaction('vault').objectStore('vault').get('current');get.onsuccess=()=>{resolve(get.result);db.close();};};})).then(v=>v.notes[0].notebook!.pages[0].strokes);}
test('circle selection waits for a genuine stationary hold and restarts after small Pencil motion',async({page})=>{
 await circle(page);await send(page,[{type:'pointerdown',x:215,y:260}]);await page.waitForTimeout(600);await expect(frame(page).getByLabel('Selected ink actions')).toHaveCount(0);
 await send(page,[{type:'pointermove',x:219,y:260}]);await page.waitForTimeout(600);await expect(frame(page).getByLabel('Selected ink actions')).toHaveCount(0);
 await expect(frame(page).getByLabel('Selected ink actions')).toContainText('1 selected');await send(page,[{type:'pointerup',x:219,y:260}]);
});
test('a handwritten Q body and its separate held tail remain writing instead of becoming a selection',async({page})=>{
 await circle(page,410,420,13,18);await send(page,[{type:'pointerdown',x:414,y:427},{type:'pointermove',x:426,y:440}]);await page.waitForTimeout(1100);await expect(frame(page).getByLabel('Selected ink actions')).toHaveCount(0);await send(page,[{type:'pointerup',x:426,y:440}]);await expect.poll(async()=>(await strokes(page)).length).toBe(3);
});
test('two-finger doubletap immediately undoes once on the second chord and never on the third',async({page})=>{
 await send(page,[{type:'pointerdown',x:400,y:400},{type:'pointermove',x:440,y:410},{type:'pointerup',x:450,y:420}]);await send(page,[{type:'pointerdown',x:400,y:450},{type:'pointermove',x:440,y:460},{type:'pointerup',x:450,y:470}]);
 const result=await canvas(page).evaluate(element=>{
  const r=element.getBoundingClientRect(),commands:string[]=[];window.addEventListener('joewrites-command',event=>commands.push((event as CustomEvent<string>).detail));
  const tap=(offset:number)=>{for(const [type,id]of [['pointerdown',80],['pointerdown',81],['pointerup',80],['pointerup',81]] as const){const event=new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:id,button:0,buttons:type==='pointerup'?0:1,pressure:0,width:10,height:10,clientX:r.left+100+(id-80)*50,clientY:r.top+300});Object.defineProperty(event,'timeStamp',{value:performance.now()+offset});element.dispatchEvent(event);}};
  tap(0);const first=commands.length;tap(200);const second=commands.length;tap(350);return{first,second,third:commands.length,commands};
 });
 expect(result).toEqual({first:0,second:1,third:1,commands:['undo']});await expect.poll(async()=>(await strokes(page)).length).toBe(2);
});
