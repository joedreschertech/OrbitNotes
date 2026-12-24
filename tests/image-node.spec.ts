import {test,expect,type Page} from '@playwright/test';

const source='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
async function imageNote(page:Page){
  await page.addInitScript(src=>{if(sessionStorage.getItem('image-node-test'))return;sessionStorage.setItem('image-node-test','1');localStorage.setItem('joenotes.vault.v1',JSON.stringify({version:1,folders:[],activeNoteId:'image-test',notes:[{id:'image-test',title:'Image controls',folderId:null,createdAt:1,updatedAt:1,content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Before image'}]},{type:'image',attrs:{src,alt:'Study diagram',width:300}},{type:'paragraph',content:[{type:'text',text:'After image'}]}]}}]}));},source);
  await page.goto('/');
  await page.locator('.note-image').click();
}

test('images expose selection controls and preserve size and alignment after reload',async({page})=>{
  await imageNote(page);
  const tools=page.getByRole('toolbar',{name:'Image tools'});
  await expect(tools).toBeVisible();
  await tools.getByLabel('Image width').fill('420');
  await tools.getByLabel('Image width').press('Enter');
  await tools.getByRole('button',{name:'Align image right'}).click();
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-align','right');
  await expect(page.locator('.note-image')).toHaveAttribute('width','420');
  await page.reload();
  await expect(page.locator('[data-type="image"]')).toHaveAttribute('data-align','right');
  await expect(page.locator('.note-image')).toHaveAttribute('width','420');
  await page.locator('.note-image').click();
  await page.getByRole('button',{name:'Remove image',exact:true}).click();
  await expect(page.locator('.note-image')).toHaveCount(0);
  await page.locator('.note-editor').press('Meta+z');
  await expect(page.locator('.note-image')).toHaveCount(1);
});

test('resize handles grow an image and images fit a narrow editor',async({page})=>{
  await imageNote(page);
  const handle=page.getByRole('button',{name:'Resize image'});
  const box=await handle.boundingBox();expect(box).not.toBeNull();
  await page.mouse.move(box!.x+box!.width/2,box!.y+box!.height/2);
  await page.mouse.down();await page.mouse.move(box!.x+110,box!.y+110,{steps:8});await page.mouse.up();
  await expect.poll(()=>page.locator('.note-image').getAttribute('width')).not.toBe('300');
  await page.setViewportSize({width:850,height:900});
  const fits=await page.locator('.note-image').evaluate(el=>el.getBoundingClientRect().width<=el.closest('.note-editor')!.getBoundingClientRect().width);
  expect(fits).toBe(true);
  await expect(page.locator('.image-frame[data-drag-handle]')).toBeAttached();
});

test('dragging an image moves it through the note, survives reload and can be undone',async({page})=>{
  await imageNote(page);
  const before=()=>page.locator('.note-editor > *').evaluateAll(nodes=>nodes.map(node=>node.querySelector('[data-type="image"]')?'image':node.textContent));
  expect(await before()).toEqual(['Before image','image','After image']);
  await page.locator('.image-frame').dragTo(page.locator('.note-editor > p').first(),{targetPosition:{x:1,y:1}});
  await expect.poll(before).not.toEqual(['Before image','image','After image']);
  await expect(page.locator('.note-image')).toHaveCount(1);
  const moved=await before();
  await page.locator('.note-editor').press('Meta+z');
  await expect.poll(before).toEqual(['Before image','image','After image']);
  await page.locator('.note-editor').press('Meta+Shift+z');
  await expect.poll(before).toEqual(moved);
  await page.reload();
  await expect.poll(before).toEqual(moved);
});
