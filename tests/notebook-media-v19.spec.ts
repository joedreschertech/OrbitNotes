import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
import type {Notebook} from '../src/handwriting/types';
const notebook=(page:Page)=>page.frameLocator('iframe.notebook-frame');
async function saved(page:Page){return page.evaluate(()=>new Promise<Notebook>((resolve,reject)=>{const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve((read.result as Vault).notes[0].notebook!);db.close();};read.onerror=()=>reject(read.error);};}));}
function worksheetPDF(){
 const contents=['1 0 0 rg 20 20 160 260 re f 0 0 0 rg BT /F1 14 Tf 25 240 Td (Worksheet ABC 123) Tj ET','0 0 1 rg 20 20 160 260 re f 0 0 0 rg BT /F1 14 Tf 25 240 Td (Second page XYZ) Tj ET'];
 const bodies=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 2 /Kids [3 0 R 5 0 R] >>',...contents.flatMap((content,index)=>[`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Resources << /Font << /F1 7 0 R >> >> /Contents ${4+index*2} 0 R >>`,`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]),'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 let raw='%PDF-1.4\n',offsets=[0];for(const [index,body] of bodies.entries()){offsets.push(raw.length);raw+=`${index+1} 0 obj\n${body}\nendobj\n`;}
 const xref=raw.length;raw+=`xref\n0 ${bodies.length+1}\n0000000000 65535 f \n${offsets.slice(1).map(offset=>`${String(offset).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size ${bodies.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return Buffer.from(raw);
}
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Media notebook',null,'media-notebook',1);
 await page.addInitScript(vault=>{localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({tool:'pen',scribbleErase:false,holdToShape:false,circleLasso:false}));},vault);
 await page.goto('/');await expect(notebook(page).getByTestId('ink-canvas')).toBeVisible();
});
async function insert(page:Page,mode:string,name:string,mimeType:string,buffer:Buffer){
 await notebook(page).getByRole('button',{name:'Insert',exact:true}).click();
 const chooser=page.waitForEvent('filechooser');await notebook(page).getByRole('button',{name:mode,exact:true}).click();await (await chooser).setFiles({name,mimeType,buffer});
}
test('inserts an image, stretches all corners without selecting ink, moves and undoes, then survives reload',async({page})=>{
 const png=await notebook(page).getByTestId('ink-canvas').evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=400;canvas.height=300;const context=canvas.getContext('2d')!;context.fillStyle='#df130a';context.fillRect(0,0,400,300);return canvas.toDataURL('image/png').split(',')[1];});
 await insert(page,'Add to this page','diagram.png','image/png',Buffer.from(png,'base64'));
 await expect.poll(async()=>(await saved(page)).pages[0].images?.length).toBe(1);
 const initial=(await saved(page)).pages[0].images![0];
 await expect(notebook(page).getByRole('button',{name:'Resize image se'})).toBeVisible();
 await notebook(page).getByRole('button',{name:'Resize image se'}).evaluate(element=>{
  const rect=element.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  for(const [type,dx,dy] of [['pointerdown',0,0],['pointermove',70,40],['pointerup',70,40]] as const)element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:63,button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:x+dx,clientY:y+dy}));
 });
 await expect.poll(async()=>(await saved(page)).pages[0].images![0].width).toBeGreaterThan(initial.width+50);
 const resized=(await saved(page)).pages[0].images![0];expect(resized.x).toBe(initial.x);expect(resized.y).toBe(initial.y);
 expect((await saved(page)).pages[0].strokes).toHaveLength(0);
 await notebook(page).getByRole('button',{name:'Undo (⌘Z)',exact:true}).click();
 await expect.poll(async()=>(await saved(page)).pages[0].images![0].width).toBe(initial.width);
 await notebook(page).getByRole('button',{name:'Redo (⇧⌘Z)',exact:true}).click();
 await expect.poll(async()=>(await saved(page)).pages[0].images![0].width).toBe(resized.width);
 await page.reload();await expect(notebook(page).getByTestId('ink-canvas')).toBeVisible();
 expect((await saved(page)).pages[0].images![0]).toEqual(resized);
});
test('imports every PDF worksheet as its own page with visible raster content, then writes on it',async({page})=>{
 await insert(page,'Create new pages','worksheets.pdf','application/pdf',worksheetPDF());
 await expect(notebook(page).locator('.toast')).toContainText('worksheet page',{timeout:15000});
 await expect.poll(async()=>(await saved(page)).pages.length,{timeout:30000}).toBe(3);
 const book=await saved(page);expect(book.pages.slice(1).map(p=>p.sourceName)).toEqual(['worksheets.pdf · 1','worksheets.pdf · 2']);
 const blackGlyphPixels=await page.evaluate(async source=>{const image=new Image();image.src=source!;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;const context=canvas.getContext('2d')!;context.drawImage(image,0,0);const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;let black=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]<50&&pixels[i+1]<50&&pixels[i+2]<50)black++;return black;},book.pages[1].background);expect(blackGlyphPixels).toBeGreaterThan(100);
 const target=notebook(page).locator(`[data-page-id="${book.pages[1].id}"]`),canvas=target.getByTestId('ink-canvas');
 await expect.poll(async()=>target.getByTestId('ink-base').evaluate(element=>{const canvas=element as HTMLCanvasElement,context=canvas.getContext('2d')!,data=context.getImageData(0,0,canvas.width,canvas.height).data;let red=0;for(let i=0;i<data.length;i+=4)if(data[i]>180&&data[i+1]<60&&data[i+2]<60)red++;return red;})).toBeGreaterThan(1000);
 await canvas.evaluate(element=>{const rect=element.getBoundingClientRect();for(const [type,x] of [['pointerdown',250],['pointermove',320],['pointerup',360]] as const)element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:71,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+250*rect.height/1344}));});
 await expect.poll(async()=>(await saved(page)).pages[1].strokes.length).toBe(1);
 await page.reload();await expect(notebook(page).getByTestId('ink-canvas').first()).toBeVisible();const after=await saved(page);expect(after.pages[1].background).toBe(book.pages[1].background);expect(after.pages[1].strokes).toHaveLength(1);expect(after.pages[2].background).toBe(book.pages[2].background);
});
test('a malformed PDF shows an error without creating empty pages and the picker remains usable',async({page})=>{
 await insert(page,'Create new pages','broken.pdf','application/pdf',Buffer.from('%PDF-1.7\nnot a valid PDF document\n'));
 await expect(notebook(page).locator('.toast')).toContainText('PDF',{timeout:15000});expect((await saved(page)).pages).toHaveLength(1);
 await expect(notebook(page).getByRole('button',{name:'Insert',exact:true})).toBeEnabled();
 const png=await notebook(page).getByTestId('ink-canvas').evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=20;canvas.height=30;canvas.getContext('2d')!.fillRect(0,0,20,30);return canvas.toDataURL('image/png').split(',')[1];});
 await insert(page,'Create new pages','image.png','image/png',Buffer.from(png,'base64'));
 await expect.poll(async()=>(await saved(page)).pages.length).toBe(2);expect((await saved(page)).pages[1].sourceName).toBe('image.png');
});
