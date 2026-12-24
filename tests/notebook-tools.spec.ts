import {test,expect,type Page} from '@playwright/test';
import type {Vault} from '../src/vault';
type XY=[number,number];
const title='Handwriting notebook';
const seed={version:1,folders:[{id:'personal',name:'Personal',parentId:null}],notes:[{id:'baseline',title:'Typed note',folderId:'personal',content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Typed notes remain separate.'}]}]},createdAt:1,updatedAt:1}],activeNoteId:'baseline'};
const frame=(page:Page)=>page.frameLocator('iframe.notebook-frame');
const canvas=(page:Page)=>frame(page).getByTestId('ink-canvas').first();
async function stored(page:Page):Promise<Vault>{
 return page.evaluate(()=>new Promise((resolve,reject)=>{const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,request=db.transaction('vault').objectStore('vault').get('current');request.onsuccess=()=>{resolve(request.result);db.close();};request.onerror=()=>reject(request.error);};}));
}
async function book(page:Page){return (await stored(page)).notes.find(note=>note.title===title)!.notebook!;}
async function count(page:Page,value:number){await expect.poll(async()=>(await book(page)).pages[0].strokes.length).toBe(value);}
async function gesture(page:Page,points:XY[],coalesced=false,repeat=1){
 await canvas(page).evaluate((element,{points,coalesced,repeat})=>{
  const surface=element as HTMLCanvasElement,rect=surface.getBoundingClientRect();surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;surface.releasePointerCapture=()=>{};
  const make=(type:string,[x,y]:[number,number])=>new PointerEvent(type,{bubbles:true,pointerId:81,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344});
  for(let n=0;n<repeat;n++){
   const offset=points.map(([x,y])=>[x+n%8*50,y+Math.floor(n/8)*55] as [number,number]);
   surface.dispatchEvent(make('pointerdown',offset[0]));
   if(coalesced){const event=make('pointermove',offset.at(-1)!);Object.defineProperty(event,'getCoalescedEvents',{value:()=>offset.slice(1).map(point=>make('pointermove',point))});surface.dispatchEvent(event);}
   else for(const point of offset.slice(1,-1))surface.dispatchEvent(make('pointermove',point));
   surface.dispatchEvent(make('pointerup',offset.at(-1)!));
  }
 },{points,coalesced,repeat});
}
test.beforeEach(async({page})=>{
 await page.addInitScript(seed=>{
  if(!localStorage.getItem('joenotes.vault.v1'))localStorage.setItem('joenotes.vault.v1',JSON.stringify(seed));
  localStorage.setItem('joewrites-ipad-initialized','1');
  if(!localStorage.getItem('joenotes.handwriting.settings.v1'))localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({stylusOnly:false,stabilization:0,holdToShape:false,circleLasso:false,autoDeselectEraser:false}));
  localStorage.setItem('joenotes.theme','dark');
 },seed);
 await page.goto('/');await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Typed note');
 await page.getByRole('button',{name:'New notebook',exact:true}).first().click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('Notebook title',{exact:true}).fill(title);await dialog.getByRole('button',{name:'Create notebook',exact:true}).click();
 await expect(canvas(page)).toBeVisible();await expect.poll(async()=>(await stored(page)).notes.some(note=>note.title===title)).toBe(true);
});

test('lasso selection attaches every selected stroke when the assistant opens',async({page})=>{
 await gesture(page,[[180,240],[205,255],[230,240]]);
 await gesture(page,[[250,240],[275,255],[300,240]]);
 await frame(page).getByRole('button',{name:'Lasso (V)',exact:true}).click();
 await gesture(page,[[160,220],[320,220],[320,280],[160,280],[160,220]],true);
 await expect(frame(page).getByLabel('Selected ink actions')).toContainText('2 selected');
 await page.getByRole('button',{name:'Show AI assistant',exact:true}).click();
 await expect(page.getByRole('region',{name:'Handwriting attached to AI'})).toContainText('Selected ink · 2 strokes');
 await expect(page.getByRole('button',{name:'Selected ink · 2 strokes'})).toHaveAttribute('aria-pressed','true');
});

test('embedded notebook retains legal paper and all five writing tools',async({page})=>{
 expect((await book(page)).pages[0].paper).toBe('legal');
 await expect(frame(page).getByRole('toolbar',{name:'Writing tools'}).getByRole('button')).toHaveCount(6);
 for(const name of ['Pen (P)','Pencil (2)','Highlighter (H)','Eraser (E)','Lasso (V)'])await expect(frame(page).getByRole('button',{name,exact:true})).toBeVisible();
 await expect(frame(page).locator('.writing-brand')).toBeHidden();
});

test('32 rapid writing strokes survive the host vault and full reload',async({page})=>{
 await gesture(page,[[160,220],[175,240],[190,220]],false,32);await count(page,32);
 const before=(await book(page)).pages[0].strokes;expect(new Set(before.map(stroke=>stroke.id)).size).toBe(32);
 await page.reload();await expect(canvas(page)).toBeVisible();expect((await book(page)).pages[0].strokes).toEqual(before);
});

test('scribble removes touched handwriting and undo restores it through the host',async({page})=>{
 await gesture(page,[[150,300],[500,300]]);await count(page,1);const before=(await book(page)).pages[0].strokes;
 await gesture(page,[[240,280],[420,288],[235,296],[425,304],[235,312],[420,320]]);await count(page,0);
 await frame(page).getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();await count(page,1);expect((await book(page)).pages[0].strokes).toEqual(before);
});

test('an uneven natural scratch erases every touched old stroke and remains undoable',async({page})=>{
 await gesture(page,[[340,270],[340,350]]);await gesture(page,[[360,270],[360,350]]);await gesture(page,[[470,270],[470,350]]);await count(page,3);
 const original=(await book(page)).pages[0].strokes;
 await canvas(page).evaluate(element=>{
  const rect=element.getBoundingClientRect(),start=performance.now(),points=[[300,300],[390,307],[317,313],[383,322],[331,317],[376,331]];
  points.forEach(([x,y],i)=>{const type=i===0?'pointerdown':i===points.length-1?'pointerup':'pointermove';const event=new PointerEvent(type,{bubbles:true,pointerId:84,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344});Object.defineProperty(event,'timeStamp',{value:start+i*85});element.dispatchEvent(event);});
 });
 await count(page,1);expect((await book(page)).pages[0].strokes[0].id).toBe(original[2].id);
 await frame(page).getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();await count(page,3);
 expect((await book(page)).pages[0].strokes).toEqual(original);
});

test('a quick three-sweep letter over old handwriting stays ink and supports undo',async({page})=>{
 await gesture(page,[[280,270],[280,345]]);await gesture(page,[[330,270],[330,345]]);await gesture(page,[[480,270],[480,345]]);await count(page,3);
 const original=(await book(page)).pages[0].strokes;
 await canvas(page).evaluate(element=>{
  const rect=element.getBoundingClientRect(),start=performance.now();
  const points=[[230,276],[420,294],[260,313],[390,333]];
  points.forEach(([x,y],index)=>{const type=index===0?'pointerdown':index===points.length-1?'pointerup':'pointermove';const event=new PointerEvent(type,{bubbles:true,pointerId:83,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.6,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344});Object.defineProperty(event,'timeStamp',{value:start+index*90});element.dispatchEvent(event);});
 });
 await count(page,4);expect((await book(page)).pages[0].strokes.slice(0,3)).toEqual(original);
 await frame(page).getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();await count(page,3);expect((await book(page)).pages[0].strokes).toEqual(original);
 await frame(page).getByRole('button',{name:'Redo (⇧⌘Z)',exact:true}).click();await count(page,4);
 await page.reload();await expect(canvas(page)).toBeVisible();expect((await book(page)).pages[0].strokes.slice(0,3)).toEqual(original);
});

test('overlapping circular letters stay ink instead of erasing written words',async({page})=>{
 await gesture(page,[[280,270],[280,350]]);await gesture(page,[[340,270],[340,350]]);await gesture(page,[[480,270],[480,350]]);await count(page,3);
 const original=(await book(page)).pages[0].strokes;
 await canvas(page).evaluate(element=>{
  const rect=element.getBoundingClientRect(),start=performance.now(),steps=96;
  for(let i=0;i<=steps;i++){
   const angle=i/steps*Math.PI*5.5,x=310+(58+8*Math.sin(angle*1.7))*Math.cos(angle),y=310+(30+5*Math.cos(angle*2.1))*Math.sin(angle);
   const type=i===0?'pointerdown':i===steps?'pointerup':'pointermove';const event=new PointerEvent(type,{bubbles:true,pointerId:84,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.6,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344});Object.defineProperty(event,'timeStamp',{value:start+i*12});element.dispatchEvent(event);
  }
 });
 await count(page,4);expect((await book(page)).pages[0].strokes.slice(0,3)).toEqual(original);
 await frame(page).getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();await count(page,3);expect((await book(page)).pages[0].strokes).toEqual(original);
 await frame(page).getByRole('button',{name:'Redo (⇧⌘Z)',exact:true}).click();await count(page,4);
 await page.reload();await expect(canvas(page)).toBeVisible();expect((await book(page)).pages[0].strokes.slice(0,3)).toEqual(original);
});

test('a densely sampled out-and-back Pencil letter preserves existing writing',async({page})=>{
 await gesture(page,[[300,270],[300,350]]);await count(page,1);
 await canvas(page).evaluate(element=>{
  const rect=element.getBoundingClientRect(),start=performance.now();
  for(let i=0;i<=80;i++){
   const x=i<=40?230+i*4:390-(i-40)*4,y=305+i*.07,type=i===0?'pointerdown':i===80?'pointerup':'pointermove';
   const event=new PointerEvent(type,{bubbles:true,pointerId:85,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.6,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344});Object.defineProperty(event,'timeStamp',{value:start+i*6});element.dispatchEvent(event);
  }
 });
 await count(page,2);await frame(page).getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();await count(page,1);
});

test('scribble erases raw Pencil contact at maximum stabilization and preserves nearby ink',async({page})=>{
 await gesture(page,[[421,310],[421,350]]);await gesture(page,[[470,310],[470,350]]);await count(page,2);
 const before=(await book(page)).pages[0].strokes;
 await frame(page).getByLabel('Stroke stabilization',{exact:true}).focus();
 await frame(page).getByLabel('Stroke stabilization',{exact:true}).press('End');
 await expect(frame(page).getByLabel('Stroke stabilization',{exact:true})).toHaveValue('100');
 await canvas(page).evaluate(element=>{
  const rect=element.getBoundingClientRect();let time=performance.now();
  const send=(type:string,x:number,y:number)=>{const event=new PointerEvent(type,{bubbles:true,pointerId:82,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.65,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344});Object.defineProperty(event,'timeStamp',{value:time});element.dispatchEvent(event);time+=4;};
  send('pointerdown',230,310);
  for(let run=0;run<6;run++)for(let sample=1;sample<=95;sample++){const fraction=sample/95;send('pointermove',run%2?420-190*fraction:230+190*fraction,310+(run+fraction)*6);}
  send('pointerup',230,346);
 });
 await count(page,1);expect((await book(page)).pages[0].strokes).toEqual([before[1]]);
 await page.reload();await expect(canvas(page)).toBeVisible();expect((await book(page)).pages[0].strokes).toEqual([before[1]]);
});

test('coalesced closed lasso selects crossing ink and drags that selection',async({page})=>{
 await gesture(page,[[150,300],[500,300]]);await count(page,1);const before=(await book(page)).pages[0].strokes[0];
 await frame(page).getByRole('button',{name:'Lasso (V)',exact:true}).click();
 await gesture(page,[[220,260],[430,260],[430,340],[220,340],[220,260]],true);
 await expect(frame(page).getByText('1 selected',{exact:true})).toBeVisible();
 await gesture(page,[[270,300],[300,330]]);
 await expect.poll(async()=>(await book(page)).pages[0].strokes[0].points[0].x).toBeCloseTo(before.points[0].x+30,1);
});

test('eraser uses release position even when no movement event arrives',async({page})=>{
 await gesture(page,[[150,300],[500,300]]);await count(page,1);
 await frame(page).getByRole('button',{name:'Eraser (E)',exact:true}).click();await gesture(page,[[300,260],[300,350]]);await count(page,0);
 await page.reload();await expect(canvas(page)).toBeVisible();expect((await book(page)).pages[0].strokes).toHaveLength(0);
});

test('hold feedback waits for a pause and resizing preserves one snapped rectangle',async({page})=>{
 await frame(page).getByRole('button',{name:'Writing settings',exact:true}).click();await frame(page).getByLabel('Draw and hold').check();await frame(page).getByRole('button',{name:'Close dialog',exact:true}).click();
 const box=(await canvas(page).boundingBox())!,xy=(x:number,y:number)=>({x:box.x+x*box.width/816,y:box.y+y*box.height/1344});
 const alpha=()=>frame(page).getByTestId('ink-overlay').first().evaluate(element=>{const surface=element as HTMLCanvasElement,paint=surface.getBoundingClientRect(),paper=surface.parentElement!.querySelector('[data-testid="ink-canvas"]')!.getBoundingClientRect(),r=surface.width/paint.width;const x=(paper.left+200*paper.width/816-paint.left)*r,y=(paper.top+225*paper.height/1344-paint.top)*r;const pixels=surface.getContext('2d')!.getImageData(Math.round(x)-1,Math.round(y)-1,3,3).data;return Math.max(...Array.from(pixels).filter((_,i)=>i%4===3));});
 const start=xy(200,240);await page.mouse.move(start.x,start.y);await page.mouse.down();
 for(const [x,y] of [[400,240],[400,360],[200,360],[200,240]]){const point=xy(x,y);await page.mouse.move(point.x,point.y,{steps:5});}
 await page.waitForTimeout(40);expect(await alpha()).toBe(0);
 await page.waitForTimeout(200);expect(await alpha()).toBeGreaterThan(0);
 await page.waitForTimeout(460);await expect(frame(page).getByText('Shape snapped — keep holding and drag to resize',{exact:true})).toBeVisible();
 const resized=xy(300,300);await page.mouse.move(resized.x,resized.y,{steps:8});await page.mouse.up();await count(page,1);
 const shape=(await book(page)).pages[0].strokes[0];expect(shape.shape).toBe('rectangle');expect(shape.points).toHaveLength(5);expect(Math.max(...shape.points.map(p=>p.x))-Math.min(...shape.points.map(p=>p.x))).toBeGreaterThan(280);
});

test('deliberate final-page wheel pull creates one matching page inside the notebook',async({page})=>{
 await expect(frame(page).getByRole('progressbar',{name:'Hold to add a page'})).toHaveCount(0);
 await frame(page).locator('.paper-scroll').evaluate(element=>{element.scrollTop=element.scrollHeight;});
 const box=(await page.locator('iframe.notebook-frame').boundingBox())!;await page.mouse.move(box.x+box.width*.5,box.y+box.height-90);
 for(let i=0;i<6;i++)await page.mouse.wheel(0,45);
 await expect(frame(page).getByRole('progressbar',{name:'Hold to add a page'})).toBeVisible();
 await expect.poll(async()=>(await book(page)).pages.length).toBe(2);await page.waitForTimeout(400);
 expect((await book(page)).pages).toHaveLength(2);expect((await book(page)).pages[1].paper).toBe('legal');
});

test('simulated Pencil pressure and tilt reach the stored notebook',async({page})=>{
 const box=(await canvas(page).boundingBox())!,cdp=await page.context().newCDPSession(page),xy=(x:number,y:number)=>({x:box.x+x*box.width/816,y:box.y+y*box.height/1344});
 await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',...xy(180,240),button:'left',buttons:1,clickCount:1,pointerType:'pen',force:.2,tiltX:20,tiltY:10});
 for(let i=1;i<=12;i++)await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',...xy(180+i*12,240+i),button:'left',buttons:1,pointerType:'pen',force:.2+i*.05,tiltX:20,tiltY:10});
 await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',...xy(324,252),button:'left',buttons:0,clickCount:1,pointerType:'pen',force:0});await count(page,1);
 const points=(await book(page)).pages[0].strokes[0].points;expect(Math.min(...points.map(p=>p.pressure))).toBeLessThan(.3);expect(Math.max(...points.map(p=>p.pressure))).toBeGreaterThan(.75);expect(points.some(p=>p.tiltX===20&&p.tiltY===10)).toBe(true);
});

test('iPad layout inherits OrbitNotes theme and keeps writing controls inside the frame',async({page})=>{
 await page.setViewportSize({width:834,height:1194});
 await expect(frame(page).locator('html')).toHaveAttribute('data-theme','dark');
 expect(await frame(page).locator('html').evaluate(element=>element.scrollWidth<=innerWidth)).toBe(true);
 expect(await page.locator('html').evaluate(element=>element.scrollWidth<=innerWidth)).toBe(true);
 await expect.poll(()=>frame(page).locator('.paper-scroll').evaluate(element=>element.scrollWidth<=element.clientWidth+1)).toBe(true);
 await expect(frame(page).getByRole('button',{name:'Lasso (V)',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Workspace settings',exact:true}).click();await page.getByRole('button',{name:'Dark gray',exact:true}).click();await page.getByRole('button',{name:'Close dialog',exact:true}).click();
 await expect(frame(page).locator('html')).toHaveAttribute('data-theme','light');await page.screenshot({path:'verification/notebook-ipad-light.png'});
});

test('notebook title lives in the top path and bottom bars leave the paper unobstructed',async({page})=>{
 await page.setViewportSize({width:834,height:1194});
 await expect(page.locator('.writing-pane.is-notebook .note-heading')).toHaveCount(0);
 expect((await page.locator('.topbar').boundingBox())!.height).toBeLessThanOrEqual(40);
 const titleButton=page.locator('.topbar').getByRole('button',{name:'Notebook title',exact:true});await expect(titleButton).toHaveText(title);
 await expect(page.getByRole('button',{name:'Note options',exact:true})).toBeVisible();
 await expect(frame(page).locator('footer.statusbar')).toBeHidden();await expect(page.locator('.main-workspace>footer.statusbar')).toBeHidden();
 expect((await frame(page).locator('.paper').first().boundingBox())!.y).toBeLessThan(320);
 await titleButton.click();const titleField=page.locator('.topbar').getByRole('textbox',{name:'Notebook title',exact:true});await titleField.fill('Renamed in the top bar');await titleField.press('Enter');
 await expect.poll(async()=>(await stored(page)).notes.find(note=>note.kind==='notebook')?.title).toBe('Renamed in the top bar');
 await page.reload();await expect(page.locator('.topbar').getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Renamed in the top bar');await expect(canvas(page)).toBeVisible();
 await page.getByRole('button',{name:'Hide sidebar',exact:true}).click();
 await page.setViewportSize({width:390,height:844});expect(await page.locator('html').evaluate(element=>element.scrollWidth<=innerWidth)).toBe(true);await expect(page.locator('.topbar').getByLabel('Notebook title',{exact:true})).toBeVisible();
 expect((await page.locator('.topbar').getByLabel('Notebook title',{exact:true}).boundingBox())!.width).toBeGreaterThan(100);
 await page.screenshot({path:'verification/notebook-compact-header.png'});
});

for(const savedZoom of [1,1.7])test(`iPad paper fits on opening with saved zoom ${savedZoom} and preserves explicit zoom`,async({page})=>{
 await page.setViewportSize({width:834,height:1194});
 await page.evaluate(zoom=>{const key='joenotes.handwriting.settings.v1',settings=JSON.parse(localStorage.getItem(key)!);localStorage.setItem(key,JSON.stringify({...settings,zoom}));},savedZoom);
 await page.reload();await expect(canvas(page)).toBeVisible();
 const fits=()=>frame(page).locator('.paper-scroll').evaluate(element=>{const viewport=element.getBoundingClientRect(),paper=element.querySelector('.paper')!.getBoundingClientRect();return paper.left>=viewport.left&&paper.right<=viewport.right&&paper.width<=element.clientWidth;});
 await expect.poll(fits).toBe(true);
 const initialWidth=await frame(page).locator('.paper').first().evaluate(element=>element.getBoundingClientRect().width);
 await page.setViewportSize({width:1024,height:1194});
 await expect.poll(()=>frame(page).locator('.paper').first().evaluate(element=>element.getBoundingClientRect().width)).toBeGreaterThan(initialWidth+100);await expect.poll(fits).toBe(true);
 await page.setViewportSize({width:834,height:1194});await expect.poll(fits).toBe(true);
 await page.getByRole('button',{name:'Workspace settings',exact:true}).click();await page.getByRole('button',{name:'Dark gray',exact:true}).click();await page.getByRole('button',{name:'Close dialog',exact:true}).click();
 await expect(frame(page).locator('html')).toHaveAttribute('data-theme','light');await expect.poll(fits).toBe(true);
 await frame(page).locator('.paper-scroll').evaluate(element=>element.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,ctrlKey:true,deltaY:-100,clientX:300,clientY:300})));
 await expect.poll(()=>frame(page).locator('.paper').first().evaluate(element=>element.getBoundingClientRect().width)).toBeGreaterThan(initialWidth);
 const explicitWidth=await frame(page).locator('.paper').first().evaluate(element=>element.getBoundingClientRect().width);
 await page.setViewportSize({width:1024,height:1194});
 await expect.poll(()=>frame(page).locator('.paper').first().evaluate(element=>element.getBoundingClientRect().width)).toBeCloseTo(explicitWidth,1);
});
