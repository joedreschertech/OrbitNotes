import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
const frame=(page:Page)=>page.frameLocator('iframe.notebook-frame');
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Notebook editing',null,'editing-book',1);
 vault.notes[0].notebook!.pages[0].strokes=[{id:'selected',tool:'pen',penStyle:'ballpoint',color:'#243249',width:3,opacity:1,points:[{x:180,y:240,pressure:.5,time:1},{x:250,y:280,pressure:.5,time:2}]},{id:'neighbor',tool:'pen',penStyle:'ballpoint',color:'#386db3',width:3,opacity:1,points:[{x:440,y:240,pressure:.5,time:1},{x:500,y:280,pressure:.5,time:2}]}];
 await page.addInitScript(vault=>{if(!localStorage.getItem('joenotes.vault.v1'))localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({stylusOnly:true,holdToShape:false,circleLasso:true,scribbleErase:true,stabilization:0}));},vault);
 await page.goto('/');await expect(frame(page).getByTestId('ink-canvas')).toBeVisible();
});
async function stored(page:Page){return page.evaluate(()=>new Promise<Vault>((resolve,reject)=>{const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve(read.result as Vault);db.close();};read.onerror=()=>reject(read.error);};}));}
async function selectFirst(page:Page){
 await frame(page).getByRole('button',{name:'Lasso (V)',exact:true}).click();
 await frame(page).getByTestId('ink-canvas').evaluate(element=>{
  const surface=element as HTMLCanvasElement,r=element.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;
  for(const [type,x,y]of [['pointerdown',160,220],['pointermove',280,220],['pointermove',280,300],['pointermove',160,300],['pointerup',160,220]] as const)surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:r.left+x*r.width/816,clientY:r.top+y*r.height/1344}));
 });
 await expect(frame(page).getByLabel('Selected ink actions')).toContainText('1 selected');
}
test('selection swatch recolors only selected ink, preserves geometry and survives reload',async({page})=>{
 await selectFirst(page);await frame(page).getByRole('button',{name:'Selection color',exact:true}).click();
 await expect(frame(page).getByRole('dialog',{name:'Change selection color'})).toBeVisible();
 await page.screenshot({path:'verification/ipad-editing-1.19.png'});
 await frame(page).getByRole('button',{name:'Selection color #bf4d50',exact:true}).click();
 await expect.poll(async()=>(await stored(page)).notes[0].notebook!.pages[0].strokes[0].color).toBe('#bf4d50');
 let strokes=(await stored(page)).notes[0].notebook!.pages[0].strokes;expect(strokes[1].color).toBe('#386db3');expect(strokes[0].points.map(p=>[p.x,p.y])).toEqual([[180,240],[250,280]]);
 await frame(page).getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();await expect.poll(async()=>(await stored(page)).notes[0].notebook!.pages[0].strokes[0].color).toBe('#243249');
 await frame(page).getByRole('button',{name:'Redo (⇧⌘Z)',exact:true}).click();await page.waitForTimeout(1100);await page.reload();await expect(frame(page).getByTestId('ink-canvas')).toBeVisible();strokes=(await stored(page)).notes[0].notebook!.pages[0].strokes;expect(strokes[0].color).toBe('#bf4d50');
});
test('zoom controls sit next to pages and animate through intermediate scales',async({page})=>{
 const toolbar=frame(page).getByRole('group',{name:'Notebook actions'}),input=frame(page).getByTestId('ink-canvas');
 const start=await input.evaluate(el=>el.getBoundingClientRect().width);
 await toolbar.getByRole('button',{name:'Zoom in',exact:true}).click();
 await expect.poll(()=>input.evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(start+50);
 const samples=await input.evaluate(async el=>{const sizes:number[]=[];document.querySelector<HTMLButtonElement>('[aria-label="Zoom out"]')!.click();for(let i=0;i<18;i++){await new Promise(requestAnimationFrame);sizes.push(el.getBoundingClientRect().width);}return sizes;});
 expect(new Set(samples.map(s=>Math.round(s))).size).toBeGreaterThan(3);
 await expect.poll(()=>input.evaluate(el=>el.getBoundingClientRect().width)).toBeCloseTo(start,0);
});
test('circle-and-hold keeps selection after custom color until confirmed',async({page})=>{
 const input=frame(page).getByTestId('ink-canvas');
 await input.evaluate(element=>{
  const target=element as HTMLCanvasElement,r=target.getBoundingClientRect();target.setPointerCapture=()=>{};target.hasPointerCapture=()=>false;
  const send=(type:string,x:number,y:number)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:r.left+x*r.width/816,clientY:r.top+y*r.height/1344}));
  for(let i=0;i<=48;i++){const a=i/48*Math.PI*2;send(i===0?'pointerdown':i===48?'pointerup':'pointermove',215+75*Math.cos(a),260+60*Math.sin(a));}send('pointerdown',215,260);
 });
 await expect(frame(page).getByLabel('Selected ink actions')).toContainText('1 selected');
 await input.evaluate(el=>{const r=el.getBoundingClientRect();el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerId:81,pointerType:'pen',button:0,buttons:0,pressure:0,clientX:r.left+215*r.width/816,clientY:r.top+260*r.height/1344}));});
 await frame(page).getByRole('button',{name:'Selection color',exact:true}).click();
 await frame(page).getByRole('button',{name:'Selection color sliders',exact:true}).click();
 await frame(page).getByLabel('Custom selection color',{exact:true}).fill('#22aa77');
 await frame(page).getByRole('button',{name:'Close color sliders',exact:true}).click();
 await expect(frame(page).getByRole('button',{name:'Lasso (V)',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(frame(page).getByLabel('Selected ink actions')).toBeVisible();
 await frame(page).getByRole('button',{name:'Deselect ink',exact:true}).click();
 await expect(frame(page).getByRole('button',{name:'Pen (P)',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(frame(page).getByLabel('Selected ink actions')).toHaveCount(0);
 await expect.poll(async()=>(await stored(page)).notes[0].notebook!.pages[0].strokes.find(s=>s.id==='selected')!.color).toBe('#22aa77');
 expect((await stored(page)).notes[0].notebook!.pages[0].strokes.find(s=>s.id==='neighbor')!.color).toBe('#386db3');
});
test('Insert follows lasso in the tool row',async({page})=>{
 const labels=await frame(page).getByRole('toolbar',{name:'Writing tools'}).getByRole('button').evaluateAll(elements=>elements.map(el=>el.getAttribute('aria-label')));
 expect(labels.indexOf('Insert')).toBe(labels.indexOf('Lasso (V)')+1);
 await frame(page).getByRole('button',{name:'Insert',exact:true}).click();await expect(frame(page).getByRole('button',{name:'Create new pages',exact:true})).toBeVisible();
});
test('zoom and notebook actions remain visible on portrait iPad widths',async({page})=>{
 for(const width of [1024,834,641]){
  await page.setViewportSize({width,height:1194});
  const positions=await frame(page).locator('.writing-tool-rail').evaluate(el=>{
   const box=el.getBoundingClientRect();return [...el.querySelectorAll<HTMLElement>('.writing-rail-actions button')].map(button=>{const r=button.getBoundingClientRect();return {name:button.getAttribute('aria-label'),inside:r.left>=box.left-.5&&r.right<=box.right+.5,top:r.top};});
  });
  expect(positions.every(p=>p.inside),JSON.stringify(positions)).toBe(true);expect(Math.max(...positions.map(p=>p.top))-Math.min(...positions.map(p=>p.top))).toBeLessThan(2);
 }
});
