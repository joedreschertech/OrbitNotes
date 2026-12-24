import {expect,test} from '@playwright/test';

test('sheet command creates a named spreadsheet reference at its insertion point',async({page})=>{
 await page.addInitScript(()=>{
  const initial={version:1,activeNoteId:'lesson',folders:[{id:'school',name:'School',parentId:null}],notes:[{id:'lesson',title:'Microeconomics',folderId:'school',content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Before the sheet'}]},{type:'paragraph'}]},createdAt:1,updatedAt:1}]};
  window.joeDesktop={initialVault:initial,saveVault:json=>{localStorage.setItem('sheet-note-saved',json);return {ok:true};},download:async()=>({ok:true})};
 });
 await page.goto('/');
 const body=page.getByRole('textbox',{name:'Note body'});
 await expect(body).toBeVisible();
 await body.click();await page.keyboard.press('ControlOrMeta+End');
 await page.keyboard.type('/sheet ');
 await expect(page.getByRole('dialog',{name:'New JoeCells sheet'})).toBeVisible();
 await page.getByRole('textbox',{name:'Sheet name'}).fill('Demand and supply');
 await page.getByRole('button',{name:'Create sheet',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>{
  const raw=localStorage.getItem('sheet-note-saved');if(!raw)return null;
  const note=JSON.parse(raw).notes.find((item:{id:string})=>item.id==='lesson');
  return {title:note.embeddedSheets?.[0]?.title,hasReference:note.content.content.some((node:{type:string})=>node.type==='sheetReference')};
 })).toEqual({title:'Demand and supply',hasReference:true});
});

test('deleting a sheet removes its workbook and links after confirmation',async({page})=>{
 await page.addInitScript(()=>{
  const initial={version:1,activeNoteId:'lesson',folders:[],notes:[{
   id:'lesson',title:'Microeconomics',folderId:null,createdAt:1,updatedAt:1,
   content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Keep this paragraph'}]},
    {type:'sheetReference',attrs:{sheetId:'supply'}},{type:'sheetReference',attrs:{sheetId:'demand'}}]},
   embeddedSheets:[{id:'supply',title:'Supply',format:'ods',data:'UEsDBAoAAAA=',updatedAt:1},{id:'demand',title:'Demand',format:'ods',data:'',updatedAt:1}],
  }]};
  const saved=localStorage.getItem('sheet-delete-vault');
  window.joeDesktop={initialVault:saved?JSON.parse(saved):initial,saveVault:json=>{localStorage.setItem('sheet-delete-vault',json);return {ok:true};},download:async()=>({ok:true})};
 });
 await page.goto('/');
 const deleteButton=page.getByRole('button',{name:'Delete sheet Supply'});
 await deleteButton.click();
 await page.getByRole('alertdialog').getByRole('button',{name:'Cancel'}).click();
 await expect(deleteButton).toBeVisible();
 await deleteButton.click();
 await page.getByRole('alertdialog').getByRole('button',{name:'Delete',exact:true}).click();
 await expect(deleteButton).toHaveCount(0);
 await page.reload();
 await expect(page.getByRole('link',{name:'Demand'})).toBeVisible();
 await expect(page.getByText('Keep this paragraph')).toBeVisible();
 await expect(page.getByRole('link',{name:'Supply'})).toHaveCount(0);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('sheet-delete-vault')!).notes[0].embeddedSheets.map((item:{id:string})=>item.id))).toEqual(['demand']);
});
