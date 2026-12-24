import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote} from '../src/vault';
const frame=(page:Page)=>page.frameLocator('iframe.notebook-frame');
test('each notebook restores its own active tool, color, whole-pixel highlighter width, and pen presets',async({page})=>{
 let vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Notebook A',null,'settings-a',1);
 vault=createNotebookNote(vault,'Notebook B',null,'settings-b',2);vault={...vault,activeNoteId:'settings-a'};
 await page.addInitScript(vault=>{if(sessionStorage.getItem('settings-seeded'))return;sessionStorage.setItem('settings-seeded','1');localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));},vault);
 await page.goto('/');await expect(frame(page).getByTestId('ink-canvas')).toBeVisible();
 await frame(page).getByRole('button',{name:'Ink color #bf4d50',exact:true}).click();await frame(page).getByLabel('Ink width',{exact:true}).fill('4.5');
 await frame(page).getByRole('button',{name:'Highlighter (H)',exact:true}).click();await frame(page).getByRole('button',{name:'Ink color #f2a9c3',exact:true}).click();
 const width=frame(page).getByLabel('Ink width',{exact:true});await expect(width).toHaveAttribute('step','1');await expect(width).toHaveAttribute('min','1');await width.fill('17');await expect(width).toHaveValue('17');
 await page.locator('.tree-note').filter({hasText:'Notebook B'}).click();await expect(frame(page).getByRole('button',{name:'Pen (P)',exact:true})).toHaveAttribute('aria-pressed','true');
 await frame(page).getByRole('button',{name:'Ink color #386db3',exact:true}).click();await frame(page).getByLabel('Ink width',{exact:true}).fill('1.2');
 await page.locator('.tree-note').filter({hasText:'Notebook A'}).click();await expect(frame(page).getByRole('button',{name:'Highlighter (H)',exact:true})).toHaveAttribute('aria-pressed','true');await expect(width).toHaveValue('17');
 await expect(frame(page).getByRole('button',{name:'Ink color #f2a9c3',exact:true})).toHaveAttribute('aria-pressed','true');
 await frame(page).getByRole('button',{name:'Pen (P)',exact:true}).click();await expect(frame(page).getByLabel('Ink width',{exact:true})).toHaveValue('4.5');await expect(frame(page).getByRole('button',{name:'Ink color #bf4d50',exact:true})).toHaveAttribute('aria-pressed','true');
 await frame(page).getByRole('button',{name:'Highlighter (H)',exact:true}).click();await page.reload();await expect(frame(page).getByRole('button',{name:'Highlighter (H)',exact:true})).toHaveAttribute('aria-pressed','true');await expect(width).toHaveValue('17');
 await page.locator('.tree-note').filter({hasText:'Notebook B'}).click();await expect(frame(page).getByRole('button',{name:'Pen (P)',exact:true})).toHaveAttribute('aria-pressed','true');await expect(frame(page).getByRole('button',{name:'Ink color #386db3',exact:true})).toHaveAttribute('aria-pressed','true');await expect(width).toHaveValue('1.2');
});
