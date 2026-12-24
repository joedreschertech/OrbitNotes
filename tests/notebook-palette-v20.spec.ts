import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote} from '../src/vault';
const notebook=(page:Page)=>page.frameLocator('iframe.notebook-frame');
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Saved writing colors',null,'palette-book',1);
 vault.notes[0].notebook!.pages[0].strokes=[{id:'sample',tool:'pen',penStyle:'ballpoint',color:'#243249',width:3,opacity:1,points:[{x:180,y:240,pressure:.5,time:1},{x:250,y:280,pressure:.5,time:2}]}];
 await page.addInitScript(vault=>{if(!localStorage.getItem('joenotes.vault.v1'))localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({tool:'pen',stylusOnly:false,holdToShape:false,circleLasso:true}));},vault);
 await page.goto('/');await expect(notebook(page).getByTestId('ink-canvas')).toBeVisible();
});

test('compact color presets use two rows and save custom colors across reloads',async({page})=>{
 const frame=notebook(page),presets=frame.getByRole('group',{name:'Ink colors',exact:true});
 await expect(presets.getByRole('button',{name:/^Ink color #/})).toHaveCount(12);
 const positions=await presets.getByRole('button',{name:/^Ink color #/}).evaluateAll(buttons=>buttons.map(button=>{const box=button.getBoundingClientRect();return {y:Math.round(box.y),width:box.width};}));
 expect(new Set(positions.map(position=>position.y)).size).toBe(2);expect(positions.every(position=>position.width<=32)).toBe(true);
 await frame.getByRole('button',{name:'Ink color sliders',exact:true}).click();
 await frame.getByLabel('Custom ink color',{exact:true}).fill('#22aa77');
 await frame.getByRole('button',{name:'Add color to palette',exact:true}).click();
 await expect(frame.getByRole('button',{name:'Ink color #22aa77',exact:true})).toBeVisible();
 await frame.getByRole('button',{name:'Close color sliders',exact:true}).click();
 await page.reload();await expect(frame.getByRole('button',{name:'Ink color #22aa77',exact:true})).toBeVisible();
});

test('right-click removes built-in and saved colors from the persistent bar',async({page})=>{
 const frame=notebook(page);
 await frame.getByRole('button',{name:'Ink color #243249',exact:true}).click({button:'right'});
 await frame.getByRole('menuitem',{name:'Remove color from palette',exact:true}).click();
 await expect(frame.getByRole('button',{name:'Ink color #243249',exact:true})).toHaveCount(0);
 await frame.getByRole('button',{name:'Ink color sliders',exact:true}).click();
 await frame.getByLabel('Custom ink color',{exact:true}).fill('#1122ee');await frame.getByRole('button',{name:'Add color to palette',exact:true}).click();
 await frame.getByRole('button',{name:'Close color sliders',exact:true}).click();
 await frame.getByRole('button',{name:'Ink color #1122ee',exact:true}).click({button:'right'});await frame.getByRole('menuitem',{name:'Remove color from palette',exact:true}).click();
 await page.reload();await expect(frame.getByRole('button',{name:'Ink color #243249',exact:true})).toHaveCount(0);await expect(frame.getByRole('button',{name:'Ink color #1122ee',exact:true})).toHaveCount(0);
});

test('selection custom colors can be saved to the shared bar without finalizing the selection',async({page})=>{
 const frame=notebook(page);await frame.getByRole('button',{name:'Lasso (V)',exact:true}).click();
 await frame.getByTestId('ink-canvas').evaluate(element=>{
  const target=element as HTMLCanvasElement,rect=target.getBoundingClientRect();target.setPointerCapture=()=>{};target.hasPointerCapture=()=>false;
  for(const [type,x,y]of [['pointerdown',150,210],['pointermove',290,210],['pointermove',290,310],['pointermove',150,310],['pointerup',150,210]] as const)target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:51,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+y*rect.height/1344}));
 });
 await expect(frame.getByLabel('Selected ink actions')).toContainText('1 selected');
 await frame.getByRole('button',{name:'Selection color',exact:true}).click();
 const popup=frame.getByRole('dialog',{name:'Change selection color',exact:true});
 await popup.getByRole('button',{name:'Selection color sliders',exact:true}).click();
 await frame.getByLabel('Custom selection color',{exact:true}).fill('#3388cc');
 await frame.getByRole('button',{name:'Add color to palette',exact:true}).click();
 await frame.getByRole('button',{name:'Close color sliders',exact:true}).click();
 await expect(popup.getByRole('button',{name:'Selection color #3388cc',exact:true})).toBeVisible();
 await expect(frame.getByLabel('Selected ink actions')).toContainText('1 selected');
 await popup.getByRole('button',{name:'Selection color #3388cc',exact:true}).click({button:'right'});
 await frame.getByRole('menuitem',{name:'Remove color from palette',exact:true}).click();
 await expect(popup.getByRole('button',{name:'Selection color #3388cc',exact:true})).toHaveCount(0);
 await frame.getByRole('button',{name:'Selection color',exact:true}).click();
 await frame.getByRole('button',{name:'Deselect ink',exact:true}).click();await frame.getByRole('button',{name:'Pen (P)',exact:true}).click();
 await expect(frame.getByRole('button',{name:'Ink color #3388cc',exact:true})).toHaveCount(0);
});


test('custom controls stay in their popup and removal notices disappear',async({page})=>{
 const frame=notebook(page);
 await expect(frame.getByRole('button',{name:'Add color to palette',exact:true})).toHaveCount(0);
 await frame.getByRole('button',{name:'Ink color sliders',exact:true}).click();
 await expect(frame.getByRole('dialog',{name:'Color sliders',exact:true})).toBeVisible();
 await frame.getByLabel('Red color channel',{exact:true}).fill('50');
 await frame.getByRole('button',{name:'Add color to palette',exact:true}).click();
 await expect(frame.getByRole('button',{name:'Ink color #323249',exact:true})).toBeVisible();
 await frame.getByRole('button',{name:'Close color sliders',exact:true}).click();
 await expect(frame.getByRole('button',{name:'Add color to palette',exact:true})).toHaveCount(0);
 await frame.getByRole('button',{name:'Ink color #323249',exact:true}).click({button:'right'});
 await frame.getByRole('menuitem',{name:'Remove color from palette',exact:true}).click();
 const status=frame.getByRole('status').filter({hasText:'Color removed from palette.'});
 await expect(status).toBeVisible();await expect(status).toHaveCount(0,{timeout:5000});
});

test('pointer drags reorder palette colors and keep their saved order',async({page})=>{
 const frame=notebook(page),group=frame.getByRole('group',{name:'Ink colors',exact:true});
 const first=frame.getByRole('button',{name:'Ink color #243249',exact:true}),destination=frame.getByRole('button',{name:'Ink color #386db3',exact:true});
 const from=await first.boundingBox(),to=await destination.boundingBox();expect(from&&to).toBeTruthy();
 await page.mouse.move(from!.x+from!.width/2,from!.y+from!.height/2);await page.mouse.down();
 await page.mouse.move(to!.x+to!.width/2,to!.y+to!.height/2,{steps:5});await page.mouse.up();
 await expect(group.getByRole('button').first()).toHaveAttribute('aria-label','Ink color #386db3');
 await expect(group.getByRole('button').nth(1)).toHaveAttribute('aria-label','Ink color #243249');
 await page.reload();await expect(group.getByRole('button').first()).toHaveAttribute('aria-label','Ink color #386db3');
 await frame.getByRole('button',{name:'Ink color #243249',exact:true}).focus();await page.keyboard.press('Alt+ArrowUp');
 await expect(group.getByRole('button').first()).toHaveAttribute('aria-label','Ink color #243249');
});

for(const pointerType of ['pen','touch'])test(`${pointerType} dragging reorders saved swatches without changing the writing color`,async({page})=>{
 const frame=notebook(page),first=frame.getByRole('button',{name:'Ink color #243249',exact:true});
 await first.evaluate((element,pointerType)=>{
  const target=element as HTMLButtonElement;target.setPointerCapture=()=>{};
  const destination=target.parentElement!.querySelector<HTMLButtonElement>('[data-palette-color="#bf4d50"]')!;
  const from=target.getBoundingClientRect(),to=destination.getBoundingClientRect();
  for(const [type,x,y]of [['pointerdown',from.x+from.width/2,from.y+from.height/2],['pointermove',to.x+to.width/2,to.y+to.height/2],['pointerup',to.x+to.width/2,to.y+to.height/2]] as const)target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:991,pointerType,button:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:y}));
 },pointerType);
 const colors=frame.getByRole('group',{name:'Ink colors',exact:true}).getByRole('button');
 await expect(colors.nth(2)).toHaveAttribute('aria-label','Ink color #243249');
 await expect(first).toHaveAttribute('aria-pressed','true');
 await page.reload();await expect(colors.nth(2)).toHaveAttribute('aria-label','Ink color #243249');
});
