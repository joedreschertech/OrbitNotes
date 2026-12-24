import {expect,test} from '@playwright/test';
test('real Calc edits autosave and reopen inside the note with a preview',async({page})=>{
 await page.addInitScript(()=>{
  const stored=localStorage.getItem('sheet-full-vault');
  const start={version:1,activeNoteId:'lesson',folders:[{id:'school',name:'School',parentId:null}],notes:[{id:'lesson',title:'Microeconomics',folderId:'school',content:{type:'doc',content:[{type:'paragraph'}]},createdAt:1,updatedAt:1}]};
  window.joeDesktop={initialVault:stored?JSON.parse(stored):start,saveVault:json=>{localStorage.setItem('sheet-full-vault',json);return {ok:true};},download:async()=>({ok:true})};
 });
 page.on('pageerror',error=>console.log('PAGE ERROR',error.message));
 await page.goto('/');
 const body=page.getByRole('textbox',{name:'Note body'});
 await body.click();await page.keyboard.type('/sheet ');
 await page.getByRole('textbox',{name:'Sheet name'}).fill('Market model');
 await page.getByRole('button',{name:'Create sheet',exact:true}).click();
 const frame=page.frameLocator('iframe[title="JoeCells spreadsheet"]');
 await expect(frame.locator('#qtcanvas')).toBeVisible({timeout:120000});
 await expect(page.locator('.sheet-status')).toHaveText('All changes saved',{timeout:45000});
 await expect(page.locator('.breadcrumb')).toContainText('Microeconomics');
 await frame.locator('#qtcanvas').click({position:{x:150,y:210}});
 await page.keyboard.type('Demand');
 await page.keyboard.press('Enter');
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sheet-full-vault')||'{}').notes?.[0]?.embeddedSheets?.[0]?.previews?.length),{timeout:60000}).toBeGreaterThan(0);
 await page.getByRole('button',{name:'Microeconomics',exact:true}).first().click();
 await expect(page.locator('.sheet-reference-link')).toHaveText('Market model');
 await expect(page.locator('.sheet-reference img').first()).toBeVisible();
 await page.screenshot({path:'/private/tmp/joenotes-sheet-preview.png'});
 await page.locator('.sheet-reference-link').click();
 await expect(frame.locator('#qtcanvas')).toBeVisible();
 await page.screenshot({path:'/private/tmp/joenotes-sheet-editor.png'});
});
