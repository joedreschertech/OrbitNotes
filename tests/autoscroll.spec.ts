import {test,expect,type Page} from '@playwright/test';

async function fixture(page:Page){
 await page.goto('/');
 await page.evaluate(()=>{
  const panel=document.createElement('div');
  panel.id='autoscroll-test';
  panel.style.cssText='position:fixed;left:350px;top:160px;width:450px;height:500px;overflow-y:auto;z-index:9000;background:#222;scroll-behavior:smooth';
  panel.innerHTML='<div style="height:6000px"><p id="scroll-text">Scrollable notes</p><a href="#preserved" id="scroll-link">A link</a><button id="scroll-button">A button</button></div>';
  document.body.append(panel);
 });
}
const offset=(page:Page)=>page.locator('#autoscroll-test').evaluate(element=>element.scrollTop);

test('middle click toggles anchored scrolling and pointer distance controls speed and direction',async({page})=>{
 await fixture(page);
 await page.mouse.click(550,350,{button:'middle'});
 await expect(page.locator('.autoscroll-anchor')).toBeVisible();
 await page.waitForTimeout(100);
 expect(await offset(page)).toBe(0);
 await page.mouse.move(550,390);
 await page.waitForTimeout(250);
 const slow=await offset(page);
 expect(slow).toBeGreaterThan(5);
 await page.mouse.move(550,530);
 await page.waitForTimeout(250);
 const fast=await offset(page);
 expect(fast-slow).toBeGreaterThan(slow*2);
 await page.mouse.move(550,180);
 await page.waitForTimeout(180);
 expect(await offset(page)).toBeLessThan(fast);
 await page.keyboard.press('Escape');
 await expect(page.locator('.autoscroll-anchor')).toHaveCount(0);
 const stopped=await offset(page);
 await page.waitForTimeout(100);
 expect(await offset(page)).toBe(stopped);
});

test('chooses the nearest scrollable pane and keeps edge scrolling inside it',async({page})=>{
 await fixture(page);
 await page.locator('#autoscroll-test').evaluate(parent=>{
  parent.innerHTML='<div id="inner-scroll" style="height:180px;overflow-y:auto"><div style="height:650px">Nested note</div></div><div style="height:6000px"></div>';
 });
 await page.mouse.click(550,210,{button:'middle'});
 await page.mouse.move(550,650);
 await expect.poll(()=>page.locator('#inner-scroll').evaluate(el=>el.scrollTop)).toBe(470);
 expect(await offset(page)).toBe(0);
 await page.mouse.click(550,650);
 await expect(page.locator('.autoscroll-anchor')).toHaveCount(0);
});

test('ignores non-scrollable surfaces and links but supports rows and buttons in a pane',async({page})=>{
 await fixture(page);
 await page.evaluate(()=>{
  const surface=document.createElement('div');surface.id='non-scroll';
  surface.style.cssText='position:fixed;left:1000px;top:20px;width:100px;height:100px;z-index:9000';
  document.body.append(surface);
 });
 await page.locator('#non-scroll').click({button:'middle'});
 await expect(page.locator('.autoscroll-anchor')).toHaveCount(0);
 await page.locator('#scroll-link').click({button:'middle'});
 await expect(page.locator('.autoscroll-anchor')).toHaveCount(0);
 await page.locator('#scroll-button').click({button:'middle'});
 await expect(page.locator('.autoscroll-anchor')).toBeVisible();
});

test('wheel, blur, target removal and cleanup stop scrolling without leaving listeners',async({page})=>{
 await fixture(page);
 for(const action of ['wheel','blur','remove']){
  await page.mouse.click(550,350,{button:'middle'});
  await expect(page.locator('.autoscroll-anchor')).toBeVisible();
  if(action==='wheel')await page.mouse.wheel(0,30);
  if(action==='blur')await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  if(action==='remove')await page.locator('#autoscroll-test').evaluate(el=>el.remove());
  await expect(page.locator('.autoscroll-anchor')).toHaveCount(0);
 }
 const cleanupResult=await page.evaluate(async()=>{
  const {installAutoscroll}=await import('/src/autoscroll.ts');
  const frame=document.createElement('iframe');document.body.append(frame);
  const isolated=frame.contentDocument!;
  const view=frame.contentWindow!;
  isolated.body.innerHTML='<div id="pane" style="height:100px;overflow-y:auto"><div style="height:1000px">Notes</div></div>';
  const cleanup=installAutoscroll(isolated);
  const pane=isolated.querySelector('#pane')!;
  const middle=()=>pane.dispatchEvent(new view.MouseEvent('mousedown',{button:1,bubbles:true,cancelable:true,clientX:20,clientY:20}));
  middle();const started=!!isolated.querySelector('.autoscroll-anchor');
  cleanup();cleanup();
  const removed=!isolated.querySelector('.autoscroll-anchor');
  const untouched=middle();
  const inactive=!isolated.querySelector('.autoscroll-anchor');
  frame.remove();return{started,removed,untouched,inactive};
 });
 expect(cleanupResult).toEqual({started:true,removed:true,untouched:true,inactive:true});
});

test('a click that stops autoscroll does not trigger a button or alter note content',async({page})=>{
 await fixture(page);
 const before=await page.locator('.tiptap').first().innerHTML();
 await page.locator('#scroll-button').evaluate(button=>button.addEventListener('click',()=>button.setAttribute('data-clicked','yes')));
 await page.mouse.click(550,350,{button:'middle'});
 await page.locator('#scroll-button').click();
 await expect(page.locator('.autoscroll-anchor')).toHaveCount(0);
 await expect(page.locator('#scroll-button')).not.toHaveAttribute('data-clicked','yes');
 expect(await page.locator('.tiptap').first().innerHTML()).toBe(before);
 await page.locator('#scroll-button').click();
 await expect(page.locator('#scroll-button')).toHaveAttribute('data-clicked','yes');
});
