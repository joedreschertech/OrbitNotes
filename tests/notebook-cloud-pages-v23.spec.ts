import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const decodeSave=(data:any)=>{const raw=gunzipSync(Buffer.from(data.p_payload,'base64'));expect(raw.length).toBe(data.p_raw_bytes);expect(createHash('sha256').update(raw).digest('hex')).toBe(data.p_content_hash);return JSON.parse(raw.toString('utf8'));};
const encodeRead=(row:any)=>{const raw=Buffer.from(JSON.stringify(row.vault));return {encoding:'gzip-base64',payload:gzipSync(raw).toString('base64'),raw_bytes:raw.length,content_hash:createHash('sha256').update(raw).digest('hex'),revision:row.revision};};
import {expect,test,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
import {createPage} from '../src/handwriting/model';
async function stored(page:Page){return page.evaluate(()=>new Promise<Vault>((resolve,reject)=>{const request=indexedDB.open('joenotes-vault',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,get=db.transaction('vault').objectStore('vault').get('current');get.onsuccess=()=>{resolve(get.result);db.close();};get.onerror=()=>reject(get.error);};}));}
test('cloud snapshots retain handwriting on every unvisited page through save and session reload',async({page})=>{
 const empty={version:1 as const,folders:[],notes:[],activeNoteId:null};
 const local=createNotebookNote(empty,'Before account',null,'guest-book',1),remote=createNotebookNote(empty,'Complete cloud notebook',null,'complete-cloud-book',1);
 remote.notes[0].notebook!.pages=Array.from({length:4},(_,i)=>({...createPage('blank'),id:`cloud-page-${i}`,strokes:[{id:`cloud-ink-${i}`,tool:'pen' as const,penStyle:'ballpoint' as const,color:'#ff0000',width:6,opacity:1,points:[{x:150,y:200,pressure:.5,time:1},{x:400,y:240,pressure:.5,time:2}]}]}));
 const user={id:'c5d22681-cd8a-47df-a213-5224e950af76',email:'writer@example.test',aud:'authenticated',role:'authenticated',created_at:'2026-10-21T12:00:00Z'};
 const encoded=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64url'),token=`${encoded({alg:'HS256',typ:'JWT'})}.${encoded({sub:user.id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test-signature`;
 let row={revision:9,vault:remote};const writes:Vault[]=[];
 await page.addInitScript(vault=>{if(!sessionStorage.getItem('cloud-pages-seeded')){sessionStorage.setItem('cloud-pages-seeded','1');localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));}localStorage.setItem('joenotes.supabase.public-config.v1',JSON.stringify({url:'https://cloud-pages-test.supabase.co',publishableKey:'sb_publishable_test'}));},local);
 await page.route('https://cloud-pages-test.supabase.co/**',async route=>{
  const path=new URL(route.request().url()).pathname,headers={'access-control-allow-origin':'*','content-type':'application/json','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:200,headers});
  if(path==='/auth/v1/token')return route.fulfill({status:200,headers,body:JSON.stringify({access_token:token,refresh_token:'test-refresh',token_type:'bearer',expires_in:3600,user})});
  if(path==='/auth/v1/user')return route.fulfill({status:200,headers,body:JSON.stringify(user)});
  if(path==='/rest/v1/rpc/joenotes_workspace_metadata')return route.fulfill({status:200,headers,body:JSON.stringify({revision:row.revision})});
  if(path==='/rest/v1/rpc/load_joenotes_workspace'){const data=route.request().postDataJSON();if('p_payload' in data)data.p_vault=decodeSave(data);expect(data.p_expected_user_id).toBe(user.id);return route.fulfill({status:200,headers,body:JSON.stringify(row.revision>data.p_min_revision?encodeRead(row):null)});}
  if(path==='/rest/v1/rpc/save_joenotes_workspace_compressed'){const data=route.request().postDataJSON();if('p_payload' in data)data.p_vault=decodeSave(data);expect(data.p_expected_user_id).toBe(user.id);expect(data.p_expected_revision).toBe(row.revision);writes.push(data.p_vault);row={revision:row.revision+1,vault:data.p_vault};return route.fulfill({status:200,headers,body:JSON.stringify(row.revision)});}
  return route.fulfill({status:404,headers,body:'{}'});
 });
 await page.goto('/');await page.getByRole('button',{name:'Workspace settings',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Password',{exact:true}).fill('test-password-only');await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page.getByText('Synced to Supabase',{exact:true}).first()).toBeVisible();await page.getByRole('button',{name:'Close dialog',exact:true}).click();
 expect((await stored(page)).notes[0].notebook!.pages.map(p=>p.strokes.length)).toEqual([1,1,1,1]);
 const canvas=page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first();await expect(canvas).toBeVisible();await canvas.evaluate(element=>{const rect=element.getBoundingClientRect();element.setPointerCapture=()=>{};element.hasPointerCapture=()=>false;for(const[type,x,y]of[['pointerdown',200,350],['pointermove',250,370],['pointerup',300,350]] as const)element.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:557,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.left+x*rect.width/816,clientY:rect.top+y*rect.height/1344}));});
 await page.getByRole('button',{name:'Workspace settings',exact:true}).click();await page.getByRole('button',{name:'Sync now',exact:true}).click();await expect.poll(()=>writes.length).toBe(1);expect(row.vault.notes[0].notebook!.pages.map(p=>p.strokes.length)).toEqual([2,1,1,1]);
 await page.reload();await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Complete cloud notebook');await expect.poll(async()=>(await stored(page)).notes[0].notebook!.pages.map(p=>p.strokes.length)).toEqual([2,1,1,1]);expect(writes).toHaveLength(1);
});
