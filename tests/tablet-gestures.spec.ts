import {test,expect,type Page} from '@playwright/test';
import {createNotebookNote} from '../src/vault';
const initial=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Tablet gestures',null,'tablet-book',1);
const notebook=(page:Page)=>page.frameLocator('iframe.notebook-frame');
test.beforeEach(async({page})=>{
 await page.setViewportSize({width:834,height:1000});
 await page.addInitScript(vault=>{localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joewrites-ipad-initialized','1');},initial);
 await page.goto('/');await expect(notebook(page).getByTestId('ink-canvas').first()).toBeVisible();
});
async function navigation(page:Page,scenario:'after-pen'|'pinch-release'|'margin-pinch'|'cancel'){
 return notebook(page).locator('.paper-scroll').evaluate(async(root,scenario)=>{
  const scroll=root as HTMLElement,canvas=root.querySelector<HTMLCanvasElement>('[data-testid="ink-canvas"]')!;
  const rect=canvas.getBoundingClientRect();
  const target=scenario==='margin-pinch'?scroll:canvas;
  const send=(type:string,id:number,x:number,y:number,pointerType='touch')=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType,button:0,buttons:type==='pointerup'||type==='pointercancel'?0:1,pressure:.5,width:10,height:10,clientX:x,clientY:y}));
  const step=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
  const width=()=>root.querySelector<HTMLElement>('.page-section')!.getBoundingClientRect().width;
  scroll.scrollTop=150;const start=scroll.scrollTop;
  const x=Math.max(rect.left+60,200),y=Math.max(rect.top+200,500);
  if(scenario==='after-pen'){
   send('pointerdown',60,x,y,'pen');send('pointerup',60,x,y,'pen');
   send('pointerdown',61,x,y);send('pointermove',61,x,y-80);send('pointerup',61,x,y-80);
   return {start,end:scroll.scrollTop};
  }
  if(scenario==='cancel'){
   send('pointerdown',61,x,y);send('pointermove',61,x,y-30);send('pointercancel',61,x,y-30);
   const before=scroll.scrollTop;send('pointerdown',62,x,y);send('pointermove',62,x,y-80);send('pointerup',62,x,y-80);
   return {start:before,end:scroll.scrollTop};
  }
  const beforeWidth=width();send('pointerdown',61,x,y);send('pointerdown',62,x+160,y);
  send('pointermove',62,x+230,y);await step();const zoomedWidth=width();
  send('pointerup',62,x+230,y);const beforePan=scroll.scrollTop;
  send('pointermove',61,x,y-80);send('pointerup',61,x,y-80);await step();
  return {start:beforePan,end:scroll.scrollTop,beforeWidth,zoomedWidth};
 },scenario);
}
test('two resting finger contacts between Pencil letters cannot undo the last letter',async({page})=>{
 const commands=await notebook(page).locator('.paper-scroll').evaluate(root=>{
  const target=root.querySelector('[data-testid="ink-canvas"]')!;let commands=0;window.addEventListener('joewrites-command',()=>commands++);
  const send=(type:string,id:number,pointerType:string,pressure=0)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType,button:0,buttons:type==='pointerup'?0:1,pressure,width:10,height:10,clientX:300+id%2*40,clientY:450}));
  for(let letter=0;letter<20;letter++){
   send('pointerdown',51,'pen',.5);send('pointermove',51,'pen',.5);send('pointerup',51,'pen');
   send('pointerdown',52,'touch');send('pointerdown',53,'touch');send('pointerup',52,'touch');send('pointerup',53,'touch');
  }
  return commands;
 });
 expect(commands).toBe(0);
 await expect.poll(()=>page.evaluate(()=>new Promise<number>(resolve=>{const request=indexedDB.open('joenotes-vault',1);request.onsuccess=()=>{const db=request.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve(read.result.notes[0].notebook.pages[0].strokes.length);db.close();};};}))).toBe(20);
});

