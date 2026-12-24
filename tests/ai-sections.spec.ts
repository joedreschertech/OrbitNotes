import {test,expect} from '@playwright/test';

test('section-scoped answers identify the unit and keep the scope when reopening a chat',async({page})=>{
 await page.addInitScript(()=>{
  Object.defineProperty(window,'joeDesktop',{value:{
   initialVault:localStorage.getItem('section-ui-vault'),
   saveVault:(value:string)=>{localStorage.setItem('section-ui-vault',value);return{ok:true};},
   aiStatus:async()=>({available:true,providers:{groq:true,nvidia:false},secureStorage:true}),
   requestAI:async(request:unknown)=>{(window as any).sectionRequest=request;return{ok:true,reply:'Here is a quiz about markets.',blocks:[],placement:'reply',provider:'groq',model:'test',scope:{title:'Markets'}};},
  }});
 });
 await page.goto('/');
 await page.getByRole('button',{name:/^New note/}).first().click();
 await page.getByRole('dialog').getByLabel('Note title',{exact:true}).fill('Economics units');
 await page.getByRole('button',{name:'Create note',exact:true}).click();
 await page.locator('.note-editor').fill('Markets and production notes.');
 await page.getByRole('button',{name:'Show AI assistant',exact:true}).click();
 await page.getByRole('textbox',{name:'Ask AI',exact:true}).fill('Make a quiz for the markets unit.');
 await page.getByRole('button',{name:'Send to AI',exact:true}).click();
 await expect(page.locator('.ai-answer')).toContainText('Using: Markets');
 await expect(page.locator('.ai-reply')).toContainText('Here is a quiz about markets.');
 await page.reload();
 await page.getByRole('button',{name:'Show AI assistant',exact:true}).click();
 await page.getByRole('button',{name:'Chat history',exact:true}).click();
 await page.getByRole('button',{name:'Resume chat: Make a quiz for the markets unit.',exact:true}).click();
 await expect(page.locator('.ai-answer')).toContainText('Using: Markets');
});
