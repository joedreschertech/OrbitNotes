import {test,expect} from '@playwright/test';
import {createNotebookNote} from '../src/vault';

test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Writing controls',null,'controls-book',1);
 await page.addInitScript(vault=>localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault)),vault);
 await page.goto('/');await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas')).toBeVisible();
});

test('each active writing tool toggles its own options and switching opens the correct settings',async({page})=>{
 const frame=page.frameLocator('iframe.notebook-frame'),options=frame.getByLabel('Tool options',{exact:true});
 for(const name of ['Pen (P)','Pencil (2)','Highlighter (H)','Eraser (E)','Lasso (V)']){
  const button=frame.getByRole('button',{name,exact:true});
  if(name!=='Pen (P)')await button.click();
  await expect(options).toBeVisible();await expect(button).toHaveAttribute('aria-expanded','true');
  const before=await frame.locator('.paper-scroll').evaluate(element=>element.clientHeight);
  await button.click();await expect(options).toHaveCount(0);await expect(button).toHaveAttribute('aria-expanded','false');
  await expect.poll(()=>frame.locator('.paper-scroll').evaluate(element=>element.clientHeight)).toBeGreaterThan(before);
  await button.click();await expect(options).toBeVisible();
  if(name==='Eraser (E)')await expect(frame.getByLabel('Eraser mode',{exact:true})).toBeVisible();
  if(name==='Lasso (V)')await expect(frame.getByLabel('Lasso shape',{exact:true})).toBeVisible();
 }
 await frame.getByRole('button',{name:'Lasso (V)',exact:true}).click();
 await expect(options).toHaveCount(0);
 await frame.getByRole('button',{name:'Pen (P)',exact:true}).click();
 await expect(frame.getByLabel('Pen style',{exact:true})).toBeVisible();
 await frame.getByLabel('Pen style',{exact:true}).selectOption('ballpoint');
 await frame.getByRole('button',{name:'Pen (P)',exact:true}).click();
 await frame.getByRole('button',{name:'Pen (P)',exact:true}).click();
 await expect(frame.getByLabel('Pen style',{exact:true})).toHaveValue('ballpoint');
});

test('page heading duplicates and deletes the exact page with undo and protects the final page',async({page})=>{
 const frame=page.frameLocator('iframe.notebook-frame');
 const originalId=await frame.locator('.page-section').getAttribute('data-page-id');
 await expect(frame.getByRole('button',{name:'Duplicate page 1',exact:true})).toHaveCSS('width','40px');
 await expect(frame.getByRole('button',{name:'Delete page 1 (undoable)',exact:true})).toBeDisabled();
 await frame.getByRole('button',{name:'Duplicate page 1',exact:true}).click();
 await expect(frame.locator('.page-section')).toHaveCount(2);
 const duplicateId=await frame.locator('.page-section').nth(1).getAttribute('data-page-id');
 expect(duplicateId).not.toBe(originalId);
 await expect(frame.getByRole('button',{name:'Delete page 1 (undoable)',exact:true})).toBeEnabled();
 await frame.getByRole('button',{name:'Delete page 1 (undoable)',exact:true}).click();
 await expect(frame.locator('.page-section')).toHaveCount(1);
 await expect(frame.locator('.page-section')).toHaveAttribute('data-page-id',duplicateId!);
 await frame.getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();
 await expect(frame.locator('.page-section')).toHaveCount(2);
 await expect(frame.locator('.page-section').first()).toHaveAttribute('data-page-id',originalId!);
 await frame.getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();
 await expect(frame.locator('.page-section')).toHaveCount(1);
 await expect(frame.locator('.page-section')).toHaveAttribute('data-page-id',originalId!);
});
