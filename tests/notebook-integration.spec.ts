import {test,expect,type Page} from '@playwright/test';
import type {Vault,Note} from '../src/vault';

const legacy={version:1,folders:[],notes:[{id:'baseline-text',title:'Text baseline',folderId:null,content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Existing text is preserved.'}]}]},createdAt:100,updatedAt:100}],activeNoteId:'baseline-text'};

async function stored(page:Page):Promise<Vault|null>{
 return page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{const db=open.result;if(!db.objectStoreNames.contains('vault')){db.close();resolve(null);return;}
   const request=db.transaction('vault','readonly').objectStore('vault').get('current');
   request.onsuccess=()=>{resolve(request.result??null);db.close();};request.onerror=()=>{reject(request.error);db.close();};
  };
 }));
}
const notebook=(vault:Vault|null,title:string)=>vault?.notes.find(note=>note.title===title);
async function createNotebook(page:Page,title:string){
 await page.getByRole('button',{name:'New notebook',exact:true}).first().click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('Notebook title',{exact:true}).fill(title);
 await dialog.getByRole('button',{name:'Create notebook',exact:true}).click();
 await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText(title);
 await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
 await expect.poll(async()=>!!notebook(await stored(page),title)).toBe(true);
}
async function draw(page:Page,y=220){
 const canvas=page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first(),rect=(await canvas.boundingBox())!;
 const point=(x:number,py:number)=>({x:rect.x+x*rect.width/816,y:rect.y+py*rect.height/1344});
 const start=point(180,y);await page.mouse.move(start.x,start.y);await page.mouse.down();
 for(let i=1;i<=12;i++){const next=point(180+i*12,y+i*.8);await page.mouse.move(next.x,next.y);}
 await page.mouse.up();
}
async function selectNotebook(page:Page,title:string){
 await page.locator('.tree-note').filter({hasText:title}).filter({has:page.locator('.note-name')}).first().click();
 await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText(title);
 await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
}
async function readDownload(page:Page,action:()=>Promise<unknown>){
 const waiting=page.waitForEvent('download');await action();const download=await waiting;
 const stream=await download.createReadStream();if(!stream)throw new Error('Download stream unavailable.');
 const chunks:Buffer[]=[];for await(const chunk of stream)chunks.push(Buffer.from(chunk));
 return {name:download.suggestedFilename(),bytes:Buffer.concat(chunks)};
}

test.beforeEach(async({page})=>{
 await page.addInitScript(seed=>{
  if(!localStorage.getItem('joenotes.vault.v1'))localStorage.setItem('joenotes.vault.v1',JSON.stringify(seed));
  localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({stylusOnly:false,stabilization:0,holdToShape:false,circleLasso:false}));
  localStorage.setItem('joewrites-ipad-initialized','1');localStorage.setItem('joenotes.theme','dark');
 },legacy);
 await page.goto('/');await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Text baseline');
 await expect.poll(async()=>!!(await stored(page))).toBe(true);
});

test('Notebook is a first-class record and handwriting survives text switching and reload',async({page})=>{
 await createNotebook(page,'Physics notebook');
 expect(notebook(await stored(page),'Physics notebook')?.notebook?.pages[0].paper).toBe('legal');
 await draw(page);await expect.poll(async()=>notebook(await stored(page),'Physics notebook')?.notebook?.pages[0].strokes.length).toBe(1);
 const before=notebook(await stored(page),'Physics notebook')!.notebook;
 await page.locator('.tree-note').filter({hasText:'Text baseline'}).click();await expect(page.locator('.note-editor')).toContainText('Existing text is preserved.');
 await selectNotebook(page,'Physics notebook');expect(notebook(await stored(page),'Physics notebook')!.notebook).toEqual(before);
 await page.reload();await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Physics notebook');
 await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
 expect(notebook(await stored(page),'Physics notebook')!.notebook).toEqual(before);
 await expect(page.frameLocator('iframe.notebook-frame').getByRole('toolbar',{name:'Writing tools'}).getByRole('button')).toHaveCount(5);
});

