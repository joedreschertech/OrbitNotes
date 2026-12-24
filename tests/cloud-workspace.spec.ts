import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const decodeSave=(data:any)=>{const raw=gunzipSync(Buffer.from(data.p_payload,'base64'));expect(raw.length).toBe(data.p_raw_bytes);expect(createHash('sha256').update(raw).digest('hex')).toBe(data.p_content_hash);return JSON.parse(raw.toString('utf8'));};
const encodeRead=(row:any)=>{const raw=Buffer.from(JSON.stringify(row.vault));return {encoding:'gzip-base64',payload:gzipSync(raw).toString('base64'),raw_bytes:raw.length,content_hash:createHash('sha256').update(raw).digest('hex'),revision:row.revision};};
import {test,expect,type Page} from '@playwright/test';
import {createNotebookNote,type Vault} from '../src/vault';
import {seed} from '../src/seed';
type CloudRow={vault:Vault;revision:number};
const userId='c5d22681-cd8a-47df-a213-5224e950af76';
const original=()=>createNotebookNote({version:1,folders:[],notes:[],activeNoteId:null},'Cloud handwriting',null,'cloud-book',1700000000000);
const token=(id=userId)=>{const encode=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64url');return `${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test-signature`;};

async function setup(page:Page){
 const local=original();let row:CloudRow|null=null,conflict=false,activeUser=userId,loadFailure=false,loadHold:Promise<void>|undefined,saveTimeout=false;const writes:Vault[]=[],reads:{kind:'metadata'|'vault';revision?:number}[]=[];let activeReads=0,maxActiveReads=0;
 await page.addInitScript(vault=>{localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));localStorage.setItem('joenotes.supabase.public-config.v1',JSON.stringify({url:'https://cloud-test.supabase.co',publishableKey:'sb_publishable_test'}));},local);
 await page.route('https://cloud-test.supabase.co/**',async route=>{
  const url=new URL(route.request().url()),headers={'access-control-allow-origin':'*','content-type':'application/json'};
  if(route.request().method()==='OPTIONS'){await route.fulfill({status:200,headers:{...headers,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,OPTIONS'}});return;}
  if(url.pathname==='/auth/v1/token'){await route.fulfill({status:200,headers,body:JSON.stringify({access_token:token(activeUser),refresh_token:'test-refresh',token_type:'bearer',expires_in:3600,user:{id:activeUser,email:'writer@example.test',aud:'authenticated',role:'authenticated',created_at:'2026-10-21T12:00:00Z'}})});return;}
  if(url.pathname==='/auth/v1/logout'){await route.fulfill({status:204,headers});return;}
  if(url.pathname==='/rest/v1/rpc/joenotes_workspace_metadata'||url.pathname==='/rest/v1/rpc/load_joenotes_workspace'){
   const isMetadata=url.pathname==='/rest/v1/rpc/joenotes_workspace_metadata',data=url.pathname.includes('/rpc/')?route.request().postDataJSON():null;
   const requestedRow=row,minRevision=data?.p_min_revision??Number(url.searchParams.get('revision')?.replace('gt.','')??-1);
   reads.push({kind:isMetadata?'metadata':'vault',revision:minRevision});activeReads++;maxActiveReads=Math.max(maxActiveReads,activeReads);
   try{await loadHold;if(loadFailure){await route.fulfill({status:503,headers,body:JSON.stringify({message:'Cloud temporarily unavailable'})});return;}
    if(data&&data.p_expected_user_id!==activeUser){await route.fulfill({status:403,headers,body:JSON.stringify({code:'42501',message:'Workspace account changed'})});return;}
    const result=requestedRow&&requestedRow.revision>minRevision?(isMetadata?{revision:requestedRow.revision}:encodeRead(requestedRow)):null;
    await route.fulfill({status:200,headers,body:JSON.stringify(result)});
   }finally{activeReads--;}
   return;
  }
  if(url.pathname==='/rest/v1/rpc/save_joenotes_workspace_compressed'){
   const data=route.request().postDataJSON();data.p_vault=decodeSave(data);
   if(saveTimeout){saveTimeout=false;await route.fulfill({status:500,headers,body:JSON.stringify({code:'57014',message:'canceling statement due to statement timeout'})});return;}
   if(data.p_expected_user_id!==activeUser){await route.fulfill({status:403,headers,body:JSON.stringify({code:'42501',message:'Workspace account changed. Sign in again before saving.'})});return;}
   if(conflict||data.p_expected_revision!==(row?.revision||0)){await route.fulfill({status:409,headers,body:JSON.stringify({code:'40001',message:'workspace_revision_conflict'})});return;}
   row={vault:data.p_vault,revision:(row?.revision||0)+1};writes.push(data.p_vault);await route.fulfill({status:200,headers,body:JSON.stringify(row.revision)});return;
  }
  await route.fulfill({status:404,headers,body:'{}'});
 });
 await page.goto('/');await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Cloud handwriting');
 return {local,writes,reads,get maxActiveReads(){return maxActiveReads;},get row(){return row;},set row(next:CloudRow|null){row=next;},set conflict(value:boolean){conflict=value;},switchAccount(id:string,next:CloudRow|null){activeUser=id;row=next;},set loadFailure(value:boolean){loadFailure=value;},set loadHold(value:Promise<void>|undefined){loadHold=value;},set saveTimeout(value:boolean){saveTimeout=value;}};
}
async function signIn(page:Page,wait=true){
 if(!await page.getByRole('region',{name:'Supabase sync',exact:true}).isVisible())await page.getByRole('button',{name:'Workspace settings',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill('writer@example.test');await page.getByLabel('Password',{exact:true}).fill('test-password-123');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 if(wait)await expect(page.getByText('Synced to Supabase',{exact:true}).first()).toBeVisible();
}
async function closeSettings(page:Page){await page.getByRole('button',{name:'Close dialog',exact:true}).click();}
async function draw(page:Page){
 const canvas=page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first();await expect(canvas).toBeVisible();
 await canvas.evaluate(element=>{const rect=element.getBoundingClientRect();element.setPointerCapture=()=>{};element.hasPointerCapture=()=>false;element.releasePointerCapture=()=>{};for(const [type,x,y] of [['pointerdown',180,240],['pointermove',270,260],['pointerup',330,245]] as const)element.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:19,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.x+x*rect.width/816,clientY:rect.y+y*rect.height/1344}));});
}
async function stored(page:Page){return page.evaluate(()=>new Promise<Vault>((resolve,reject)=>{const open=indexedDB.open('joenotes-vault',1);open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,read=db.transaction('vault').objectStore('vault').get('current');read.onsuccess=()=>{resolve(read.result);db.close();};read.onerror=()=>reject(read.error);};}));}

test('sign-in automatically initializes its first workspace, saves editable ink, and reloads',async({page})=>{
 const cloud=await setup(page);await signIn(page);await expect.poll(()=>cloud.writes.length).toBe(1);await expect(page.getByText('Choose a workspace to start syncing',{exact:true})).toHaveCount(0);
 await closeSettings(page);await draw(page);
 await expect.poll(()=>cloud.row?.vault.notes[0].notebook?.pages[0].strokes.length,{timeout:15000}).toBe(1);expect(cloud.row!.revision).toBe(2);
 const ink=cloud.row!.vault.notes[0].notebook!.pages[0].strokes;
 await page.reload();await expect(page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first()).toBeVisible();await expect.poll(async()=>(await stored(page)).notes[0].notebook?.pages[0].strokes).toEqual(ink);
 const savedCount=cloud.writes.length;await page.waitForTimeout(1500);expect(cloud.writes).toHaveLength(savedCount);
});
test('inserted images and worksheet pages survive the cloud save path and reload',async({page})=>{
 const cloud=await setup(page);await signIn(page);await expect.poll(()=>cloud.writes.length).toBe(1);await closeSettings(page);
 const frame=page.frameLocator('iframe.notebook-frame');
 for(const mode of ['Add to this page','Create new pages']){
  await frame.getByRole('button',{name:'Insert',exact:true}).click();const chosen=page.waitForEvent('filechooser');await frame.getByRole('button',{name:mode,exact:true}).click();
  await(await chosen).setFiles({name:'worksheet.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="320"><rect width="240" height="320" fill="white"/><path d="M20 80H220M20 160H220" stroke="blue" stroke-width="4"/></svg>')});
  await expect(frame.getByRole('button',{name:'Insert',exact:true})).toBeEnabled();
 }
 await expect.poll(()=>cloud.row?.vault.notes[0].notebook?.pages.length,{timeout:15000}).toBe(2);
 const synced=cloud.row!.vault.notes[0].notebook!;expect(synced.pages[0].images).toHaveLength(1);expect(synced.pages[0].images![0].src).toMatch(/^data:image\/png;base64,/);expect(synced.pages[1].background).toMatch(/^data:image\/png;base64,/);
 await page.reload();await expect(frame.getByTestId('ink-canvas').first()).toBeVisible();const local=(await stored(page)).notes[0].notebook!;expect(local.pages[0].images).toEqual(synced.pages[0].images);expect(local.pages[1].background).toBe(synced.pages[1].background);
});
test('revision conflict keeps local ink and stops automatic retries',async({page})=>{
 const cloud=await setup(page);await signIn(page);await expect.poll(()=>cloud.writes.length).toBe(1);await closeSettings(page);
 cloud.conflict=true;await draw(page);await expect(page.locator('.topbar').getByText('Cloud conflict · local notes kept',{exact:true})).toBeVisible({timeout:15000});await expect.poll(async()=>(await stored(page)).notes[0].notebook?.pages[0].strokes.length).toBe(1);expect(cloud.writes).toHaveLength(1);
 await page.getByRole('button',{name:'Workspace settings',exact:true}).click();await expect(page.getByRole('alert')).toContainText('changed on another device');await expect(page.getByRole('button',{name:'Open cloud workspace',exact:true})).toBeVisible();
});
test('offline handwriting remains local and syncs on reconnect',async({page,context})=>{
 const cloud=await setup(page);await signIn(page);await expect.poll(()=>cloud.writes.length).toBe(1);await closeSettings(page);
 await context.setOffline(true);await draw(page);await expect.poll(async()=>(await stored(page)).notes[0].notebook?.pages[0].strokes.length).toBe(1);await expect(page.locator('.topbar').getByText('Offline · saved locally',{exact:true})).toBeVisible();expect(cloud.writes).toHaveLength(1);
 await context.setOffline(false);await expect.poll(()=>cloud.row?.vault.notes[0].notebook?.pages[0].strokes.length,{timeout:15000}).toBe(1);
});
test('Sync now retries a timed-out save with every local ink stroke intact',async({page})=>{
 const cloud=await setup(page);await signIn(page);await closeSettings(page);cloud.saveTimeout=true;
 await draw(page);await expect.poll(async()=>(await stored(page)).notes[0].notebook?.pages[0].strokes.length).toBe(1);
 await page.getByRole('button',{name:'Workspace settings',exact:true}).click();await page.getByRole('button',{name:'Sync now',exact:true}).click();
 await expect(page.getByRole('alert').filter({hasText:'safe locally'})).toBeVisible();expect(cloud.row!.vault.notes[0].notebook!.pages[0].strokes).toHaveLength(0);
 await page.getByRole('button',{name:'Sync now',exact:true}).click();await expect.poll(()=>cloud.row?.vault.notes[0].notebook?.pages[0].strokes.length).toBe(1);
 await expect(page.getByText('Synced to Supabase',{exact:true}).first()).toBeVisible();await expect(page.getByRole('alert').filter({hasText:'safe locally'})).toHaveCount(0);
 expect((await stored(page)).notes[0].notebook!.pages[0].strokes).toEqual(cloud.row!.vault.notes[0].notebook!.pages[0].strokes);
});
test('sign-in automatically opens existing cloud notes and saves the previous local workspace as recovery',async({page})=>{
 const cloud=await setup(page);cloud.row={vault:{...cloud.local,notes:cloud.local.notes.map(note=>({...note,title:'From another device'}))},revision:5};await signIn(page);
 await expect(page.getByText('Choose a workspace to start syncing',{exact:true})).toHaveCount(0);await closeSettings(page);await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('From another device');expect(cloud.writes).toHaveLength(0);
 const copies=await page.evaluate(()=>new Promise<any[]>((resolve,reject)=>{const request=indexedDB.open('joenotes-workspace-backups',1);request.onsuccess=()=>{const db=request.result,read=db.transaction('backups').objectStore('backups').getAll();read.onsuccess=()=>{resolve(read.result);db.close();};read.onerror=()=>reject(read.error);};request.onerror=()=>reject(request.error);}));
 expect(copies.some(copy=>copy.vault.notes[0].title==='Cloud handwriting')).toBe(true);
});

