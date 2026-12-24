import {test,expect,type Page,type Locator} from '@playwright/test';
import {readBrowserVault,writeBrowserVault} from './browser-vault';

async function drag(page:Page,source:Locator,target:Locator){
 const dataTransfer=await page.evaluateHandle(()=>new DataTransfer());
 await source.dispatchEvent('dragstart',{dataTransfer});
 await target.dispatchEvent('dragover',{dataTransfer});
 return {dataTransfer,drop:()=>target.dispatchEvent('drop',{dataTransfer})};
}
const folder=(page:Page,name:string)=>page.locator('.folder-group').filter({has:page.locator(`.tree-folder > .folder-name[title="${name}"]`)}).last();

test('starting a drag keeps every visible destination in place and shows a stable root target',async({page})=>{
 await page.goto('/');
 await expect(page.locator('.tree-note[title="Calculus essentials"]')).toBeVisible();
 const rows=page.locator('.tree-note,.tree-folder');
 const before=await rows.evaluateAll(elements=>elements.map(element=>({title:element.getAttribute('title'),top:element.getBoundingClientRect().top})));
 const dataTransfer=await page.evaluateHandle(()=>new DataTransfer());
 await page.locator('.tree-note[title="Calculus essentials"]').dispatchEvent('dragstart',{dataTransfer});
 await expect(page.getByRole('button',{name:'Move to workspace root',exact:true})).toBeVisible();
 const after=await rows.evaluateAll(elements=>elements.map(element=>({title:element.getAttribute('title'),top:element.getBoundingClientRect().top})));
 expect(after).toEqual(before);
 await page.locator('.tree-note[title="Calculus essentials"]').dispatchEvent('dragend',{dataTransfer});
});

test('folder dragging from its name accepts a child note then workspace root',async({page})=>{
 await page.goto('/');
 const move=await drag(page,folder(page,'Mathematics').locator(':scope > .tree-folder > .folder-name'),page.locator('.tree-note[title="Daily notes"]'));
 await expect(folder(page,'Personal')).toHaveClass(/drag-destination/);
 await move.drop();
 await expect(folder(page,'Personal').locator('.folder-name[title="Mathematics"]')).toBeVisible();
 const out=await drag(page,folder(page,'Mathematics').locator(':scope > .tree-folder > .folder-name'),page.getByRole('button',{name:'Move to workspace root',exact:true}));
 await expect(page.getByRole('button',{name:'Move to workspace root',exact:true})).toHaveClass(/drag-destination/);
 await out.drop();
 await expect(folder(page,'Personal').locator('.folder-name[title="Mathematics"]')).toHaveCount(0);
 await page.reload();
 await expect(page.locator('.sidebar-tree > .folder-group > .tree-folder > .folder-name[title="Mathematics"]')).toBeVisible();
});

test('note dragging accepts a collapsed folder header',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Collapse Mathematics',exact:true}).click();
 const move=await drag(page,page.locator('.tree-note[title="Daily notes"]'),folder(page,'Mathematics').locator(':scope > .tree-folder > .folder-name'));
 await expect(folder(page,'Mathematics')).toHaveClass(/drag-destination/);
 await move.drop();
 await page.getByRole('button',{name:'Expand Mathematics',exact:true}).click();
 await expect(folder(page,'Mathematics').locator('.tree-note[title="Daily notes"]')).toBeVisible();
});

test('expanded folder children accept notes with purple destination feedback and save the move',async({page})=>{
 await page.goto('/');
 const destination=folder(page,'Mathematics');
 const target=destination.locator(':scope > .folder-children');
 const operation=await drag(page,page.locator('.tree-note[title="Daily notes"]'),target);
 await expect(destination).toHaveClass(/drag-destination/);
 await expect(page.locator('.drag-destination')).toHaveCount(1);
 await operation.drop();
 await expect(destination.locator('.tree-note[title="Daily notes"]')).toBeVisible();
 await expect(page.locator('.drag-destination')).toHaveCount(0);
 await page.reload();
 await expect(folder(page,'Mathematics').locator('.tree-note[title="Daily notes"]')).toBeVisible();
});

test('folder drags reject descendants and move into another folder and out to workspace root',async({page})=>{
 await page.goto('/');
 const learning=folder(page,'Learning');
 const invalid=await drag(page,learning.locator(':scope > .tree-folder'),folder(page,'Mathematics').locator(':scope > .folder-children'));
 await expect(page.locator('.drag-destination')).toHaveCount(0);
 await invalid.drop();
 await learning.locator(':scope > .tree-folder').dispatchEvent('dragend');
 const move=await drag(page,folder(page,'Mathematics').locator(':scope > .tree-folder'),folder(page,'Personal').locator(':scope > .folder-children'));
 await expect(folder(page,'Personal')).toHaveClass(/drag-destination/);
 await move.drop();
 await expect(folder(page,'Personal').locator('.folder-name[title="Mathematics"]')).toBeVisible();
 const root=page.getByRole('button',{name:'Move to workspace root',exact:true});
 const out=await drag(page,folder(page,'Mathematics').locator(':scope > .tree-folder'),root);
 await expect(root).toHaveClass(/drag-destination/);
 await out.drop();
 await expect(page.locator('.sidebar-tree > .folder-group').filter({has:page.locator('.folder-name[title="Mathematics"]')})).toHaveCount(1);
 await expect(folder(page,'Personal').locator('.folder-name[title="Mathematics"]')).toHaveCount(0);
});

test('dropping onto a note targets its enclosing expanded folder and ignores external drags',async({page})=>{
 await page.goto('/');
 const destination=folder(page,'Personal');
 const move=await drag(page,page.locator('.tree-note[title="Calculus essentials"]'),page.locator('.tree-note[title="Daily notes"]'));
 await expect(destination).toHaveClass(/drag-destination/);
 await move.drop();
 await expect(destination.locator('.tree-note[title="Calculus essentials"]')).toBeVisible();
 const dataTransfer=await page.evaluateHandle(()=>{const data=new DataTransfer();data.setData('text/plain','unrelated text');return data;});
 await destination.dispatchEvent('dragover',{dataTransfer});
 await expect(page.locator('.drag-destination')).toHaveCount(0);
});

test('filtered favorite rows still drop into the destination note folder',async({page})=>{
 await page.goto('/');
 await expect(page.locator('.note-title')).toBeVisible();
 const vault=await readBrowserVault(page);
 const notes=vault.notes.map(note=>({...note,starred:['Daily notes','Calculus essentials'].includes(note.title)}));
 await writeBrowserVault(page,{...vault,notes});
 await page.reload();
 await page.getByRole('button',{name:/^Favorites/}).click();
 const target=page.locator('.tree-note[title="Daily notes"]');
 const operation=await drag(page,page.locator('.tree-note[title="Calculus essentials"]'),target);
 await expect(target).toHaveClass(/drag-destination/);
 await operation.drop();
 await page.reload();
 await expect(folder(page,'Personal').locator('.tree-note[title="Calculus essentials"]')).toBeVisible();
});
