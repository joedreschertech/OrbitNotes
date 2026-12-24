import {test,expect,type Page} from '@playwright/test';
import {createNotebookNote} from '../src/vault';

const notebook=(page:Page)=>page.frameLocator('iframe.notebook-frame');
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Compact writing',null,'compact-book',1);
 vault.notes[0].notebook!.pages[0].strokes=[{id:'existing-ink',tool:'pen',penStyle:'fountain',color:'#243249',width:2.4,opacity:1,points:[{x:280,y:250,pressure:.5,time:1},{x:320,y:280,pressure:.5,time:2}]}];
 await page.addInitScript(vault=>{
  localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));
  localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({tool:'pen',stylusOnly:false,circleLasso:true,holdToShape:false,scribbleErase:false,stabilization:0}));
 },vault);
 await page.goto('/');await expect(notebook(page).getByTestId('ink-canvas')).toBeVisible();
});

test('all writing controls share one row without a Handwriting header and fit narrow iPad views',async({page})=>{
 const frame=notebook(page);await expect(frame.locator('.writing-header')).toHaveCount(0);
 await expect(frame.locator('.writing-tool-rail').getByRole('button',{name:'Show pages',exact:true})).toBeVisible();
 await expect(frame.locator('.writing-tool-rail').getByRole('button',{name:'Export notebook',exact:true})).toBeVisible();
 await expect(frame.locator('.writing-tool-rail').getByRole('button',{name:'Writing settings',exact:true})).toBeVisible();
 const assertRow=async()=>{
  const geometry=await frame.locator('.writing-tool-rail').evaluate(element=>{
   const row=element.getBoundingClientRect(),tools=element.querySelector('.writing-tools')!.getBoundingClientRect(),actions=element.querySelector('.writing-rail-actions')!.getBoundingClientRect();
   return {height:row.height,width:row.width,scrollWidth:element.scrollWidth,sameRow:Math.abs(tools.y+tools.height/2-actions.y-actions.height/2)<2,actionsRight:actions.right<=row.right+1};
  });
  expect(geometry.height).toBeLessThanOrEqual(68);expect(geometry.sameRow).toBe(true);expect(geometry.actionsRight).toBe(true);expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.width+1);
 };
 await assertRow();await page.setViewportSize({width:641,height:1100});await assertRow();
 await frame.getByRole('button',{name:'Pen (P)',exact:true}).click();await expect(frame.getByLabel('Tool options',{exact:true})).toHaveCount(0);
 await expect(frame.getByRole('button',{name:'Writing settings',exact:true})).toBeVisible();
});

async function circleSelect(page:Page){
 const canvas=notebook(page).getByTestId('ink-canvas');
 await canvas.evaluate(element=>{
  const target=element as HTMLCanvasElement,rect=target.getBoundingClientRect();target.setPointerCapture=()=>{};target.hasPointerCapture=()=>false;target.releasePointerCapture=()=>{};
  const send=(type:string,x:number,y:number)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:41,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344}));
  for(let i=0;i<=48;i++){const angle=i/48*Math.PI*2;send(i===0?'pointerdown':i===48?'pointerup':'pointermove',300+90*Math.cos(angle),270+70*Math.sin(angle));}
  send('pointerdown',300,270);
 });
 await expect(notebook(page).getByLabel('Selected ink actions')).toContainText('1 selected');
 await canvas.evaluate(element=>{const rect=element.getBoundingClientRect();element.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:41,pointerType:'pen',button:0,buttons:0,pressure:0,clientX:rect.x+300*rect.width/816,clientY:rect.y+270*rect.height/1344}));});
 await expect(notebook(page).getByRole('button',{name:'Lasso (V)',exact:true})).toHaveAttribute('aria-pressed','true');
}

for(const action of ['Delete selected ink','Copy selected ink (⌘C)','Enlarge selection','Deselect ink','Paste ink (⌘V)'])test(`circle hold returns to the originating pen after ${action}`,async({page})=>{
 const frame=notebook(page);await circleSelect(page);await frame.getByRole('button',{name:action,exact:true}).click();
 await expect(frame.getByRole('button',{name:'Pen (P)',exact:true})).toHaveAttribute('aria-pressed','true');await expect(frame.getByLabel('Selected ink actions')).toHaveCount(0);
 if(action==='Delete selected ink'){await frame.getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();await expect(frame.getByRole('button',{name:'Undo (⌘Z)',exact:true})).toBeEnabled();}
});

test('Escape dismisses a temporary circle selection and restores the pen',async({page})=>{
 await circleSelect(page);await notebook(page).getByRole('button',{name:'Lasso (V)',exact:true}).press('Escape');
 await expect(notebook(page).getByRole('button',{name:'Pen (P)',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(notebook(page).getByLabel('Selected ink actions')).toHaveCount(0);
});

test('an explicit lasso choice remains selected after an ink action',async({page})=>{
 const frame=notebook(page);await frame.getByRole('button',{name:'Lasso (V)',exact:true}).click();
 await frame.getByTestId('ink-canvas').evaluate(element=>{const rect=element.getBoundingClientRect();for(const [type,x,y] of [['pointerdown',200,200],['pointermove',400,200],['pointermove',400,350],['pointermove',200,350],['pointerup',200,200]] as const)element.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:45,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344}));});
 await expect(frame.getByLabel('Selected ink actions')).toContainText('1 selected');await frame.getByRole('button',{name:'Delete selected ink',exact:true}).click();await expect(frame.getByRole('button',{name:'Lasso (V)',exact:true})).toHaveAttribute('aria-pressed','true');
});