test('a fresh device opens existing cloud notebooks without offering a starter upload',async({page})=>{
 const cloud=await setup(page);cloud.row={vault:cloud.local,revision:3};
 await page.evaluate(async starter=>{localStorage.removeItem('joenotes.vault.v1');await new Promise<void>((resolve,reject)=>{const request=indexedDB.open('joenotes-vault',1);request.onsuccess=()=>{const db=request.result,tx=db.transaction('vault','readwrite');tx.objectStore('vault').put(starter,'current');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};});},seed);
 await page.reload();await page.getByRole('button',{name:'Workspace settings',exact:true}).click();
 await page.getByLabel('Email',{exact:true}).fill('writer@example.test');await page.getByLabel('Password',{exact:true}).fill('test-password-123');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.getByText('Synced to Supabase',{exact:true}).first()).toBeVisible();await closeSettings(page);
 await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Cloud handwriting');expect(cloud.writes).toHaveLength(0);
});


test('failed recovery copy keeps the current notebook and prevents replacement',async({page})=>{
 const cloud=await setup(page);cloud.row={vault:{...cloud.local,notes:cloud.local.notes.map(note=>({...note,title:'Cloud replacement'}))},revision:5};
 await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,key){const request=put.call(this,value,key);if(this.name==='backups')this.transaction.abort();return request;};});
 await signIn(page,false);
 await expect(page.getByRole('alert').first()).toContainText('recovery copy could not be saved');
 expect((await stored(page)).notes[0].title).toBe('Cloud handwriting');expect(cloud.writes).toHaveLength(0);
});