test('duplicate notebook is independent and preserves the original handwriting',async({page})=>{
 await createNotebook(page,'Journal');await draw(page);await expect.poll(async()=>notebook(await stored(page),'Journal')?.notebook?.pages[0].strokes.length).toBe(1);
 const original=notebook(await stored(page),'Journal')!;
 await page.getByRole('button',{name:'Note options',exact:true}).click();await page.getByRole('button',{name:'Duplicate notebook',exact:true}).click();
 await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Journal (copy)');
 await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
 const copied=notebook(await stored(page),'Journal (copy)')!;expect(copied.id).not.toBe(original.id);expect(copied.notebook!.id).not.toBe(original.notebook!.id);
 expect(copied.notebook!.pages[0].strokes[0].points).toEqual(original.notebook!.pages[0].strokes[0].points);
 await draw(page,300);await expect.poll(async()=>notebook(await stored(page),'Journal (copy)')?.notebook?.pages[0].strokes.length).toBe(2);
 expect(notebook(await stored(page),'Journal')!.notebook).toEqual(original.notebook);
});

test('full editable backup restores notebooks and ordinary notes with exact handwriting',async({page})=>{
 await createNotebook(page,'Backup notebook');await draw(page);await expect.poll(async()=>notebook(await stored(page),'Backup notebook')?.notebook?.pages[0].strokes.length).toBe(1);
 await page.getByRole('button',{name:'Workspace settings',exact:true}).click();
 const download=await readDownload(page,()=>page.getByRole('button',{name:'Download backup',exact:true}).click());
 const saved=JSON.parse(download.bytes.toString()) as Vault;expect(notebook(saved,'Backup notebook')?.kind).toBe('notebook');
 await page.getByRole('button',{name:'Close dialog',exact:true}).click();await draw(page,300);
 await expect.poll(async()=>notebook(await stored(page),'Backup notebook')?.notebook?.pages[0].strokes.length).toBe(2);
 await page.getByLabel('Import notes',{exact:true}).setInputFiles({name:download.name,mimeType:'application/json',buffer:download.bytes});
 await page.getByRole('button',{name:'Restore this backup',exact:true}).click();
 await expect.poll(async()=>notebook(await stored(page),'Backup notebook')?.notebook?.pages[0].strokes.length).toBe(1);
 expect(notebook(await stored(page),'Backup notebook')!.notebook).toEqual(notebook(saved,'Backup notebook')!.notebook);
 expect((await stored(page))!.notes.find(note=>note.id==='baseline-text')!.content).toEqual(saved.notes.find(note=>note.id==='baseline-text')!.content);
});

