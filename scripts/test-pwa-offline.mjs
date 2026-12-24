import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {chromium,webkit,expect} from '@playwright/test';

const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dist=path.join(project,'dist');
const deployedURL=process.argv.find(argument=>argument.startsWith('--url='))?.slice('--url='.length);
if(deployedURL)assert.equal(new URL(deployedURL).protocol,'https:','Production checks require HTTPS.');
const appURL=deployedURL||'http://127.0.0.1:5175/local/';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.woff':'font/woff','.otf':'font/otf'};
const server=http.createServer(async(request,response)=>{
 try{
  const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
  assert(pathname.startsWith('/local/'));
  const file=path.resolve(dist,pathname.slice('/local/'.length)||'index.html');
  assert(file.startsWith(`${dist}/`));
  response.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});
  response.end(await fs.readFile(file));
 }catch{response.writeHead(404);response.end('Not found');}
});
if(!deployedURL)await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(5175,'127.0.0.1',resolve);});
const isWebKit=process.argv.includes('--webkit');
const browser=isWebKit?await webkit.launch():await chromium.launch({channel:'chrome'});
try{
 const context=await browser.newContext({viewport:{width:834,height:1194},isMobile:true,hasTouch:true,serviceWorkers:'allow',acceptDownloads:true});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  if(!localStorage.getItem('joenotes.vault.v1'))localStorage.setItem('joenotes.vault.v1',JSON.stringify({version:1,folders:[{id:'personal',name:'Personal',parentId:null}],notes:[{id:'baseline',title:'Offline typed note',folderId:'personal',content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Offline typed content.'}]}]},createdAt:1,updatedAt:1}],activeNoteId:'baseline'}));
  localStorage.setItem('joewrites-ipad-initialized','1');
  localStorage.setItem('joenotes.handwriting.settings.v1',JSON.stringify({stylusOnly:false,stabilization:0,holdToShape:false}));
 });
 await page.goto(appURL);
 await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Offline typed note');
 await page.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));});
 const manifest=await page.evaluate(async()=>await(await fetch(document.querySelector('link[rel=manifest]').href)).json());
 assert.equal(manifest.name,'OrbitNotes');assert.equal(manifest.display,'standalone');
 const cached=await page.evaluate(async()=>{const cache=await caches.open((await caches.keys()).find(key=>key.startsWith('joenotes-offline-')));return(await cache.keys()).map(request=>new URL(request.url).pathname);});
 assert(cached.includes(new URL('notebook.html',appURL).pathname));assert(cached.some(asset=>asset.endsWith('.woff2')));assert(cached.some(asset=>asset.includes('pdf-export')));
 await page.getByRole('button',{name:'New notebook',exact:true}).first().click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('Notebook title',{exact:true}).fill('Offline Pencil notebook');await dialog.getByRole('button',{name:'Create notebook',exact:true}).click();
 const frame=()=>page.frameLocator('iframe.notebook-frame'),canvas=()=>frame().getByTestId('ink-canvas').first();
 await expect(canvas()).toBeVisible();
 const read=()=>page.evaluate(()=>new Promise((resolve,reject)=>{const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,request=db.transaction('vault').objectStore('vault').get('current');request.onsuccess=()=>{resolve(request.result.notes.find(note=>note.title==='Offline Pencil notebook').notebook);db.close();};request.onerror=()=>reject(request.error);};}));
 const write=async(y)=>{
  if(isWebKit){
   // WebKit has no CDP pen-input API. Exercise Safari's PointerEvent/ink path
   // with pressure and tilt, while Chrome above uses browser-dispatched input.
   await canvas().evaluate((element,y)=>{
    const surface=element,rect=surface.getBoundingClientRect();
    surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;surface.releasePointerCapture=()=>{};
    const send=(type,x,dy,pressure)=>{
     const event=new PointerEvent(type,{bubbles:true,pointerId:81,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure,tiltX:20,tiltY:10,clientX:rect.x+x*rect.width/816,clientY:rect.y+(y+dy)*rect.height/1344});
     // Desktop Playwright WebKit ignores tilt initializers; supply the values
     // an iPad Pencil event provides to verify app-side preservation explicitly.
     Object.defineProperties(event,{tiltX:{value:20},tiltY:{value:10}});
     surface.dispatchEvent(event);
    };
    send('pointerdown',160,0,.2);
    for(let i=1;i<=12;i++)send('pointermove',160+i*14,i,.2+i*.05);
    send('pointerup',328,12,0);
   },y);
   return;
  }
  const box=await canvas().boundingBox(),cdp=await context.newCDPSession(page);
  const xy=(x,dy)=>({x:box.x+x*box.width/816,y:box.y+(y+dy)*box.height/1344});
  await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',...xy(160,0),button:'left',buttons:1,clickCount:1,pointerType:'pen',force:.2,tiltX:20,tiltY:10});
  for(let i=1;i<=12;i++)await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',...xy(160+i*14,i),button:'left',buttons:1,pointerType:'pen',force:.2+i*.05,tiltX:20,tiltY:10});
  await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',...xy(328,12),button:'left',buttons:0,clickCount:1,pointerType:'pen',force:0});await cdp.detach();
 };
 await write(220);await expect.poll(async()=>(await read()).pages[0].strokes.length).toBe(1);
 const before=await read();assert.equal(before.pages[0].paper,'legal');
 const points=before.pages[0].strokes[0].points;
 assert(Math.min(...points.map(point=>point.pressure))<.3);assert(Math.max(...points.map(point=>point.pressure))>.75);
 assert(points.some(point=>Math.abs(point.tiltX-20)<.01&&Math.abs(point.tiltY-10)<.01),`Tilt was not retained: ${JSON.stringify(points[1])}`);
 await context.setOffline(true);await page.reload();await expect(canvas()).toBeVisible();assert.deepEqual((await read()).pages[0].strokes,before.pages[0].strokes);
 await write(320);await expect.poll(async()=>(await read()).pages[0].strokes.length).toBe(2);
 await frame().getByRole('button',{name:'Export notebook',exact:true}).click();
 const downloaded=page.waitForEvent('download');await frame().getByRole('button',{name:'Save as PDF',exact:false}).click();
 const pdf=await downloaded;const file=await pdf.path();assert.equal((await fs.readFile(file)).subarray(0,5).toString(),'%PDF-');
 await frame().getByRole('button',{name:'Close dialog',exact:true}).click();
 await page.reload();await expect(canvas()).toBeVisible();assert.equal((await read()).pages[0].strokes.length,2);
 await frame().locator('.paper-scroll').evaluate(element=>{element.scrollTop=element.scrollHeight;});
 await expect(frame().getByRole('progressbar',{name:'Hold to add a page'})).toHaveCount(0);
 await canvas().evaluate(element=>{
  const surface=element,rect=surface.getBoundingClientRect();
  surface.setPointerCapture=()=>{};surface.hasPointerCapture=()=>false;surface.releasePointerCapture=()=>{};
  const send=(type,y)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:95,pointerType:'touch',button:0,buttons:1,pressure:.5,clientX:rect.x+100,clientY:y}));
  const bottom=Math.min(innerHeight-100,rect.bottom-70);send('pointerdown',bottom);send('pointermove',bottom-180);
 });
 await expect(frame().getByRole('progressbar',{name:'Hold to add a page'})).toBeVisible();
 await expect.poll(async()=>(await read()).pages.length).toBe(2);
 await canvas().evaluate(element=>element.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:95,pointerType:'touch',button:0,buttons:0})));
 const afterPull=await read();assert.equal(afterPull.pages[0].strokes.length,2);assert.equal(afterPull.pages[1].paper,'legal');assert.equal(afterPull.pages[1].strokes.length,0);
 assert.deepEqual(errors,[]);await fs.mkdir(path.join(project,'verification'),{recursive:true});await page.screenshot({path:path.join(project,`verification/notebook-pwa-offline${deployedURL?'-production':''}${isWebKit?'-webkit':''}.png`)});
 console.log(JSON.stringify({url:appURL,browser:isWebKit?'WebKit':'Chrome',penInput:isWebKit?'synthetic PointerEvents':'browser-dispatched pen input',offlineReload:true,offlinePencilAutosave:true,offlineFirstPDFExport:true,touchPullAddsLegalPageWithoutInk:true,pressureAndTilt:true,manifest:manifest.name,cachedAssets:cached.length,servedFromSubdirectory:new URL(appURL).pathname!=='/',consoleErrors:errors},null,2));
 await context.close();
}finally{await browser.close();if(server.listening)await new Promise(resolve=>server.close(resolve));}