test('cloud replacement is acknowledged only after the local database commits',async({page})=>{
 const cloud=await setup(page);cloud.row={vault:{...cloud.local,notes:cloud.local.notes.map(note=>({...note,title:'Uncommitted cloud notebook'}))},revision:5};
 const rejectCloudCommit=()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,key){const request=put.call(this,value,key);if(this.name==='vault'&&value?.notes?.some((note:{title:string})=>note.title==='Uncommitted cloud notebook'))this.transaction.abort();return request;};};
 await page.evaluate(rejectCloudCommit);await page.addInitScript(rejectCloudCommit);
 await signIn(page,false);
 await expect(page.getByRole('alert').first()).toBeVisible();
 await expect(page.getByRole('button',{name:'Notebook title',exact:true,includeHidden:true})).toHaveText('Cloud handwriting');
 expect((await stored(page)).notes[0].title).toBe('Cloud handwriting');
 expect(await page.evaluate(id=>localStorage.getItem(`joenotes.cloud-binding.cloud-test.supabase.co.${id}`),userId)).toBeNull();
 await expect(page.getByText('Choose a workspace to start syncing',{exact:true})).toHaveCount(0);
 expect(cloud.writes).toHaveLength(0);
 await page.reload();await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Cloud handwriting');
 expect((await stored(page)).notes[0].title).toBe('Cloud handwriting');
});