test('a deliberate two-finger Undo tap still works after writing has stopped',async({page})=>{
 const commands=await notebook(page).locator('.paper-scroll').evaluate(async root=>{
  const target=root.querySelector('[data-testid="ink-canvas"]')!;let commands=0;window.addEventListener('joewrites-command',()=>commands++);
  const send=(type:string,id:number,pointerType:string)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType,button:0,buttons:type==='pointerup'?0:1,pressure:pointerType==='pen'&&type!=='pointerup'?.5:0,width:10,height:10,clientX:300+id%2*40,clientY:450}));
  send('pointerdown',51,'pen');send('pointerup',51,'pen');await new Promise(resolve=>setTimeout(resolve,1250));
  send('pointerdown',52,'touch');send('pointerdown',53,'touch');send('pointerup',52,'touch');send('pointerup',53,'touch');return commands;
 });
 expect(commands).toBe(1);
});

test('one finger scrolls immediately after lifting the Pencil',async({page})=>{
 const result=await navigation(page,'after-pen');expect(result.end-result.start).toBeGreaterThan(60);
});
test('pinch smoothly changes page zoom and one remaining finger immediately resumes scrolling',async({page})=>{
 const result=await navigation(page,'pinch-release');expect(result.zoomedWidth!).toBeGreaterThan(result.beforeWidth!*1.2);expect(result.end-result.start).toBeGreaterThan(60);
});
test('pinching margins also zooms and cancellation never leaves finger navigation stuck',async({page})=>{
 const pinch=await navigation(page,'margin-pinch');expect(pinch.zoomedWidth!).toBeGreaterThan(pinch.beforeWidth!*1.2);
 const pan=await navigation(page,'cancel');expect(pan.end-pan.start).toBeGreaterThan(60);
});

test('small pinches are not undo taps and immediate pinch-to-pan transitions keep their position',async({page})=>{
 const result=await notebook(page).locator('.paper-scroll').evaluate(async element=>{
  const root=element as HTMLElement,canvas=root.querySelector<HTMLCanvasElement>('[data-testid="ink-canvas"]')!,rect=canvas.getBoundingClientRect();
  let commands=0;window.addEventListener('joewrites-command',()=>commands++);
  const send=(type:string,id:number,x:number,y:number)=>canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:'touch',button:0,buttons:type==='pointerup'?0:1,width:10,height:10,clientX:x,clientY:y}));
  root.scrollTop=150;const x=rect.x+200,y=500;
  send('pointerdown',71,x,y);send('pointerdown',72,x+160,y);send('pointermove',72,x+164,y);send('pointerup',72,x+164,y);send('pointerup',71,x,y);
  await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
  send('pointerdown',73,x,y);send('pointerdown',74,x+160,y);send('pointermove',74,x+220,y);send('pointerup',74,x+220,y);send('pointermove',73,x,y-40);
  await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
  const before=root.scrollTop;send('pointermove',73,x,y-100);send('pointerup',73,x,y-100);
  return {commands,delta:root.scrollTop-before};
 });
 expect(result.commands).toBe(0);expect(result.delta).toBeGreaterThan(55);expect(result.delta).toBeLessThan(65);
});

for(const direction of [[0,1],[Math.SQRT1_2,Math.SQRT1_2],[1,0]])test(`pinches scale in either direction along ${direction.join(',')}`,async({page})=>{
 const result=await notebook(page).locator('.paper-scroll').evaluate(async(element,direction)=>{
  const root=element as HTMLElement,target=root.querySelector('canvas[data-testid]')!,box=target.getBoundingClientRect();
  const center={x:box.left+box.width/2,y:Math.max(box.top+180,450)},[dx,dy]=direction;
  const send=(type:string,id:number,distance:number)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:'touch',width:10,height:10,buttons:type==='pointerup'?0:1,clientX:center.x+dx*distance,clientY:center.y+dy*distance}));
  const settle=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
  const width=()=>root.querySelector('.paper')!.getBoundingClientRect().width;
  const initial=width();send('pointerdown',111,-70);send('pointerdown',112,70);send('pointermove',111,-100);send('pointermove',112,100);await settle();const larger=width();
  send('pointermove',111,-45);send('pointermove',112,45);await settle();const smaller=width();send('pointerup',111,-45);send('pointerup',112,45);
  return {initial,larger,smaller};
 },direction);
 expect(result.larger).toBeGreaterThan(result.initial*1.3);expect(result.smaller).toBeLessThan(result.initial*.8);
});

