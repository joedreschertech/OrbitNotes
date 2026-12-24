import {chromium,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
const dist=path.resolve(process.env.JOENOTES_TEST_WEB_DIST||path.join(process.env.HOME,'.cache/joenotes-build/web-update-v21-test'));
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
let next=false;
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/api/access'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,authorized:true}));return;}
  if(url.pathname.startsWith('/api/')){res.writeHead(401,{'Content-Type':'application/json'});res.end('{}');return;}
  const file=path.resolve(dist,'.'+(url.pathname==='/'?'/index.html':url.pathname));if(!file.startsWith(dist+path.sep)){res.writeHead(403);res.end();return;}
  let body=await fs.readFile(file);res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');
  if(next&&url.pathname==='/sw.js')body=Buffer.from(body.toString().replace(/const BUILD='[^']+'/,'const BUILD=\'v21-update-successor\''));
  if(next&&url.pathname==='/release.json')body=Buffer.from(JSON.stringify({...JSON.parse(body.toString()),build:'v21-update-successor'}));
  res.end(body);
 }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch({channel:'chrome',headless:true}),context=await browser.newContext(),page=await context.newPage(),errors=[];
page.on('pageerror',error=>errors.push(error.message));
try{
 await page.goto(origin);await expect(page.getByRole('button',{name:'New note',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'New note',exact:true}).click();await page.locator('#new-name').fill('Retained during update');await page.getByRole('button',{name:'Create note',exact:true}).click();
 await page.locator('.tiptap').fill('This sentence survives a service worker update.');
 await page.waitForFunction(async()=>{const registration=await navigator.serviceWorker.getRegistration();return !!registration?.active&&!!navigator.serviceWorker.controller;},{},{timeout:45000});
 const oldCache=await page.evaluate(async()=>{const keys=await caches.keys();return keys.find(key=>key.startsWith('joenotes-offline-'));});expect(oldCache).toBeTruthy();
 const other=await context.newPage();await other.goto(origin);await expect(other.locator('.tiptap')).toContainText('This sentence survives');await other.evaluate(()=>{window.updateProbe='kept';});
 next=true;await page.evaluate(async()=>{const registration=await navigator.serviceWorker.getRegistration();await registration.update();});
 await expect(page.getByRole('button',{name:'Update OrbitNotes',exact:true})).toBeVisible({timeout:45000});
 // An explicit update request must still leave an active stroke and unsaved window alone.
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('joenotes-writing-activity',{detail:{active:true}})));
 await page.getByRole('button',{name:'Update OrbitNotes',exact:true}).click();await expect(page.getByRole('complementary',{name:'OrbitNotes update'})).toContainText('Finish writing');
 await expect(page.locator('.tiptap')).toContainText('This sentence survives');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('joenotes-writing-activity',{detail:{active:false}})));
 await Promise.all([page.waitForEvent('load'),page.getByRole('button',{name:'Update OrbitNotes',exact:true}).click()]);
 await expect(page.locator('.tiptap')).toContainText('This sentence survives a service worker update.');
 expect(await other.evaluate(()=>window.updateProbe)).toBe('kept');await expect(other.locator('.tiptap')).toContainText('This sentence survives');
 await expect(other.getByRole('button',{name:'Update OrbitNotes',exact:true})).toBeVisible();await Promise.all([other.waitForEvent('load'),other.getByRole('button',{name:'Update OrbitNotes',exact:true}).click()]);await expect(other.locator('.tiptap')).toContainText('This sentence survives');
 await page.waitForFunction(async()=>{const keys=await caches.keys();return keys.includes('joenotes-offline-v21-update-successor');});
 // Isolate offline asset behavior from the deliberately network-only app authorization API.
 await page.route('**/api/access',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,authorized:true})}));
 await context.setOffline(true);await page.reload();await expect(page.locator('.tiptap')).toContainText('This sentence survives a service worker update.');
 expect(errors).toEqual([]);console.log(JSON.stringify({passed:true,checks:['visible update action while an old writing window stays open','active stroke blocks reload','durable notes survive activation and reload','other writing window stays open and can update afterward','offline assets use active build after cache rotation with client auth stub'],rendererErrors:errors}));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