test('account change during durable cloud replacement restores the former local workspace',async({page})=>{
 const cloud=await setup(page);cloud.row={vault:{...cloud.local,notes:cloud.local.notes.map(note=>({...note,title:'Former account cloud notebook'}))},revision:5};
 await page.evaluate(()=>{
  const put=IDBObjectStore.prototype.put,complete=Object.getOwnPropertyDescriptor(IDBTransaction.prototype,'oncomplete')!;
  Object.defineProperty(IDBTransaction.prototype,'oncomplete',{...complete,set(handler){complete.set!.call(this,handler?function(this:IDBTransaction,event:Event){const transaction=this as IDBTransaction&{formerAccount?:boolean};if(transaction.formerAccount)setTimeout(()=>handler.call(this,event),200);else handler.call(this,event);}:handler);}});
  IDBObjectStore.prototype.put=function(value,key){const request=put.call(this,value,key);if(this.name==='vault'&&value?.notes?.some((note:{title:string})=>note.title==='Former account cloud notebook')){
   (this.transaction as IDBTransaction&{formerAccount?:boolean}).formerAccount=true;
   const channel=new BroadcastChannel('joenotes.auth.cloud-test.supabase.co');channel.postMessage({event:'SIGNED_OUT',session:null});setTimeout(()=>channel.close(),50);
  }return request;};
 });
 await signIn(page,false);
 await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();
 await expect.poll(async()=>(await stored(page)).notes[0].title).toBe('Cloud handwriting');
 await expect(page.getByRole('button',{name:'Notebook title',exact:true,includeHidden:true})).toHaveText('Cloud handwriting');
 expect((await stored(page)).notes[0].title).toBe('Cloud handwriting');
 expect(await page.evaluate(id=>localStorage.getItem(`joenotes.cloud-binding.cloud-test.supabase.co.${id}`),userId)).toBeNull();expect(cloud.writes).toHaveLength(0);
});


