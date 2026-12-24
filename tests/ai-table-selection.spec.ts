import {test,expect,type Page} from '@playwright/test';

async function setup(page:Page){
 await page.addInitScript(()=>{
  Object.defineProperty(window,'joeDesktop',{value:{initialVault:localStorage.getItem('table-ai-vault'),saveVault:(raw:string)=>{localStorage.setItem('table-ai-vault',raw);return{ok:true};},aiStatus:async()=>({available:true,providers:{groq:true,nvidia:true},secureStorage:true}),requestAI:async(request:unknown)=>{(window as any).lastAIRequest=request;return{ok:true,reply:'Table understood',placement:'reply',provider:'groq',model:'test'};}}});
 });
 await page.goto('/');await page.getByRole('button',{name:/^New note/}).first().click();await page.getByRole('dialog').getByLabel('Note title',{exact:true}).fill('Structured table');await page.getByRole('button',{name:'Create note',exact:true}).click();
 await page.evaluate(()=>{
  const vault=JSON.parse(localStorage.getItem('table-ai-vault')!);const note=vault.notes.find((item:any)=>item.id===vault.activeNoteId);
  const cell=(type:string,text:string)=>({type,content:[{type:'paragraph',content:[{type:'text',text}]}]});
  note.content={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Outside table'}]},{type:'table',content:[{type:'tableRow',content:[cell('tableHeader','Price'),cell('tableHeader','Quantity')]},{type:'tableRow',content:[cell('tableCell','10'),cell('tableCell','20')]},{type:'tableRow',content:[cell('tableCell','30'),cell('tableCell','40')]}]},{type:'paragraph'}]};localStorage.setItem('table-ai-vault',JSON.stringify(vault));
 });
 await page.reload();return page.locator('.note-editor');
}
async function selectCellText(page:Page,crossCells:boolean){
 await page.locator('.note-editor').evaluate((element,cross)=>{
  const editor=(element as any).editor;const cells:number[]=[];editor.state.doc.descendants((node:any,pos:number)=>{if(node.type.name==='tableCell'||node.type.name==='tableHeader')cells.push(pos+2);});editor.commands.focus();editor.commands.setTextSelection({from:cells[0],to:cross?cells[3]+2:cells[0]+3});
 },crossCells);
}
async function send(page:Page){await page.getByRole('textbox',{name:'Ask AI'}).fill('Explain the relationship between the columns');await page.getByRole('button',{name:'Send to AI'}).click();await expect(page.locator('.ai-reply')).toContainText('Table understood');return page.evaluate(()=>(window as any).lastAIRequest.selection);}
test('cross-cell text selection becomes a structured table and survives composer focus',async({page})=>{
 await setup(page);await selectCellText(page,true);await page.getByRole('button',{name:'Show AI assistant'}).click();await expect(page.getByText('Selected table',{exact:true})).toBeVisible();
 const selection=await send(page);expect(selection.kind).toBe('table');expect(selection.content[0].type).toBe('table');expect(selection.content[0].content.map((row:any)=>row.content.map((cell:any)=>cell.content[0].content[0].text))).toEqual([['Price','Quantity'],['10','20'],['30','40']]);expect(selection.text).toContain('Price\tQuantity');expect(selection.text).not.toContain('Outside table');
});
test('selecting an entire table while assistant is open retains table context',async({page})=>{
 await setup(page);await page.getByRole('button',{name:'Show AI assistant'}).click();await page.getByRole('button',{name:'Select entire table',exact:true}).click();await expect(page.getByText('Selected table',{exact:true})).toBeVisible();
 await page.getByRole('textbox',{name:'Ask AI'}).click();await expect(page.getByText('Selected table',{exact:true})).toBeVisible();const selection=await send(page);expect(selection.content[0].content).toHaveLength(3);expect(selection.to-selection.from).toBeGreaterThan(30);
});
test('table selection updates during assistant focus are captured and survive an outside collapse',async({page})=>{
 await setup(page);await page.getByRole('button',{name:'Show AI assistant'}).click();await page.getByRole('textbox',{name:'Ask AI'}).click();
 await page.locator('.note-editor').evaluate(element=>{
  const editor=(element as any).editor;const cells:number[]=[];editor.state.doc.descendants((node:any,pos:number)=>{if(['tableCell','tableHeader'].includes(node.type.name))cells.push(pos);});editor.commands.setCellSelection({anchorCell:cells[0],headCell:cells.at(-1)});
 });
 await expect(page.getByText('Selected table',{exact:true})).toBeVisible();
 await page.locator('.note-editor').evaluate(element=>{(element as any).editor.commands.setTextSelection(1);});
 await expect(page.getByText('Selected table',{exact:true})).toBeVisible();const selection=await send(page);expect(selection.content[0].type).toBe('table');expect(selection.text).toBe('Price\tQuantity\n10\t20\n30\t40');
});
test('text selected inside a single cell remains selected text',async({page})=>{
 await setup(page);await selectCellText(page,false);await page.getByRole('button',{name:'Show AI assistant'}).click();await expect(page.getByText('Selected text',{exact:true})).toBeVisible();const selection=await send(page);expect(selection.kind).toBe('text');expect(selection.text).toBe('Pri');
});
