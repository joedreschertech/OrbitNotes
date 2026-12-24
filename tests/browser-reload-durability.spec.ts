import {test,expect} from '@playwright/test';

test('the final typing survives immediate reload while IndexedDB is busy',async({page})=>{
 await page.addInitScript(()=>{
  const original=IDBObjectStore.prototype.get;
  IDBObjectStore.prototype.get=function(key){
   const store=this,request=original.call(store,key);
   if(store.name!=='vault'||store.transaction.mode!=='readwrite'||!sessionStorage.getItem('test-delay-writes'))return request;
   Object.defineProperty(request,'onsuccess',{set(callback:(event:Event)=>void){
    request.addEventListener('success',event=>{
     const until=performance.now()+3000;
     const continueTransaction=()=>{const keep=original.call(store,'__keep_transaction_alive__');keep.onsuccess=()=>{if(performance.now()<until)continueTransaction();else callback.call(request,event);};};
     continueTransaction();
    });
   }});return request;
  };
 });
 await page.goto('/');await page.getByRole('button',{name:/^New note/}).first().click();
 await page.getByRole('dialog').getByLabel('Note title',{exact:true}).fill('Immediate reload');await page.getByRole('button',{name:'Create note',exact:true}).click();
 const editor=page.locator('.note-editor');await editor.click();await editor.pressSequentially('Baseline saved. ');
 // Let the baseline settle before blocking only the new changes under test.
 await expect.poll(()=>page.evaluate(()=>Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(key=>key?.startsWith('joenotes.recovery.v1.')).length)).toBe(0);
 await page.evaluate(()=>sessionStorage.setItem('test-delay-writes','true'));
 await editor.pressSequentially('Every final character survives 12345');
 await page.evaluate(()=>sessionStorage.removeItem('test-delay-writes'));
 await page.reload();
 await expect(page.locator('.note-editor')).toContainText('Baseline saved. Every final character survives 12345');
});

test('duplicated windows get separate recovery journals and a stale window cannot overwrite the newer one',async({page,context})=>{
 await page.goto('/');await expect(page.locator('.note-editor')).toBeVisible();
 const id=await page.evaluate(()=>sessionStorage.getItem('joenotes.recovery-session'));expect(id).toBeTruthy();
 const duplicate=await context.newPage();await duplicate.addInitScript(value=>sessionStorage.setItem('joenotes.recovery-session',value!),id);
 await duplicate.goto('/');await expect(duplicate.locator('.note-editor')).toBeVisible();
 expect(await duplicate.evaluate(()=>sessionStorage.getItem('joenotes.recovery-session'))).not.toBe(id);
 await page.locator('.note-editor').click();await page.locator('.note-editor').press('End');await page.locator('.note-editor').pressSequentially(' Original window saved.');
 await expect.poll(()=>page.evaluate(()=>localStorage.getItem('joenotes.recovery.v1.'+sessionStorage.getItem('joenotes.recovery-session')))).toBeNull();
 await duplicate.locator('.note-editor').click();await duplicate.locator('.note-editor').press('End');await duplicate.locator('.note-editor').pressSequentially(' Stale duplicate must not win.');
 await expect(duplicate.getByText(/workspace changed in another window/)).toBeVisible();
 await page.reload();await expect(page.locator('.note-editor')).toContainText('Original window saved.');await expect(page.locator('.note-editor')).not.toContainText('Stale duplicate must not win.');
});

test('a page retained in the back-forward cache keeps its recovery lease',async({page,context})=>{
 await page.goto('/');await expect(page.locator('.note-editor')).toBeVisible();
 const id=await page.evaluate(()=>{
  window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
  return sessionStorage.getItem('joenotes.recovery-session');
 });
 const duplicate=await context.newPage();await duplicate.addInitScript(value=>sessionStorage.setItem('joenotes.recovery-session',value!),id);
 await duplicate.goto('/');await expect(duplicate.locator('.note-editor')).toBeVisible();
 expect(await duplicate.evaluate(()=>sessionStorage.getItem('joenotes.recovery-session'))).not.toBe(id);
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
 await page.locator('.note-editor').fill('Restored cached window still owns its journal.');
 await page.reload();await expect(page.locator('.note-editor')).toContainText('Restored cached window still owns its journal.');
});
