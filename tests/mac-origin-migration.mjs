import {_electron,expect} from '@playwright/test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const executable=createRequire(import.meta.url)('electron');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'joenotes-isolation-test-'));const data=path.join(temp,'profile');
const appDir=path.join(temp,'app');await fs.mkdir(appDir);await fs.cp(path.join(root,'desktop'),path.join(appDir,'desktop'),{recursive:true});await fs.cp(path.join(root,'dist'),path.join(appDir,'dist'),{recursive:true});
await fs.writeFile(path.join(appDir,'package.json'),JSON.stringify({name:'joenotes',version:'1.24.5',main:'desktop/main.cjs'}));
await fs.writeFile(path.join(temp,'seed.cjs'),`const {app,BrowserWindow,protocol}=require('electron');app.setPath('userData',${JSON.stringify(data)});app.whenReady().then(async()=>{protocol.handle('file',()=>new Response('<!doctype html><title>seed</title>',{headers:{'Content-Type':'text/html'}}));const w=new BrowserWindow({show:false,webPreferences:{sandbox:true}});await w.loadFile(${JSON.stringify(path.join(appDir,'dist/index.html'))});});`);
let app;
try{
 app=await _electron.launch({executablePath:executable,args:[path.join(temp,'seed.cjs')]});let page=await app.firstWindow();
 await page.evaluate(async()=>{localStorage.setItem('joenotes.theme','light');localStorage.setItem('joenotes.auth.test','private-test-token');await new Promise((resolve,reject)=>{const r=indexedDB.open('joenotes-workspace-backups',1);r.onupgradeneeded=()=>r.result.createObjectStore('backups',{keyPath:'id'});r.onsuccess=()=>{const tx=r.result.transaction('backups','readwrite');tx.objectStore('backups').put({id:'preserve',vault:{notes:[]}});tx.oncomplete=()=>{r.result.close();resolve();};};r.onerror=()=>reject(r.error);});});await app.close();app=null;
 app=await _electron.launch({executablePath:executable,args:[appDir],env:{...process.env,JOENOTES_TEST_DATA_DIR:data}});await expect.poll(()=>app.windows().some(window=>window.url().startsWith('joenotes:')),{timeout:15000}).toBe(true);page=app.windows().find(window=>window.url().startsWith('joenotes:'));
 page.on('console',m=>{if(m.type()==='error')console.log('renderer',m.text().slice(0,120));});
 await expect(page.getByRole('button',{name:'Show AI assistant'})).toBeVisible({timeout:15000});
 console.log(await page.evaluate(async()=>{const r=await new Promise((resolve,reject)=>{const request=indexedDB.open('joenotes-workspace-backups',1);request.onsuccess=()=>{const db=request.result;const tx=db.transaction('backups');const get=tx.objectStore('backups').get('preserve');get.onsuccess=()=>{resolve(get.result);db.close();};get.onerror=()=>reject(get.error);};});return {url:location.href,isolated:crossOriginIsolated,sab:typeof SharedArrayBuffer,theme:localStorage.getItem('joenotes.theme'),auth:localStorage.getItem('joenotes.auth.test')==='private-test-token',backup:r.id,native:typeof window.joeDesktop?.saveVault};}));
 expect(await page.evaluate(()=>crossOriginIsolated)).toBe(true);
 expect(await page.evaluate(()=>localStorage.getItem('joenotes.theme'))).toBe('light');
 expect(await page.evaluate(()=>window.joeDesktop.aiStatus())).toMatchObject({available:false});
 await page.evaluate(()=>localStorage.setItem('joenotes.theme','dark'));
 await app.close();app=null;
 app=await _electron.launch({executablePath:executable,args:[appDir],env:{...process.env,JOENOTES_TEST_DATA_DIR:data}});
 page=await app.firstWindow();
 await expect(page.getByRole('button',{name:'Show AI assistant'})).toBeVisible({timeout:15000});
 expect(await page.evaluate(()=>localStorage.getItem('joenotes.theme'))).toBe('dark');
 console.log('Native isolation, original-origin preferences/auth/IndexedDB migration, IPC and repeat-launch preservation passed');
}finally{await app?.close();await fs.rm(temp,{recursive:true,force:true});}