test('handwriting waits ten idle seconds and background refresh cannot upload mid-sentence',async({page})=>{
 await page.clock.install();
 const cloud=await setup(page);await signIn(page);await expect.poll(()=>cloud.writes.length).toBe(1);await closeSettings(page);await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));
 await draw(page);await page.clock.runFor(9000);expect(cloud.writes).toHaveLength(1);
 await draw(page);await page.clock.runFor(6000);expect(cloud.writes).toHaveLength(1);
 await page.clock.runFor(3999);expect(cloud.writes).toHaveLength(1);
 await page.clock.runFor(1);await expect.poll(()=>cloud.writes.length).toBe(2);
 expect(cloud.row?.vault.notes[0].notebook?.pages[0].strokes.length).toBe(2);
});

test('a held Pencil pauses both local serialization and cloud sync until ten seconds after release',async({page})=>{
 await page.clock.install();const cloud=await setup(page);await signIn(page);await expect.poll(()=>cloud.writes.length).toBe(1);await closeSettings(page);await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));
 await draw(page);await page.clock.runFor(9000);
 const canvas=page.frameLocator('iframe.notebook-frame').getByTestId('ink-canvas').first();
 const pointer=async(type:'pointerdown'|'pointerup')=>canvas.evaluate((element,type)=>{const rect=element.getBoundingClientRect();element.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:99,pointerType:'pen',button:0,buttons:type==='pointerup'?0:1,pressure:.5,clientX:rect.x+220*rect.width/816,clientY:rect.y+320*rect.height/1344}));},type);
 await pointer('pointerdown');await page.clock.fastForward(20000);expect(cloud.writes).toHaveLength(1);
 await pointer('pointerup');await page.clock.runFor(9999);expect(cloud.writes).toHaveLength(1);await page.clock.runFor(1);await expect.poll(()=>cloud.writes.length).toBe(2);
 expect(cloud.row?.vault.notes[0].notebook?.pages[0].strokes.length).toBe(2);
});

