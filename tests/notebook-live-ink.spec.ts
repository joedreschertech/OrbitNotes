import {expect,test} from '@playwright/test';
import {PAGE_HEIGHT,PAGE_WIDTH,type Notebook} from '../src/handwriting/types';

test('ink inside an existing circle is visible before lifting the pen',async({page})=>{
 const notebook:Notebook={version:1,id:'preview-notebook',title:'Live ink test',updatedAt:new Date(0).toISOString(),pages:[{
  id:'preview-page',paper:'blank',bookmarked:false,texts:[],strokes:[{
   id:'inside-circle',tool:'pen',penStyle:'ballpoint',color:'#000000',width:4,opacity:1,
   points:[{x:320,y:330,pressure:.5,time:1},{x:340,y:330,pressure:.5,time:2}],
  }],
 }]};
 await page.route('**/ink-preview-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Notebook ink test</title>'}));
 await page.goto('/ink-preview-fixture');
 await page.evaluate(book=>{
  let saved=book;
  let contextUpdates=0;
  window.__joeNotebookHosts={preview:{theme:'light',load:()=>saved,save:next=>{saved=next;},onContext:()=>{document.body.dataset.contextUpdates=String(++contextUpdates);}}};
  localStorage.setItem('joenotes.handwriting.settings.v2.preview-notebook',JSON.stringify({
   tool:'pen',penStyle:'ballpoint',color:'#ff0000',width:5,stabilization:0,circleLasso:true,holdToShape:false,scribbleErase:false,
  }));
  const frame=document.createElement('iframe');
  frame.style.cssText='position:absolute;inset:0;width:100%;height:100%;border:0';
  frame.src='/notebook.html#preview';
  document.body.append(frame);
 },notebook);
 const notebookFrame=page.frameLocator('iframe');
 const input=notebookFrame.getByTestId('ink-canvas');
 await expect(input).toBeVisible();
 await expect(page.locator('body')).toHaveAttribute('data-context-updates',/^\d+$/);
 const initialContextUpdates=await page.locator('body').getAttribute('data-context-updates');
 await input.evaluate((canvas,{width,height})=>{
  const box=canvas.getBoundingClientRect();
  const draw=(type:string,pointerId:number,x:number,y:number)=>{
   canvas.dispatchEvent(new PointerEvent(type,{
    bubbles:true,cancelable:true,pointerId,pointerType:'pen',button:type==='pointerdown'?0:-1,
    buttons:type==='pointerup'?0:1,pressure:type==='pointerup'?0:.5,
    clientX:box.left+x*box.width/width,clientY:box.top+y*box.height/height,
   }));
  };
  for(let i=0;i<=60;i++){
   const angle=i/60*Math.PI*2;
   draw(i===0?'pointerdown':'pointermove',41,350+105*Math.cos(angle),330+105*Math.sin(angle));
  }
  draw('pointerup',41,455,330);
  draw('pointerdown',42,315,280);
  draw('pointermove',42,355,280);
  draw('pointermove',42,385,280);
 },{width:PAGE_WIDTH,height:PAGE_HEIGHT});
 const overlay=notebookFrame.getByTestId('ink-overlay');
 await expect.poll(()=>overlay.evaluate((canvas:HTMLCanvasElement)=>{
  const context=canvas.getContext('2d')!;
  const {a,d,e,f}=context.getTransform();
  const pixel=context.getImageData(Math.round(350*a+e),Math.round(280*d+f),1,1).data;
  return pixel[0]>200&&pixel[1]<40&&pixel[3]>100;
 }),{timeout:600,message:'Moving pen stroke should paint on the overlay before pointerup'}).toBe(true);
 await input.evaluate((canvas,{width,height})=>{
  const box=canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointerup',{
   bubbles:true,pointerId:42,pointerType:'pen',clientX:box.left+385*box.width/width,clientY:box.top+280*box.height/height,
  }));
 },{width:PAGE_WIDTH,height:PAGE_HEIGHT});
 await expect.poll(()=>page.evaluate(()=>window.__joeNotebookHosts!.preview.load().pages[0].strokes.length)).toBe(3);
 await expect(page.locator('body')).toHaveAttribute('data-context-updates',initialContextUpdates!);
 await input.evaluate((canvas,{width,height})=>{
  const box=canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointerdown',{
   bubbles:true,cancelable:true,pointerId:43,pointerType:'pen',button:0,buttons:1,pressure:.5,
   clientX:box.left+350*box.width/width,clientY:box.top+330*box.height/height,
  }));
 },{width:PAGE_WIDTH,height:PAGE_HEIGHT});
 await expect(notebookFrame.getByLabel('Selected ink actions')).toContainText('2 selected');
 await expect.poll(()=>page.evaluate(()=>window.__joeNotebookHosts!.preview.load().pages[0].strokes.length)).toBe(2);
});