test('close diagonal pinches stay zoom gestures and consecutive pinches use the latest requested scale',async({page})=>{
 const result=await notebook(page).locator('.paper-scroll').evaluate(async element=>{
  const root=element as HTMLElement,target=root.querySelector('canvas[data-testid="ink-canvas"]')!;
  let commands=0;window.addEventListener('joewrites-command',()=>commands++);
  const send=(type:string,id:number,d:number)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:'touch',width:10,height:10,buttons:type==='pointerup'?0:1,clientX:300+d/Math.SQRT2,clientY:450+d/Math.SQRT2}));
  const width=()=>root.querySelector('.paper')!.getBoundingClientRect().width,initial=width();
  // Less than two pixels of separation change is significant at a close start.
  send('pointerdown',191,-10);send('pointerdown',192,10);send('pointermove',192,11.5);send('pointerup',192,11.5);send('pointerup',191,-10);
  // Start the next pinch before React's animation-frame update has rendered.
  send('pointerdown',193,-10);send('pointerdown',194,10);send('pointermove',194,20);send('pointerup',194,20);send('pointerup',193,-10);
  await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
  return {commands,initial,final:width()};
 });
 expect(result.commands).toBe(0);expect(result.final/result.initial).toBeCloseTo(1.075*1.5,1);
});

test('a quick finger flick coasts after release and stops immediately for a new Pencil contact',async({page})=>{
 const result=await notebook(page).locator('.paper-scroll').evaluate(async(element)=>{
  const root=element as HTMLElement,target=root.querySelector('canvas[data-testid]')!;
  const send=(type:string,id:number,y:number,pointerType='touch')=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType,width:10,height:10,buttons:type==='pointerup'?0:1,pressure:.5,clientX:300,clientY:y}));
  root.scrollTop=100;send('pointerdown',121,650);await new Promise(r=>setTimeout(r,20));send('pointermove',121,610);await new Promise(r=>setTimeout(r,20));send('pointermove',121,560);send('pointerup',121,560);
  const released=root.scrollTop;await new Promise(r=>setTimeout(r,100));const coasted=root.scrollTop;
  send('pointerdown',122,500,'pen');const stopped=root.scrollTop;await new Promise(r=>setTimeout(r,100));const after=root.scrollTop;send('pointerup',122,500,'pen');
  return {released,coasted,stopped,after};
 });
 expect(result.coasted).toBeGreaterThan(result.released+25);expect(result.after).toBeCloseTo(result.stopped,0);
});

for(const interrupt of ['touch','control','wheel','blur'])test(`momentum stops immediately for ${interrupt}`,async({page})=>{
 const result=await notebook(page).locator('.paper-scroll').evaluate(async(element,interrupt)=>{
  const root=element as HTMLElement,target=root.querySelector('canvas[data-testid]')!;
  const send=(type:string,id:number,y:number)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:'touch',width:10,height:10,buttons:type==='pointerup'?0:1,clientX:300,clientY:y}));
  root.scrollTop=100;send('pointerdown',131,650);await new Promise(r=>setTimeout(r,20));send('pointermove',131,610);await new Promise(r=>setTimeout(r,20));send('pointermove',131,560);send('pointerup',131,560);
  await new Promise(r=>setTimeout(r,40));
  if(interrupt==='touch')send('pointerdown',132,500);
  if(interrupt==='control')document.querySelector('button')!.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:133,pointerType:'touch',width:10,height:10}));
  if(interrupt==='wheel')root.dispatchEvent(new WheelEvent('wheel',{bubbles:true}));
  if(interrupt==='blur')window.dispatchEvent(new Event('blur'));
  const stopped=root.scrollTop;await new Promise(r=>setTimeout(r,100));const after=root.scrollTop;
  if(interrupt==='touch')send('pointerup',132,500);
  return {stopped,after};
 },interrupt);
 expect(result.after).toBeCloseTo(result.stopped,0);
});

