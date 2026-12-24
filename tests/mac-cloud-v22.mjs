import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const decodeSave=(data)=>{const raw=gunzipSync(Buffer.from(data.p_payload,'base64'));expect(raw.length).toBe(data.p_raw_bytes);expect(createHash('sha256').update(raw).digest('hex')).toBe(data.p_content_hash);return JSON.parse(raw.toString('utf8'));};
const encodeRead=(row)=>{const raw=Buffer.from(JSON.stringify(row.vault));return {encoding:'gzip-base64',payload:gzipSync(raw).toString('base64'),raw_bytes:raw.length,content_hash:createHash('sha256').update(raw).digest('hex'),revision:row.revision};};
import {_electron,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
export const cloudVerificationVault=title=>({version:1,folders:[],activeNoteId:'cloud-scroll-test',notes:[{id:'cloud-scroll-test',title,folderId:null,createdAt:1700000000000,updatedAt:1700000000000,content:{type:'doc',content:Array.from({length:36},(_,i)=>({type:'paragraph',content:[{type:'text',text:`Writing line ${i+1}`}]}))}}]});
/** Only mock account endpoints are used; this never signs in to a real account. */
export async function verifyCloudAndScroll(page){
 const errors=[],writes=[],checks=[];page.on('pageerror',error=>errors.push(error.message));
 const id='c5d22681-cd8a-47df-a213-5224e950af76',user={id,email:'writer@example.test',aud:'authenticated',role:'authenticated',created_at:'2026-10-21T12:00:00Z'};
 const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url'),token=`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.verification`;
 let row={revision:7,vault:cloudVerificationVault('Your cloud notes')};
 await page.route('https://miuxnkkagjoxsojntigl.supabase.co/**',async route=>{
  const pathname=new URL(route.request().url()).pathname,headers={'access-control-allow-origin':'*','content-type':'application/json','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:200,headers});
  if(pathname==='/auth/v1/token')return route.fulfill({status:200,headers,body:JSON.stringify({access_token:token,refresh_token:'test-refresh',expires_in:3600,token_type:'bearer',user})});
  if(pathname==='/auth/v1/user')return route.fulfill({status:200,headers,body:JSON.stringify(user)});
  if(pathname==='/rest/v1/rpc/joenotes_workspace_metadata')return route.fulfill({status:200,headers,body:JSON.stringify({revision:row.revision})});
  if(pathname==='/rest/v1/rpc/load_joenotes_workspace'){const data=route.request().postDataJSON();if('p_payload' in data)data.p_vault=decodeSave(data);expect(data.p_expected_user_id).toBe(id);return route.fulfill({status:200,headers,body:JSON.stringify(row.revision>data.p_min_revision?encodeRead(row):null)});}
  if(pathname==='/rest/v1/rpc/save_joenotes_workspace_compressed'){const data=route.request().postDataJSON();if('p_payload' in data)data.p_vault=decodeSave(data);expect(data.p_expected_user_id).toBe(id);writes.push(data.p_vault);row={revision:row.revision+1,vault:data.p_vault};return route.fulfill({status:200,headers,body:JSON.stringify(row.revision)});}
  return route.fulfill({status:404,headers,body:'{}'});
 });
 await expect(page.getByRole('button',{name:'Workspace settings',exact:true})).toBeVisible();
 await page.evaluate(()=>localStorage.setItem('joenotes.supabase.public-config.v1',JSON.stringify({url:'https://miuxnkkagjoxsojntigl.supabase.co',publishableKey:'sb_publishable_verification'})));
 await page.reload();await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Local before login');
 await page.getByRole('button',{name:'Workspace settings',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Password',{exact:true}).fill('test-password-only');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.getByText('Synced to Supabase',{exact:true}).first()).toBeVisible();await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Your cloud notes');await expect(page.getByText('Choose a workspace to start syncing',{exact:true})).toHaveCount(0);expect(writes).toHaveLength(0);checks.push('sign-in automatically opens account cloud notes without uploading prior local workspace');
 await page.getByRole('button',{name:'Close dialog',exact:true}).click();
 const recovered=await page.evaluate(()=>new Promise((resolve,reject)=>{const request=indexedDB.open('joenotes-workspace-backups',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,get=db.transaction('backups').objectStore('backups').getAll();get.onsuccess=()=>{resolve(get.result.some(copy=>copy.vault.notes.some(note=>note.title==='Local before login')));db.close();};};}));expect(recovered).toBe(true);checks.push('previous local workspace remains in recovery copies');
 await page.locator('.writing-pane').evaluate(el=>{el.scrollTop=el.scrollHeight;});const fraction=await page.locator('.note-editor p').last().evaluate(el=>{const pane=el.closest('.writing-pane').getBoundingClientRect();return(el.getBoundingClientRect().bottom-pane.top)/pane.height;});expect(fraction).toBeGreaterThan(.25);expect(fraction).toBeLessThan(.68);await expect(page.locator('.note-editor p')).toHaveCount(36);checks.push('last typed line scrolls into middle without saved blank paragraphs');
 await page.reload();await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Your cloud notes');await expect(page.locator('.topbar').getByText('Synced to Supabase',{exact:true})).toBeVisible();expect(writes).toHaveLength(0);checks.push('restored account session opens cloud workspace after reload');expect(errors).toEqual([]);
 return{checks,rendererErrors:errors};
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'joenotes-mac-v22-'));await fs.writeFile(path.join(directory,'vault.json'),JSON.stringify(cloudVerificationVault('Local before login')));
 const app=await _electron.launch({executablePath:process.env.JOENOTES_TEST_EXECUTABLE||path.join(os.homedir(),'.cache/joenotes-build/OrbitNotes.app/Contents/MacOS/OrbitNotes'),env:{...process.env,JOENOTES_TEST_DATA_DIR:directory}});
 try{const page=await app.firstWindow();const result=await verifyCloudAndScroll(page);const version=await app.evaluate(({app})=>app.getVersion());expect(version).toBe('1.22.0');const saved=JSON.parse(await fs.readFile(path.join(directory,'vault.json'),'utf8'));expect(saved.notes[0].title).toBe('Your cloud notes');await fs.mkdir('verification',{recursive:true});await page.screenshot({path:'verification/native-mac-1.22.png'});const report={passed:true,version,...result,testDirectory:directory};await fs.writeFile('verification/native-mac-1.22.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}finally{await app.close();}
}
