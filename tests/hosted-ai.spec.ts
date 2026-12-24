import {test,expect} from '@playwright/test';
import {createNote} from '../src/vault';
test('iPad browser uses hosted AI with signed-in session and persists generated content',async({page})=>{
 await page.setViewportSize({width:834,height:1194});
 const vault=createNote({version:1,folders:[],notes:[],activeNoteId:null},'Hosted AI writing',null,'hosted-note');
 await page.addInitScript(vault=>{
  localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));
  localStorage.setItem('joenotes.supabase.public-config.v1',JSON.stringify({url:'https://hosted-ai-test.supabase.co',publishableKey:'sb_publishable_test'}));
  const encode=(value:unknown)=>btoa(JSON.stringify(value)).replace(/=/g,'');
  const access_token=`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:'test-owner',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test-signature`;
  localStorage.setItem('joenotes.auth.hosted-ai-test.supabase.co',JSON.stringify({access_token,refresh_token:'test-refresh',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id:'test-owner',email:'writer@example.test',aud:'authenticated',created_at:'2026-10-21T12:00:00Z'}}));
 },vault);
 await page.route('https://hosted-ai-test.supabase.co/**',route=>route.fulfill({status:200,contentType:'application/json',body:'null'}));
 let authorization='',request:any;
 await page.route('**/api/ai/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/request')){authorization=route.request().headers().authorization;request=route.request().postDataJSON();await route.fulfill({json:{ok:true,reply:'A hosted response.',placement:'append',blocks:[{type:'paragraph',content:[{type:'text',text:'Written by the hosted assistant.'}]}],provider:'groq',model:'test'}});return;}
  await route.fulfill({json:path.endsWith('/status')?{available:true,providers:{groq:true,nvidia:false},secureStorage:true}:{updatedAt:null,providers:{groq:{state:'unknown',remainingFraction:null},nvidia:{state:'unknown',remainingFraction:null}}}});
 });
 await page.goto('/');await expect(page.locator('.note-editor')).toBeVisible();
 expect(await page.evaluate(()=>window.joeDesktop)).toBeUndefined();
 await page.locator('.note-editor').fill('Supply rises when price rises.');
 await page.getByRole('button',{name:'Show AI assistant'}).click();
 await page.getByRole('button',{name:'AI settings',exact:true}).click();await expect(page.getByRole('heading',{name:'Hosted assistant'})).toBeVisible();await expect(page.getByText('The assistant is connected and ready.')).toBeVisible();await expect(page.getByLabel('Groq API key')).toHaveCount(0);
 await page.getByRole('button',{name:'AI settings',exact:true}).click();await page.getByRole('button',{name:'Summarize',exact:true}).click();
 await expect(page.locator('.ai-reply')).toContainText('A hosted response.');expect(authorization).toMatch(/^Bearer /);expect(request.note.content.content[0].content[0].text).toBe('Supply rises when price rises.');
 await expect(page.locator('.note-editor')).toContainText('Written by the hosted assistant.');
 await page.getByRole('button',{name:'Close AI assistant'}).click();await page.reload();await expect(page.locator('.note-editor')).toContainText('Written by the hosted assistant.');
 await page.getByRole('button',{name:'New notebook',exact:true}).first().click();await page.getByRole('dialog').getByLabel('Notebook title',{exact:true}).fill('Handwritten class');await page.getByRole('button',{name:'Create notebook',exact:true}).click();
 await page.getByRole('button',{name:'Show AI assistant'}).click();await expect(page.getByRole('region',{name:'Handwriting attached to AI'})).toContainText('Page 1 will be attached');await expect(page.getByRole('button',{name:'Summarize',exact:true})).toHaveCount(0);
 await page.getByRole('textbox',{name:'Ask AI'}).fill('Explain opportunity cost.');await page.getByRole('button',{name:'Send to AI'}).click();await expect(page.locator('.ai-reply')).toContainText('A hosted response.');expect(request.note.title).toBe('Handwritten class');expect(request.handwriting.pages[0].image).toMatch(/^data:image\/jpeg;base64,/);expect(request.handwriting.pages[0].pageNumber).toBe(1);await expect(page.getByRole('button',{name:'Insert into note',exact:true})).toHaveCount(0);await expect(page.getByText('Added to your note.',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:/AI usage:/}).click();await expect(page.getByRole('dialog')).toContainText('Live provider usage is unavailable');await expect(page.getByRole('button',{name:'Refresh usage',exact:true})).toHaveCount(0);
});
test('browser assistant explains sign in and preserves a failed prompt',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:/^New note/}).first().click();await page.getByRole('dialog').getByLabel('Note title',{exact:true}).fill('Offline AI');await page.getByRole('button',{name:'Create note',exact:true}).click();
 await page.getByRole('button',{name:'Show AI assistant'}).click();await page.getByRole('textbox',{name:'Ask AI'}).fill('Explain my note');await page.getByRole('button',{name:'Send to AI'}).click();await expect(page.getByRole('textbox',{name:'Ask AI'})).toHaveValue('Explain my note');await expect(page.locator('.ai-message')).toContainText('Sign in to Supabase');
});