test('a stale browser window cannot overwrite more recent saved notebook ink',async({page,context})=>{
 await createNotebook(page,'Shared notebook');const second=await context.newPage();await second.goto('/');
 await expect(second.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Shared notebook');
 await expect(second.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
 await draw(page);await expect.poll(async()=>notebook(await stored(page),'Shared notebook')?.notebook?.pages[0].strokes.length).toBe(1);
 const first=notebook(await stored(page),'Shared notebook')!.notebook;
 await draw(second,300);await expect(second.getByRole('alert').filter({hasText:'changed in another window'})).toBeVisible();
 expect(notebook(await stored(page),'Shared notebook')!.notebook).toEqual(first);
 await second.close();await page.reload();await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Shared notebook');
 expect(notebook(await stored(page),'Shared notebook')!.notebook).toEqual(first);
});

test('malformed cached handwriting opens recovery without replacing stored data',async({page})=>{
 await createNotebook(page,'Recovery notebook');const before=await stored(page),note=notebook(before,'Recovery notebook')!;
 const broken={...before!,notes:before!.notes.map(candidate=>candidate.id===note.id?{...candidate,notebook:{...candidate.notebook!,pages:[]}}:candidate)};
 await page.evaluate(value=>new Promise<void>((resolve,reject)=>{const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction('vault','readwrite');tx.objectStore('vault').put(value,'current');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};}),broken);
 await page.reload();await expect(page.getByRole('alert')).toContainText(/preserved|could not be opened/);
 expect((notebook(await stored(page),'Recovery notebook') as Note).notebook!.pages).toEqual([]);
});


test('a retained notebook bridge cannot save stale ink after restoring the same notebook id',async({page})=>{
 await createNotebook(page,'Restored notebook');await draw(page);await expect.poll(async()=>notebook(await stored(page),'Restored notebook')?.notebook?.pages[0].strokes.length).toBe(1);
 const backup=await stored(page);
 await draw(page,300);await expect.poll(async()=>notebook(await stored(page),'Restored notebook')?.notebook?.pages[0].strokes.length).toBe(2);
 await page.evaluate(()=>{const target=window as typeof window&{retained?:{save:(book:unknown)=>void};staleBook?:unknown};target.retained=Object.values(window.__joeNotebookHosts!)[0];target.staleBook=structuredClone(Object.values(window.__joeNotebookHosts!)[0].load());});
 await page.getByLabel('Import notes',{exact:true}).setInputFiles({name:'restore.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
 await page.getByRole('button',{name:'Restore this backup',exact:true}).click();
 await expect.poll(async()=>notebook(await stored(page),'Restored notebook')?.notebook?.pages[0].strokes.length).toBe(1);
 const rejected=await page.evaluate(()=>{const target=window as typeof window&{retained:{save:(book:unknown)=>void};staleBook:unknown};try{target.retained.save(target.staleBook);return false;}catch{return true;}});
 expect(rejected).toBe(true);expect(notebook(await stored(page),'Restored notebook')!.notebook).toEqual(notebook(backup,'Restored notebook')!.notebook);
 await page.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();await draw(page,400);
 await expect.poll(async()=>notebook(await stored(page),'Restored notebook')?.notebook?.pages[0].strokes.length).toBe(2);
});

test('a first notebook import stays locked until its durable commit is acknowledged',async({page})=>{
 await createNotebook(page,'Local notebook');const before=await stored(page),book={...notebook(before,'Local notebook')!.notebook!,title:'Imported JoeWrites notebook'};
 await page.evaluate(()=>{
  const put=IDBObjectStore.prototype.put,complete=Object.getOwnPropertyDescriptor(IDBTransaction.prototype,'oncomplete')!;
  Object.defineProperty(IDBTransaction.prototype,'oncomplete',{...complete,set(handler){complete.set!.call(this,handler?function(this:IDBTransaction,event:Event){if((this as IDBTransaction&{importing?:boolean}).importing)(window as typeof window&{releaseImport?:()=>void}).releaseImport=()=>handler.call(this,event);else handler.call(this,event);}:handler);}});
  IDBObjectStore.prototype.put=function(value,key){const request=put.call(this,value,key);if(this.name==='vault'&&value?.notes?.some((note:{title:string})=>note.title==='Imported JoeWrites notebook'))(this.transaction as IDBTransaction&{importing?:boolean}).importing=true;return request;};
 });
 await page.getByLabel('Import notes',{exact:true}).setInputFiles({name:'JoeWrites.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(book))});
 await expect(page.locator('.app')).toHaveAttribute('inert','');await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Local notebook');
 await expect.poll(()=>page.evaluate(()=>typeof(window as typeof window&{releaseImport?:()=>void}).releaseImport)).toBe('function');
 await page.evaluate(()=>(window as typeof window&{releaseImport?:()=>void}).releaseImport!());
 await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Imported JoeWrites notebook');
 await expect(page.locator('.app')).not.toHaveAttribute('inert','');
 expect((await stored(page))!.notes).toHaveLength(before!.notes.length+1);
 await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();
});