test('restoring a signed-in session automatically opens a newer cloud workspace',async({page})=>{
 const cloud=await setup(page);await signIn(page);await closeSettings(page);
 cloud.row={vault:{...cloud.local,notes:cloud.local.notes.map(note=>({...note,title:'Newer account cloud'}))},revision:2};
 await page.reload();await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Newer account cloud');expect(cloud.writes).toHaveLength(1);
});

test('switching accounts opens that account cloud without uploading the previous account notes',async({page})=>{
 const cloud=await setup(page);await signIn(page);await page.getByRole('button',{name:'Sign out · keep local copy',exact:true}).click();await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();
 const other='d5d22681-cd8a-47df-a213-5224e950af76';
 cloud.switchAccount(other,{vault:{...cloud.local,notes:cloud.local.notes.map(note=>({...note,id:'other-account-book',title:'Other account cloud'})),activeNoteId:'other-account-book'},revision:6});
 await signIn(page);await closeSettings(page);await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Other account cloud');expect(cloud.writes).toHaveLength(1);expect(cloud.row!.revision).toBe(6);
});

test('an empty second account starts empty and preserves the former notes in recovery',async({page})=>{
 const cloud=await setup(page);await signIn(page);await page.getByRole('button',{name:'Sign out · keep local copy',exact:true}).click();await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();
 cloud.switchAccount('d5d22681-cd8a-47df-a213-5224e950af76',null);await signIn(page);await expect.poll(()=>cloud.writes.length).toBe(2);expect(cloud.row!.vault.notes).toHaveLength(0);expect((await stored(page)).notes).toHaveLength(0);
 const copies=await page.evaluate(()=>new Promise<any[]>((resolve,reject)=>{const request=indexedDB.open('joenotes-workspace-backups',1);request.onsuccess=()=>{const db=request.result,read=db.transaction('backups').objectStore('backups').getAll();read.onsuccess=()=>{resolve(read.result);db.close();};read.onerror=()=>reject(read.error);};request.onerror=()=>reject(request.error);}));expect(copies.some(copy=>copy.vault.notes[0]?.title==='Cloud handwriting')).toBe(true);
});

test('legacy other-account bindings cannot seed a new empty account with former notes',async({page})=>{
 const cloud=await setup(page);cloud.switchAccount('d5d22681-cd8a-47df-a213-5224e950af76',null);
 await page.evaluate(id=>localStorage.setItem(`joenotes.cloud-binding.cloud-test.supabase.co.${id}`,JSON.stringify({revision:3,digest:'a'.repeat(64)})),userId);
 await signIn(page);await expect.poll(()=>cloud.writes.length).toBe(1);expect(cloud.row!.vault.notes).toHaveLength(0);expect((await stored(page)).notes).toHaveLength(0);
});

test('a failed sign-in cloud load retries automatically when the connection returns',async({page})=>{
 const cloud=await setup(page);cloud.row={vault:{...cloud.local,notes:cloud.local.notes.map(note=>({...note,title:'Recovered connection cloud'}))},revision:4};cloud.loadFailure=true;
 await signIn(page,false);await expect(page.getByRole('alert').filter({hasText:'Cloud temporarily unavailable'})).toBeVisible({timeout:20000});expect((await stored(page)).notes[0].title).toBe('Cloud handwriting');
 cloud.loadFailure=false;await page.evaluate(()=>window.dispatchEvent(new Event('online')));await expect(page.getByText('Synced to Supabase',{exact:true}).first()).toBeVisible();await closeSettings(page);await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Recovered connection cloud');expect(cloud.writes).toHaveLength(0);
});

test('signing out during a delayed cloud load never adopts the stale account workspace',async({page})=>{
 const cloud=await setup(page);let finish!:()=>void;cloud.loadHold=new Promise<void>(resolve=>{finish=resolve;});cloud.row={vault:{...cloud.local,notes:cloud.local.notes.map(note=>({...note,title:'Stale account cloud'}))},revision:4};
 await signIn(page,false);await expect(page.getByRole('button',{name:'Sign out · keep local copy',exact:true})).toBeVisible();await page.getByRole('button',{name:'Sign out · keep local copy',exact:true}).click();await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();finish();await closeSettings(page);
 await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Cloud handwriting');expect((await stored(page)).notes[0].title).toBe('Cloud handwriting');expect(cloud.writes).toHaveLength(0);
});


