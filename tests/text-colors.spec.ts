import {test,expect,type Page} from '@playwright/test';

async function setup(page:Page) {
 await page.goto('/');await page.getByRole('button',{name:/^New note/}).first().click();
 await page.getByRole('dialog').getByLabel('Note title',{exact:true}).fill('Color notes');
 await page.getByRole('button',{name:'Create note',exact:true}).click();
 await page.getByRole('button',{name:'Formatting tools',exact:true}).click();
 const editor=page.locator('.note-editor');await editor.click();await editor.pressSequentially('Keep colorful words plain');return editor;
}
async function select(page:Page,text='colorful words') {
 await page.locator('.note-editor').evaluate((element,value)=>{
  const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT);let node;
  while((node=walker.nextNode())) {const start=node.textContent?.indexOf(value)??-1;if(start<0)continue;
   const range=document.createRange();range.setStart(node,start);range.setEnd(node,start+value.length);
   const selection=window.getSelection()!;selection.removeAllRanges();selection.addRange(range);document.dispatchEvent(new Event('selectionchange'));break;}
 },text);
 await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve())));
}
test('toolbar palettes preserve a partial selection and combine highlight, text color and bold across reload',async({page})=>{
 const editor=await setup(page);await select(page);
 await page.getByRole('button',{name:'Bold (⌘B)',exact:true}).click();
 await page.getByRole('button',{name:'Highlight',exact:true}).click();
 await page.getByRole('dialog',{name:'Highlight color',exact:true}).getByRole('button',{name:'Yellow highlight',exact:true}).click();
 await page.getByRole('button',{name:'Text color',exact:true}).click();
 await page.getByRole('dialog',{name:'Text color',exact:true}).getByRole('button',{name:'Blue text',exact:true}).click();
 await expect(editor.locator('mark')).toHaveText('colorful words');await expect(editor.locator('strong')).toHaveText('colorful words');
 await expect(editor.locator('[data-text-color]')).toHaveText('colorful words');
 await expect(editor.locator('[data-text-color]')).toHaveCSS('color','rgb(150, 188, 244)');
 await page.reload();await expect(editor.locator('mark')).toHaveText('colorful words');await expect(editor.locator('[data-text-color]')).toHaveText('colorful words');
 await expect(editor).toHaveText('Keep colorful words plain');
});
test('custom colors, cancel and undo keep selection and content intact',async({page})=>{
 const editor=await setup(page);await select(page);
 await page.getByRole('button',{name:'Text color',exact:true}).click();
 await page.getByRole('dialog',{name:'Text color',exact:true}).getByLabel('Custom color',{exact:true}).fill('#fedcba');
 await page.getByRole('button',{name:'Apply custom color',exact:true}).click();
 await expect(editor.locator('[data-text-color]')).toHaveAttribute('data-text-color','#fedcba');
 await page.getByRole('button',{name:'Highlight',exact:true}).click();await page.keyboard.press('Escape');
 await expect(editor.locator('mark')).toHaveCount(0);
 await page.getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();await expect(editor.locator('[data-text-color]')).toHaveCount(0);
 await expect(editor).toHaveText('Keep colorful words plain');
});
test('selected text right-click offers both color palettes and removes colors independently',async({page})=>{
 const editor=await setup(page);await select(page);
 await editor.dispatchEvent('contextmenu',{clientX:550,clientY:450});
 await page.getByRole('menuitem',{name:'Highlight color',exact:true}).hover();
 await page.getByRole('menuitem',{name:'Pink highlight',exact:true}).click();
 await expect(editor.locator('mark')).toHaveText('colorful words');
 await editor.dispatchEvent('contextmenu',{clientX:550,clientY:450});
 await page.getByRole('menuitem',{name:'Text color',exact:true}).hover();
 await page.getByRole('menuitem',{name:'Purple text',exact:true}).click();
 await expect(editor.locator('[data-text-color]')).toHaveText('colorful words');
 await editor.dispatchEvent('contextmenu',{clientX:550,clientY:450});
 await page.getByRole('menuitem',{name:'Highlight color',exact:true}).hover();await page.getByRole('menuitem',{name:'Remove highlight',exact:true}).click();
 await expect(editor.locator('mark')).toHaveCount(0);await expect(editor.locator('[data-text-color]')).toHaveCount(1);
 await page.getByRole('button',{name:'Text color',exact:true}).click();await page.getByRole('dialog',{name:'Text color',exact:true}).getByRole('button',{name:'Default text color',exact:true}).click();
 await expect(editor.locator('[data-text-color]')).toHaveCount(0);
});
test('pasted RGB foreground and highlight normalize to saved colors',async({page})=>{
 const editor=await setup(page);await editor.press('End');
 await editor.evaluate(element=>{
  const clipboardData=new DataTransfer();clipboardData.setData('text/html','<p><mark style="background-color:rgb(102,86,43)"><span style="color:rgb(150,188,244)">Pasted colors</span></mark></p>');clipboardData.setData('text/plain','Pasted colors');
  element.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}));
 });
 await expect(editor.locator('mark')).toHaveAttribute('data-color','#66562b');
 await expect(editor.locator('[data-text-color]')).toHaveAttribute('data-text-color','#96bcf4');
 await page.reload();await expect(editor.locator('mark')).toHaveText('Pasted colors');await expect(editor.locator('[data-text-color]')).toHaveCSS('color','rgb(150, 188, 244)');
});
test('highlight text stays readable in light theme and with a custom light background',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('joenotes.theme','light'));
 const editor=await setup(page);await select(page);
 await page.getByRole('button',{name:'Highlight',exact:true}).click();await page.getByRole('button',{name:'Yellow highlight',exact:true}).click();
 await expect(editor.locator('mark')).toHaveCSS('color','rgb(244, 242, 247)');
 await page.getByRole('button',{name:'Highlight',exact:true}).click();
 await page.getByLabel('Custom color',{exact:true}).fill('#fedcba');await page.getByRole('button',{name:'Apply custom color',exact:true}).click();
 await expect(editor.locator('mark')).toHaveCSS('color','rgb(25, 25, 29)');
});
