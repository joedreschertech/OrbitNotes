import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
const frame=(page:Page)=>page.frameLocator('iframe.notebook-frame');
const canvas=(page:Page,index=0)=>frame(page).locator('.page-section').nth(index).getByTestId('ink-canvas');
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Selection session',null,'selection-session',1);
 vault.notes[0].notebook!.pages[0].strokes=[{id:'selected',tool:'pen',penStyle:'ballpoint',color:'#243249',width:3,opacity:1,points:[{x:180,y:240,pressure:.5,time:1},{x:250,y:280,pressure:.5,time:2}]}];
 vault.notes[0].notebook!.pages.push({...structuredClone(vault.notes[0].notebook!.pages[0]),id:'second-selection-page',strokes:[]});
 await page.addInitScript(vault=>{localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({stylusOnly:true,holdToShape:false,circleLasso:true,scribbleErase:false,stabilization:0}));},vault);
 await page.goto('/');await expect(canvas(page)).toBeVisible();
});
async function send(page:Page,events:{type:string;x:number;y:number;shiftKey?:boolean}[],index=0){
 await canvas(page,index).evaluate((element,events)=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  for(const {type,x,y,shiftKey=false}of events)surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:981,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:type==='pointerup'?0:.5,shiftKey,clientX:rect.left+x*rect.width/816,clientY:rect.top+y*rect.height/1344}));
 },events);
}
async function circle(page:Page){
 await send(page,Array.from({length:49},(_,index)=>{const angle=index/48*Math.PI*2;return{type:index===0?'pointerdown':index===48?'pointerup':'pointermove',x:215+75*Math.cos(angle),y:260+60*Math.sin(angle)};}));
}
async function holdSelection(page:Page){
 await circle(page);await send(page,[{type:'pointerdown',x:215,y:260}]);
 await expect(frame(page).getByLabel('Selected ink actions')).toContainText('1 selected');
 await send(page,[{type:'pointerup',x:215,y:260}]);
}
async function stored(page:Page){return page.evaluate(()=>new Promise<Vault>((resolve,reject)=>{const request=indexedDB.open('joenotes-vault',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve(read.result);db.close();};read.onerror=()=>reject(read.error);};}));}
test('circle selection allows multiple changes until its check button finalizes',async({page})=>{
 await holdSelection(page);
 await frame(page).getByRole('button',{name:'Enlarge selection',exact:true}).click();
 await expect(frame(page).getByLabel('Selected ink actions')).toBeVisible();
 await frame(page).getByRole('button',{name:'Rotate selection',exact:true}).click();
 await frame(page).getByRole('button',{name:'Selection color',exact:true}).click();
 await frame(page).getByRole('button',{name:'Selection color sliders',exact:true}).click();
 await frame(page).getByLabel('Custom selection color',{exact:true}).fill('#22aa77');
 await frame(page).getByRole('button',{name:'Close color sliders',exact:true}).click();
 await expect(frame(page).getByLabel('Selected ink actions')).toBeVisible();
 await expect(frame(page).getByRole('button',{name:'Lasso (V)',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect.poll(async()=>(await stored(page)).notes[0].notebook!.pages[0].strokes[0].color).toBe('#22aa77');
 await frame(page).getByRole('button',{name:'Deselect ink',exact:true}).click();
 await expect(frame(page).getByRole('button',{name:'Pen (P)',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(frame(page).getByLabel('Selected ink actions')).toHaveCount(0);
});
test('clicking away finalizes temporary selection without adding ink',async({page})=>{
 await holdSelection(page);
 await send(page,[{type:'pointerdown',x:550,y:400},{type:'pointermove',x:570,y:410},{type:'pointerup',x:570,y:410}]);
 await expect(frame(page).getByRole('button',{name:'Pen (P)',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(frame(page).getByLabel('Selected ink actions')).toHaveCount(0);
 await expect.poll(async()=>(await stored(page)).notes[0].notebook!.pages[0].strokes.length).toBe(1);
});
test('circle hold restarts after repeated pencil movement during the same contact',async({page})=>{
 await circle(page);await send(page,[{type:'pointerdown',x:215,y:260}]);
 await page.waitForTimeout(180);await send(page,[{type:'pointermove',x:226,y:261}]);
 await page.waitForTimeout(180);await send(page,[{type:'pointermove',x:214,y:264}]);
 await expect(frame(page).getByLabel('Selected ink actions')).toContainText('1 selected');
 await send(page,[{type:'pointerup',x:214,y:264}]);
 await expect(frame(page).getByRole('button',{name:'Lasso (V)',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect.poll(async()=>(await stored(page)).notes[0].notebook!.pages[0].strokes.length).toBe(1);
});
test('clicking another page finalizes without drawing on that page',async({page})=>{
 await holdSelection(page);await frame(page).locator('.page-section').nth(1).scrollIntoViewIfNeeded();await expect(canvas(page,1)).toBeVisible();
 await send(page,[{type:'pointerdown',x:400,y:300},{type:'pointermove',x:420,y:320},{type:'pointerup',x:420,y:320}],1);
 await expect(frame(page).getByRole('button',{name:'Pen (P)',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(frame(page).getByLabel('Selected ink actions')).toHaveCount(0);
 expect((await stored(page)).notes[0].notebook!.pages[1].strokes).toHaveLength(0);
});
test('clicking the paper margin finalizes temporary selection',async({page})=>{
 await holdSelection(page);
 await frame(page).getByRole('main',{name:'Notebook pages',exact:true}).dispatchEvent('pointerdown',{pointerId:991,pointerType:'pen',button:0,buttons:1});
 await expect(frame(page).getByRole('button',{name:'Pen (P)',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(frame(page).getByLabel('Selected ink actions')).toHaveCount(0);
});
test('pressing Shift only on resize release still preserves the selection aspect ratio',async({page})=>{
 await holdSelection(page);
 await send(page,[{type:'pointerdown',x:259,y:289},{type:'pointermove',x:339,y:309},{type:'pointerup',x:339,y:309,shiftKey:true}]);
 await expect.poll(async()=>{const points=(await stored(page)).notes[0].notebook!.pages[0].strokes[0].points;return(points[1].x-points[0].x)/(points[1].y-points[0].y);}).toBeCloseTo(70/40,5);
 await expect(frame(page).getByLabel('Selected ink actions')).toBeVisible();
});
