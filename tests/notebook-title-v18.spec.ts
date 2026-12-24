import {expect,test} from '@playwright/test';
import {createNotebookNote,createNote} from '../src/vault';
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 let vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Writing canvas',null,'title-book',1);
 vault=createNote(vault,'Typed title',null,'typed-note',2);vault={...vault,activeNoteId:'title-book'};
 await page.addInitScript(vault=>{localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));},vault);
 await page.goto('/');await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas')).toBeVisible();
});
test('notebook title stays outside Scribble until explicitly editing, and commits on Enter or blur',async({page})=>{
 const topbar=page.locator('.topbar');
 await expect(topbar.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Writing canvas');
 await expect(topbar.locator('textarea,input,[contenteditable="true"]')).toHaveCount(0);
 await topbar.getByRole('button',{name:'Notebook title',exact:true}).click();
 const editor=topbar.getByRole('textbox',{name:'Notebook title',exact:true});await expect(editor).toBeFocused();
 await editor.fill('Renamed writing');await editor.press('Enter');
 await expect(topbar.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Renamed writing');
 await expect(topbar.getByRole('textbox')).toHaveCount(0);
 await topbar.getByRole('button',{name:'Notebook title',exact:true}).click();await editor.fill('Saved after blur');
 await topbar.getByRole('button',{name:'Note options',exact:true}).click();await page.keyboard.press('Escape');
 await expect(topbar.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Saved after blur');
 await page.reload();await expect(topbar.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Saved after blur');
});
test('typed note title remains directly editable',async({page})=>{
 await page.getByRole('button',{name:'Typed title',exact:true}).click();
 await expect(page.getByRole('textbox',{name:'Note title',exact:true})).toHaveValue('Typed title');
});
test('resuming Pencil writing commits and closes explicit title editing',async({page})=>{
 await page.getByRole('button',{name:'Notebook title',exact:true}).click();
 await page.getByRole('textbox',{name:'Notebook title',exact:true}).fill('Back to handwriting');
 await page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').evaluate(element=>{
  const rect=element.getBoundingClientRect();for(const type of ['pointerdown','pointerup'])element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:81,button:0,buttons:type==='pointerdown'?1:0,pressure:type==='pointerdown'?.5:0,clientX:rect.left+150,clientY:rect.top+200}));
 });
 await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Back to handwriting');
 await expect(page.getByRole('textbox',{name:'Notebook title',exact:true})).toHaveCount(0);
});
test('writing settings distinguishes iPadOS Scribble from the app erase gesture',async({page})=>{
 const frame=page.frameLocator('iframe.notebook-frame');await frame.getByRole('button',{name:'Writing settings',exact:true}).click();
 await expect(frame.getByText(/Settings.*Apple Pencil.*Scribble/)).toBeVisible();
 await expect(frame.getByText(/separate from OrbitNotes.*scribble.to.erase/)).toBeVisible();
 await expect(frame.getByLabel('Scribble to erase',{exact:false})).toBeChecked();
});
