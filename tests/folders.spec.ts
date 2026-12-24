import {test,expect} from '@playwright/test';
test('folder cards generate and cache concise AI descriptions',async({page})=>{
 await page.addInitScript(()=>{
  (window as any).previewCalls=[];
  window.joeDesktop={initialVault:null,saveVault:()=>({ok:true}),download:async()=>({ok:true}),aiStatus:async()=>({available:true,providers:{nvidia:true,groq:false},secureStorage:true}),requestAI:async input=>{(window as any).previewCalls.push(input.note.id);return {ok:true,reply:'A concise AI description of these ideas.',placement:'reply',provider:'test',model:'test'};}};
 });
 await page.goto('/');await page.locator('.sidebar').getByRole('button',{name:'Personal',exact:true}).click();await expect(page.locator('.folder-note-card p').first()).toHaveText('A concise AI description of these ideas.');await expect.poll(()=>page.evaluate(()=>(window as any).previewCalls.length)).toBe(2);
 await page.locator('.folder-note-card').filter({hasText:'Daily notes'}).click();await page.locator('.breadcrumb').getByRole('button',{name:'Personal',exact:true}).click();await expect(page.locator('.folder-note-card p').last()).toHaveText('A concise AI description of these ideas.');expect(await page.evaluate(()=>(window as any).previewCalls.length)).toBe(2);
});
test('folder overview cards and breadcrumb ancestors open their notes',async({page})=>{
 await page.goto('/');await page.locator('.sidebar').getByRole('button',{name:'Personal',exact:true}).click();
 await expect(page.getByRole('region',{name:'Personal folder'})).toBeVisible();
 await expect(page.locator('.folder-note-card')).toHaveCount(2);
 await page.locator('.folder-note-card').filter({hasText:'Daily notes'}).click();await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Daily notes');
 await page.locator('.breadcrumb').getByRole('button',{name:'Personal',exact:true}).click();await expect(page.locator('.folder-note-grid')).toBeVisible();
 await page.locator('.breadcrumb').getByRole('button',{name:'Notes',exact:true}).click();await expect(page.locator('.folder-overview-folders').getByRole('button',{name:'Learning',exact:true})).toBeVisible();
 await page.locator('.folder-overview-folders').getByRole('button',{name:'Learning',exact:true}).click();await page.locator('.folder-overview-folders').getByRole('button',{name:'Mathematics',exact:true}).click();await page.locator('.folder-note-card').filter({hasText:'Calculus essentials'}).click();
 await expect(page.locator('.breadcrumb').getByRole('button',{name:'Learning',exact:true})).toBeVisible();await expect(page.locator('.breadcrumb').getByRole('button',{name:'Mathematics',exact:true})).toBeVisible();
});
test('sidebar right-click renames duplicates moves and deletes the targeted note',async({page})=>{
 await page.goto('/');const row=page.locator('.tree-note').filter({hasText:'Daily notes'});
 await row.click({button:'right'});await page.getByRole('menuitem',{name:'Rename',exact:true}).click();await page.getByRole('dialog').getByLabel('Note title',{exact:true}).fill('Renamed daily');await page.getByRole('button',{name:'Save name',exact:true}).click();
 const renamed=page.locator('.tree-note[title="Renamed daily"]');await renamed.click({button:'right'});await page.getByRole('menuitem',{name:'Add favorite',exact:true}).click();await expect(renamed.getByLabel('Favorite')).toBeVisible();
 await renamed.click({button:'right'});await page.getByRole('menuitem',{name:'Duplicate',exact:true}).click();await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Renamed daily (copy)');
 await renamed.click({button:'right'});await page.getByRole('menuitem',{name:'Move to',exact:true}).hover();await page.getByRole('menuitem',{name:'Projects',exact:true}).click();
 await renamed.click({button:'right'});await page.getByRole('menuitem',{name:'Delete note',exact:true}).click();await page.getByRole('button',{name:'Delete',exact:true}).click();await expect(page.locator('.tree-note').filter({hasText:'Renamed daily'})).toHaveCount(1);await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Renamed daily (copy)');
});
test('folder context menu creates subfolders and notes, then confirms deletion',async({page})=>{
 await page.goto('/');await page.locator('.sidebar').getByRole('button',{name:'Personal',exact:true}).click({button:'right'});await page.getByRole('menuitem',{name:'New subfolder',exact:true}).click();await page.getByLabel('Folder name',{exact:true}).fill('Research');await page.getByRole('button',{name:'Create folder',exact:true}).last().click();
 await page.locator('.sidebar').getByRole('button',{name:'Research',exact:true}).click({button:'right'});await page.getByRole('menuitem',{name:'New note',exact:true}).click();await page.getByRole('dialog').getByLabel('Note title',{exact:true}).fill('Finding');await page.getByRole('button',{name:'Create note',exact:true}).click();await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Finding');
 await page.locator('.sidebar').getByRole('button',{name:'Research',exact:true}).click({button:'right'});await page.getByRole('menuitem',{name:'Delete folder',exact:true}).click();await page.getByRole('button',{name:'Cancel',exact:true}).click();await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Finding');
 await page.locator('.sidebar').getByRole('button',{name:'Research',exact:true}).click({button:'right'});await page.getByRole('menuitem',{name:'Delete folder',exact:true}).click();await page.getByRole('button',{name:'Delete',exact:true}).click();await expect(page.locator('.tree-note').filter({hasText:'Finding'})).toHaveCount(0);await expect(page.getByRole('region',{name:'Notes folder'})).toBeVisible();
});
