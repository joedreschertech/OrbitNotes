import {test,expect,type Page} from '@playwright/test';

async function seedNotes(page:Page){
  await page.addInitScript(()=>{
    if(sessionStorage.getItem('note-scroll-seeded'))return;
    sessionStorage.setItem('note-scroll-seeded','1');
    const notes=['Microeconomics','Mathematics'].map((title,index)=>({
      id:`scroll-${index}`,title,folderId:'school',createdAt:1,updatedAt:1,
      content:{type:'doc',content:[...Array.from({length:90},(_,line)=>({type:'paragraph',content:[{type:'text',text:`${title} line ${line+1}: Notes about learning and studying.`}]})),{type:'paragraph',content:[{type:'text',text:'Open related note',marks:[{type:'link',attrs:{href:index===0?'joenote:Mathematics':'joenote:Microeconomics'}}]}]}]},
    }));
    localStorage.setItem('joenotes.vault.v1',JSON.stringify({version:1,folders:[{id:'school',name:'School',parentId:null}],activeNoteId:'scroll-0',notes}));
  });
  await page.goto('/');
  await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Microeconomics');
}

async function atEdge(page:Page,edge:'top'|'bottom'){
  await expect.poll(()=>page.locator('.writing-pane').evaluate((pane,where)=>{
    const maximum=pane.scrollHeight-pane.clientHeight;
    return maximum>1000&&Math.abs(pane.scrollTop-(where==='bottom'?maximum:0))<=3;
  },edge)).toBe(true);
}

test('opening and reloading notes starts at the bottom and sidebar clicks alternate top and bottom',async({page})=>{
  await seedNotes(page);
  await atEdge(page,'bottom');
  const economics=page.locator('.sidebar .tree-note').filter({hasText:'Microeconomics'});
  await economics.click();await atEdge(page,'top');
  await economics.click();await atEdge(page,'bottom');
  await page.locator('.sidebar .tree-note').filter({hasText:'Mathematics'}).click();
  await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Mathematics');
  await atEdge(page,'bottom');
  await page.reload();await atEdge(page,'bottom');
});

test('folder cards reopen at the bottom and active document tabs toggle the same way',async({page})=>{
  await seedNotes(page);
  await page.locator('.sidebar').getByRole('button',{name:'School',exact:true}).click();
  await page.locator('.folder-note-card').filter({hasText:'Microeconomics'}).click();
  await atEdge(page,'bottom');
  const tab=page.locator('.document-tab').filter({hasText:'Microeconomics'});
  // Tabs are hidden by the minimal layout, but use the same navigation route.
  await tab.dispatchEvent('click');await atEdge(page,'top');
  await tab.dispatchEvent('click');await atEdge(page,'bottom');
  await page.locator('.sidebar .tree-note').filter({hasText:'Mathematics'}).click();
  await atEdge(page,'bottom');
  await tab.dispatchEvent('click');await atEdge(page,'bottom');
});

test('late content layout follows the opening edge until the reader navigates away',async({page})=>{
  await seedNotes(page);await atEdge(page,'bottom');
  await page.locator('.note-editor').evaluate(editor=>{
    // Simulate delayed media/font geometry without bypassing the editor document.
    const height=editor.clientHeight;
    setTimeout(()=>{(editor as HTMLElement).style.minHeight=`${height+1200}px`;},80);
  });
  await page.waitForTimeout(150);await atEdge(page,'bottom');
  await page.locator('.writing-pane').hover();
  await page.mouse.wheel(0,-800);
  await page.waitForTimeout(200);
  const readerPosition=await page.locator('.writing-pane').evaluate(pane=>pane.scrollTop);
  await page.locator('.note-editor').evaluate(editor=>{(editor as HTMLElement).style.minHeight=`${editor.clientHeight+800}px`;});
  await page.waitForTimeout(150);
  expect(await page.locator('.writing-pane').evaluate(pane=>pane.scrollTop)).toBe(readerPosition);
});

test('manual scrolling stays put when editing a note after opening it',async({page})=>{
  await seedNotes(page);await atEdge(page,'bottom');
  await page.locator('.writing-pane').evaluate(pane=>{pane.scrollTop=700;});
  await page.waitForTimeout(250);
  await expect.poll(()=>page.locator('.writing-pane').evaluate(pane=>pane.scrollTop)).toBe(700);
  await page.locator('.note-editor p').nth(15).click();
  await page.keyboard.type(' Updated');
  const afterTyping=await page.locator('.writing-pane').evaluate(pane=>pane.scrollTop);
  await page.waitForTimeout(300);
  expect(await page.locator('.writing-pane').evaluate(pane=>pane.scrollTop)).toBe(afterTyping);
  expect(afterTyping).toBeLessThan(2000);
});

test('internal note links use the same open-at-bottom navigation',async({page})=>{
  await seedNotes(page);await atEdge(page,'bottom');
  await page.locator('.note-editor').getByRole('link',{name:'Open related note'}).click();
  await expect(page.getByLabel('Note title',{exact:true})).toHaveValue('Mathematics');
  await atEdge(page,'bottom');
});
