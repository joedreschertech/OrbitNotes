import {test,expect} from '@playwright/test';

const src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
test.beforeEach(async({page})=>{
  await page.addInitScript(src=>{if(sessionStorage.getItem('image-menu-test'))return;sessionStorage.setItem('image-menu-test','1');localStorage.setItem('joenotes.vault.v1',JSON.stringify({version:1,folders:[],activeNoteId:'image-menu',notes:[{id:'image-menu',title:'Image menu',folderId:null,createdAt:1,updatedAt:1,content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Before image'}]},{type:'image',attrs:{src,alt:'Diagram',width:300}},{type:'paragraph',content:[{type:'text',text:'After image'}]}]}}]}));},src);
  await page.goto('/');
});

test('right clicking an image shows only image actions and remembers wrapping',async({page})=>{
  await page.locator('.note-image').click({button:'right'});
  await expect(page.getByRole('menu',{name:'Image actions',exact:true})).toBeVisible();
  await expect(page.getByRole('menu',{name:'Note actions',exact:true})).toHaveCount(0);
  await page.getByRole('menuitem',{name:'Wrap Text',exact:true}).hover();
  for(const name of ['In Line with Text','Top and Bottom','Behind Text','In Front of Text'])await expect(page.getByRole('menuitemradio',{name,exact:true})).toBeVisible();
  await page.screenshot({path:'../work/image-context-menu.png'});
  await page.getByRole('menuitemradio',{name:'Square',exact:true}).click();
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-layout','square');
  await page.reload();
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-layout','square');
  await page.locator('.note-image').click({button:'right'});
  await page.getByRole('menuitem',{name:'Size…',exact:true}).click();
  await expect(page.getByLabel('Image width',{exact:true})).toBeFocused();
  await page.getByLabel('Image width',{exact:true}).fill('350');await page.getByLabel('Image width',{exact:true}).press('Enter');
  await expect(page.locator('.note-image')).toHaveAttribute('width','350');
  await page.locator('.note-image').click({button:'right'});
  await page.getByRole('menuitem',{name:'Reset Size',exact:true}).click();
  await expect(page.locator('.note-image')).not.toHaveAttribute('width');
  await page.getByRole('button',{name:'Drag to move image',exact:true}).click({button:'right'});
  await page.getByRole('menuitem',{name:'Delete Image',exact:true}).click();
  await expect(page.locator('.note-image')).toHaveCount(0);
});

test('floating images move with the handle and remember their position',async({page})=>{
  await page.locator('.note-image').click({button:'right'});
  await page.getByRole('menuitem',{name:'Wrap Text',exact:true}).hover();
  await page.getByRole('menuitemradio',{name:'In Front of Text',exact:true}).click();
  const handle=page.getByLabel('Drag to move image', {exact:true});
  const box=await handle.boundingBox();expect(box).not.toBeNull();
  await page.mouse.move(box!.x+5,box!.y+5);await page.mouse.down();await page.mouse.move(box!.x+105,box!.y+65,{steps:5});await page.mouse.up();
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-offset-x','100');
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-offset-y','60');
  await handle.focus();await handle.press('ArrowRight');
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-offset-x','110');
  await handle.press('Shift+F10');
  await expect(page.getByRole('menu',{name:'Image actions',exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(handle).toBeFocused();
  await page.reload();
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-offset-x','110');
  await page.locator('.note-image').click({button:'right'});
  await page.getByRole('menuitem',{name:'Reset Position',exact:true}).click();
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-offset-x','0');
});
