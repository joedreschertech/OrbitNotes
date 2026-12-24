import {test,expect,type Page} from '@playwright/test';

async function seed(page:Page){
  await page.addInitScript(()=>{
    if(sessionStorage.getItem('animation-seed'))return;
    sessionStorage.setItem('animation-seed','1');
    const notes=['Economics animation','Math animation'].map((title,index)=>({
      id:`animation-${index}`,title,folderId:null,createdAt:1,updatedAt:1,
      content:{type:'doc',content:Array.from({length:100},(_,line)=>({type:'paragraph',content:[{type:'text',text:`${title} paragraph ${line+1}. Long lecture notes for scrolling.`}]}))},
    }));
    localStorage.setItem('joenotes.vault.v1',JSON.stringify({version:1,folders:[],activeNoteId:'animation-0',notes}));
  });
  await page.goto('/');
  await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Economics animation');
  await expect.poll(()=>page.locator('.writing-pane').evaluate(pane=>Math.abs(pane.scrollTop-(pane.scrollHeight-pane.clientHeight)))).toBeLessThan(3);
}

async function sampleClick(page:Page,title:string){
  return page.locator('.sidebar .tree-note').filter({hasText:title}).evaluate(async button=>{
    const pane=document.querySelector('.writing-pane')!;
    const started=performance.now();
    const samples:{at:number,position:number,maximum:number}[]=[];
    button.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    return await new Promise<typeof samples>(resolve=>{
      function sample(now:number){
        samples.push({at:now-started,position:pane.scrollTop,maximum:pane.scrollHeight-pane.clientHeight});
        if(now-started<450)requestAnimationFrame(sample);else resolve(samples);
      }
      requestAnimationFrame(sample);
    });
  });
}

test('note name toggles animate through intermediate positions and finish quickly in either direction',async({page})=>{
  await seed(page);
  for(const edge of ['top','bottom'] as const){
    const samples=await sampleClick(page,'Economics animation');
    expect(samples.some(sample=>sample.position>5&&sample.position<sample.maximum-5)).toBe(true);
    const completed=samples.find(sample=>Math.abs(sample.position-(edge==='top'?0:sample.maximum))<=2);
    expect(completed).toBeDefined();
    expect(completed!.at).toBeLessThan(450);
    const final=samples.at(-1)!;
    expect(Math.abs(final.position-(edge==='top'?0:final.maximum))).toBeLessThanOrEqual(2);
  }
});

test('opening another note quickly scrolls down through intermediate positions',async({page})=>{
  await seed(page);
  const samples=await sampleClick(page,'Math animation');
  await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Math animation');
  expect(samples.some(sample=>sample.position>5&&sample.position<sample.maximum-5)).toBe(true);
  expect(samples.find(sample=>Math.abs(sample.position-sample.maximum)<=2)?.at).toBeLessThan(450);
  expect(Math.abs(samples.at(-1)!.position-samples.at(-1)!.maximum)).toBeLessThanOrEqual(2);
});

test('reduced motion switches directly to the requested edge',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await seed(page);
  for(const title of ['Economics animation','Economics animation','Math animation']){
    const samples=await sampleClick(page,title);
    expect(samples.some(sample=>sample.position>5&&sample.position<sample.maximum-5)).toBe(false);
    const final=samples.at(-1)!;
    expect(Math.min(Math.abs(final.position),Math.abs(final.position-final.maximum))).toBeLessThanOrEqual(2);
  }
});