test('coasting into the notebook edge never starts a page creation hold',async({page})=>{
 const result=await notebook(page).locator('.paper-scroll').evaluate(async element=>{
  const root=element as HTMLElement,target=root.querySelector('canvas[data-testid]')!;
  const send=(type:string,y:number)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:141,pointerType:'touch',width:10,height:10,buttons:type==='pointerup'?0:1,clientX:300,clientY:y}));
  const pages=root.querySelectorAll('.page-section').length;
  root.scrollTop=root.scrollHeight-root.clientHeight-160;
  send('pointerdown',650);await new Promise(r=>setTimeout(r,20));send('pointermove',610);await new Promise(r=>setTimeout(r,20));send('pointermove',560);send('pointerup',560);
  await new Promise(r=>setTimeout(r,1100));
  return {pages,after:root.querySelectorAll('.page-section').length,remaining:root.scrollHeight-root.clientHeight-root.scrollTop,indicator:!!document.querySelector('.page-pull-indicator')};
 });
 expect(result.remaining).toBeLessThan(1);expect(result.after).toBe(result.pages);expect(result.indicator).toBe(false);
});

test('holding a finger still before lifting does not launch stale momentum',async({page})=>{
 const result=await notebook(page).locator('.paper-scroll').evaluate(async element=>{
  const root=element as HTMLElement,target=root.querySelector('canvas[data-testid]')!;
  const send=(type:string,y:number)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:151,pointerType:'touch',width:10,height:10,buttons:type==='pointerup'?0:1,clientX:300,clientY:y}));
  root.scrollTop=100;send('pointerdown',650);send('pointermove',560);await new Promise(r=>setTimeout(r,120));send('pointerup',560);
  const released=root.scrollTop;await new Promise(r=>setTimeout(r,100));return {released,after:root.scrollTop};
 });
 expect(result.after).toBeCloseTo(result.released,0);
});

for(const palmTiming of ['before','during'])test(`a palm resting ${palmTiming} Pencil contact stays rejected until lifted while a fresh finger scrolls immediately`,async({page})=>{
 const result=await notebook(page).locator('.paper-scroll').evaluate((element,palmTiming)=>{
  const root=element as HTMLElement,canvas=root.querySelector<HTMLCanvasElement>('canvas[data-testid]')!;
  // Synthetic PointerEvents cannot acquire real capture. Model the capture held by InkCanvas during Pencil contact.
  canvas.hasPointerCapture=(id:number)=>id===161;
  let palmMovesOnCanvas=0;canvas.addEventListener('pointermove',event=>{if(event.pointerId===162)palmMovesOnCanvas++;});
  const send=(type:string,id:number,y:number,pointerType='touch')=>canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType,width:10,height:10,pressure:.5,buttons:type==='pointerup'?0:1,clientX:300,clientY:y}));
  root.scrollTop=150;
  if(palmTiming==='before')send('pointerdown',162,650);
  send('pointerdown',161,450,'pen');
  if(palmTiming==='during')send('pointerdown',162,650);
  send('pointermove',162,600);send('pointerup',161,450,'pen');
  const afterPen=root.scrollTop;send('pointermove',162,500);const afterPalm=root.scrollTop;
  send('pointerdown',163,650);send('pointermove',163,570);const afterFinger=root.scrollTop;send('pointerup',163,570);send('pointerup',162,500);
  return {afterPen,afterPalm,afterFinger,palmMovesOnCanvas};
 },palmTiming);
 expect(result.afterPalm).toBe(result.afterPen);expect(result.palmMovesOnCanvas).toBe(0);expect(result.afterFinger-result.afterPalm).toBeGreaterThan(60);
});

test('broad palm contacts remain rejected if their size shrinks, and lifting clears the rejection',async({page})=>{
 const result=await notebook(page).locator('.paper-scroll').evaluate(element=>{
  const root=element as HTMLElement,canvas=root.querySelector('canvas[data-testid]')!;
  const send=(type:string,y:number,width:number)=>canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:171,pointerType:'touch',width,height:width,buttons:type==='pointerup'?0:1,clientX:300,clientY:y}));
  root.scrollTop=150;const initial=root.scrollTop;send('pointerdown',650,70);send('pointermove',570,10);const palm=root.scrollTop;send('pointerup',570,10);
  send('pointerdown',650,10);send('pointermove',570,10);const finger=root.scrollTop;send('pointerup',570,10);
  return {initial,palm,finger};
 });
 expect(result.palm).toBe(result.initial);expect(result.finger-result.palm).toBeGreaterThan(60);
});