test('restored unchanged owner uses metadata without downloading notebook ink again',async({page})=>{
 const cloud=await setup(page);await signIn(page);await closeSettings(page);
 await expect.poll(()=>cloud.writes.length).toBe(1);
 await expect.poll(()=>page.evaluate(id=>!!localStorage.getItem(`joenotes.cloud-binding.cloud-test.supabase.co.${id}`),userId)).toBe(true);
 cloud.reads.length=0;await page.reload();
 await expect(page.locator('.topbar').getByText('Synced to Supabase',{exact:true})).toBeVisible();
 expect(cloud.reads.filter(read=>read.kind==='metadata').length).toBeGreaterThan(0);
 expect(cloud.reads.filter(read=>read.kind==='vault')).toHaveLength(0);expect(cloud.writes).toHaveLength(1);
 expect((await stored(page)).notes[0].title).toBe('Cloud handwriting');
});

test('newer restored cloud revision uses the owner-bound load RPC',async({page})=>{
 const cloud=await setup(page);await signIn(page);await closeSettings(page);await expect.poll(()=>cloud.writes.length).toBe(1);
 cloud.row={vault:{...cloud.local,notes:cloud.local.notes.map(note=>({...note,title:'Newer ink from another device'}))},revision:2};cloud.reads.length=0;
 await page.reload();await expect(page.getByRole('button',{name:'Notebook title',exact:true})).toHaveText('Newer ink from another device');
 expect(cloud.reads.filter(read=>read.kind==='metadata').length).toBeGreaterThan(0);expect(cloud.reads.filter(read=>read.kind==='vault')).toHaveLength(1);
 expect(cloud.writes).toHaveLength(1);
});

test('manual Sync now retries failed workspace opening and clears its error only on success',async({page})=>{
 const cloud=await setup(page);cloud.row={vault:{...cloud.local,notes:cloud.local.notes.map(note=>({...note,title:'Recovered manual cloud'}))},revision:4};cloud.loadFailure=true;
 await signIn(page,false);await expect(page.getByRole('alert').filter({hasText:'Cloud temporarily unavailable'})).toBeVisible();
 await page.getByRole('button',{name:'Sync now',exact:true}).click();await expect(page.getByRole('alert').filter({hasText:'Cloud temporarily unavailable'})).toBeVisible();
 await expect(page.getByText('Saved locally · cloud unavailable',{exact:true}).first()).toBeVisible();expect((await stored(page)).notes[0].title).toBe('Cloud handwriting');
 cloud.loadFailure=false;await page.getByRole('button',{name:'Sync now',exact:true}).click();
 await expect(page.getByText('Synced to Supabase',{exact:true}).first()).toBeVisible();await expect(page.getByRole('alert').filter({hasText:'Cloud temporarily unavailable'})).toHaveCount(0);
 expect((await stored(page)).notes[0].title).toBe('Recovered manual cloud');expect(cloud.writes).toHaveLength(0);
});

test('slow background cloud reads never overlap across refresh intervals',async({page})=>{
 await page.clock.install();const cloud=await setup(page);await signIn(page);await closeSettings(page);await expect.poll(()=>cloud.writes.length).toBe(1);
 await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));
 let finish!:()=>void;cloud.loadHold=new Promise<void>(resolve=>{finish=resolve;});cloud.reads.length=0;
 await page.clock.runFor(15000);await expect.poll(()=>cloud.reads.length).toBe(1);
 await page.clock.runFor(45000);expect(cloud.reads).toHaveLength(1);expect(cloud.maxActiveReads).toBe(1);
 finish();cloud.loadHold=undefined;
 await page.clock.runFor(15000);await expect.poll(()=>cloud.reads.length).toBe(2);expect(cloud.maxActiveReads).toBe(1);
});
