import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
const frame=(page:Page)=>page.frameLocator('iframe.notebook-frame');
async function stored(page:Page){return page.evaluate(()=>new Promise<Vault>((resolve,reject)=>{const request=indexedDB.open('joenotes-vault',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve(read.result);db.close();};read.onerror=()=>reject(read.error);};}));}
const book=async(page:Page)=>(await stored(page)).notes[0].notebook!;
test.beforeEach(async({page})=>{
 await page.request.post('/api/access',{data:{key:'e2e-private-access-key-only'}});
 const vault=createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Original proportions',null,'original-proportions',1);
 vault.notes[0].notebook!.pages[0].strokes=[{id:'wide-ink',tool:'pen',color:'#243249',width:3,opacity:1,penStyle:'ballpoint',points:[{x:300,y:350,pressure:.5,time:1},{x:500,y:450,pressure:.5,time:2}]}];
 await page.addInitScript(vault=>{if(sessionStorage.getItem('original-aspect-seeded'))return;sessionStorage.setItem('original-aspect-seeded','1');const image=document.createElement('canvas');image.width=200;image.height=100;image.getContext('2d')!.fillRect(0,0,200,100);vault.notes[0].notebook!.pages[0].images=[{id:'original-image',src:image.toDataURL(),sourceName:'Original image',x:100,y:100,width:200,height:100}];localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({tool:'pen',scribbleErase:false,circleLasso:false,holdToShape:false,stabilization:0}));},vault);
 await page.goto('/');await expect(frame(page).getByTestId('ink-canvas')).toBeVisible();
});
async function resizeImage(page:Page,dx:number,dy:number,shift:boolean){await frame(page).getByRole('button',{name:'Resize image se',exact:true}).evaluate((element,{dx,dy,shift})=>{const r=element.getBoundingClientRect();for(const type of ['pointerdown','pointermove','pointerup'])element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:711,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,shiftKey:shift,clientX:r.left+r.width/2+(type==='pointerdown'?0:dx),clientY:r.top+r.height/2+(type==='pointerdown'?0:dy)}));},{dx,dy,shift});}
async function selectInk(page:Page){await frame(page).getByTestId('ink-canvas').evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'a',metaKey:true})));await expect(frame(page).getByLabel('Selected ink actions')).toContainText('1 selected');}
async function resizeInk(page:Page,dx:number,dy:number,shift:boolean){const points=(await book(page)).pages[0].strokes[0].points;const x=Math.max(...points.map(p=>p.x))+9,y=Math.max(...points.map(p=>p.y))+9;await frame(page).getByTestId('ink-canvas').evaluate((element,{x,y,dx,dy,shift})=>{const r=element.getBoundingClientRect();(element as HTMLCanvasElement).setPointerCapture=()=>{};(element as HTMLCanvasElement).hasPointerCapture=()=>false;for(const type of ['pointerdown','pointermove','pointerup'])element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:712,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,shiftKey:shift,clientX:r.left+(x+(type==='pointerdown'?0:dx))*r.width/816,clientY:r.top+(y+(type==='pointerdown'?0:dy))*r.height/1344}));},{x,y,dx,dy,shift});}
test('Shift restores image source proportions after a free stretch and full reload',async({page})=>{
 await frame(page).getByRole('button',{name:'Lasso (V)',exact:true}).click();await frame(page).getByRole('button',{name:'Select image Original image',exact:true}).press('Enter');
 await resizeImage(page,110,10,false);await expect.poll(async()=>{const image=(await book(page)).pages[0].images![0];return Math.abs(image.width/image.height-2);}).toBeGreaterThan(.3);
 await page.reload();await expect(frame(page).getByTestId('ink-canvas')).toBeVisible();await frame(page).getByRole('button',{name:'Select image Original image',exact:true}).press('Enter');await resizeImage(page,30,5,true);
 await expect.poll(async()=>{const image=(await book(page)).pages[0].images![0];return image.width/image.height;}).toBeCloseTo(2,5);
 await page.reload();await expect(frame(page).getByTestId('ink-canvas')).toBeVisible();const image=(await book(page)).pages[0].images![0];expect(image.width/image.height).toBeCloseTo(2,5);
});
test('Shift restores original ink geometry after free stretching, deselection, and reload',async({page})=>{
 await selectInk(page);await resizeInk(page,100,10,false);await expect.poll(async()=>{const [a,b]=(await book(page)).pages[0].strokes[0].points;return(b.x-a.x)/(b.y-a.y);}).toBeGreaterThan(2.5);
 await frame(page).getByRole('button',{name:'Deselect ink',exact:true}).click();await page.reload();await expect(frame(page).getByTestId('ink-canvas')).toBeVisible();await selectInk(page);await resizeInk(page,30,5,true);
 await expect.poll(async()=>{const[a,b]=(await book(page)).pages[0].strokes[0].points;return(b.x-a.x)/(b.y-a.y);}).toBeCloseTo(2,5);
 await frame(page).getByRole('button',{name:'Deselect ink',exact:true}).click();await page.reload();await expect(frame(page).getByTestId('ink-canvas')).toBeVisible();const[a,b]=(await book(page)).pages[0].strokes[0].points;expect((b.x-a.x)/(b.y-a.y)).toBeCloseTo(2,5);
});
