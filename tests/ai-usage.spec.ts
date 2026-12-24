import {test,expect,type Page} from '@playwright/test';

async function setup(page:Page){
 await page.addInitScript(()=>{
  const provider=(fraction:number|null)=>({remainingFraction:fraction,state:fraction===null?'unknown':'reported',models:[],totalTokens:0});
  let snapshot={updatedAt:Date.now(),providers:{groq:provider(.9),nvidia:provider(null)}};
  let listener:((value:typeof snapshot)=>void)|undefined;
  Object.assign(window,{usageReads:0,usageUnsubscribed:false,pushUsage:(fraction:number)=>{snapshot={...snapshot,updatedAt:Date.now(),providers:{...snapshot.providers,groq:provider(fraction)}};listener?.(snapshot);}});
  Object.defineProperty(window,'joeDesktop',{value:{initialVault:localStorage.getItem('usage-test-vault'),saveVault:(value:string)=>{localStorage.setItem('usage-test-vault',value);return{ok:true};},download:async()=>({ok:true}),aiStatus:async()=>({available:true,providers:{groq:true,nvidia:true},secureStorage:true}),aiUsage:async()=>{(window as any).usageReads++;return snapshot;},onAIUsage:(callback:typeof listener)=>{listener=callback;return()=>{listener=undefined;(window as any).usageUnsubscribed=true;};}}});
 });
 await page.goto('/');await page.getByRole('button',{name:'Show AI assistant'}).click();
}
test('usage ring shows reported headroom and honest unknown capacity without percentages',async({page})=>{
 await setup(page);const ring=page.getByRole('button',{name:/AI usage:/});await expect(ring).toBeVisible();await expect(ring).toHaveAccessibleName(/Groq high headroom.*NVIDIA usage unreported/i);
 await expect(ring.locator('[data-provider="groq"]')).toHaveAttribute('stroke-dasharray','36 100');await expect(ring.locator('[data-provider="nvidia"]')).toHaveCount(0);
 await ring.click();await expect(page.getByRole('dialog')).toContainText('Usage unreported');await expect(page.getByRole('dialog')).toContainText('rate limits');await expect(page.getByRole('dialog')).not.toContainText('%');
 await page.getByRole('button',{name:'Close dialog'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('usage events shrink the purple ring live and unsubscribe when the panel closes',async({page})=>{
 await setup(page);await page.evaluate(()=>(window as any).pushUsage(.2));const ring=page.getByRole('button',{name:/AI usage:/});await expect(ring).toHaveAccessibleName(/Groq low headroom/);await expect(ring.locator('[data-provider="groq"]')).toHaveAttribute('stroke-dasharray','8 100');
 await page.getByRole('button',{name:'Close AI assistant'}).click();expect(await page.evaluate(()=>(window as any).usageUnsubscribed)).toBe(true);
});
test('a browser without native telemetry never presents a full usage ring',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'Show AI assistant'}).click();const ring=page.getByRole('button',{name:/AI usage:/});await expect(ring).toHaveAccessibleName(/Groq usage unreported.*NVIDIA usage unreported/);await expect(ring.locator('[data-provider]')).toHaveCount(0);
});
test('opening the assistant checks providers and refresh preserves a labeled last reading',async({page})=>{
 await page.addInitScript(()=>{
  let calls=0;
  Object.defineProperty(window,'joeDesktop',{value:{initialVault:null,saveVault:()=>({ok:true}),aiStatus:async()=>({available:true,providers:{groq:true,nvidia:true},secureStorage:true}),
   aiUsage:async()=>({updatedAt:null,providers:{groq:{remainingFraction:null,state:'unknown'},nvidia:{remainingFraction:null,state:'unknown'}}}),
   refreshAIUsage:async()=>{calls++;(window as any).refreshCalls=calls;return{updatedAt:Date.now(),providers:{groq:{remainingFraction:calls===1?.8:.15,state:'reported',stale:calls>1,totalTokens:100},nvidia:{remainingFraction:null,state:'unknown',totalTokens:500}}};}
  }});
 });
 await page.goto('/');await page.getByRole('button',{name:'Show AI assistant'}).click();
 const ring=page.getByRole('button',{name:/AI usage:/});await expect(ring).toHaveAccessibleName(/Groq high headroom/);
 await ring.click();await page.getByRole('button',{name:'Refresh usage',exact:true}).click();
 await expect(page.getByRole('dialog')).toContainText('Last reported reading');
 await expect(page.getByRole('dialog')).toContainText('500 tokens tracked');
 await page.getByRole('button',{name:'Close dialog'}).click();
 await expect(ring).toHaveAccessibleName(/Groq low headroom/);
});
