import {test,expect} from '@playwright/test';
import {createNote,createNotebookNote} from '../src/vault';
test('typing paints without serializing unrelated notebook ink and saves after idle',async({page})=>{
 let vault=createNote({version:1,folders:[],notes:[],activeNoteId:null},'Typing regression',null,'typing',1);
 vault=createNotebookNote(vault,'Unrelated ink',null,'ink',1);vault.activeNoteId='typing';
 vault.notes[1].notebook!.pages[0].strokes=Array.from({length:300},(_,i)=>({id:`s${i}`,tool:'pen',penStyle:'ballpoint',color:'#17191d',width:2,opacity:1,points:Array.from({length:100},(_,j)=>({x:j,y:i,pressure:.5,time:j}))}));
 await page.addInitScript(v=>{if(!localStorage.getItem('joenotes.vault.v1'))localStorage.setItem('joenotes.vault.v1',JSON.stringify(v));},vault);
 await page.goto('/');const editor=page.getByRole('textbox',{name:'Note body',exact:true});await expect(editor).toBeVisible();await page.waitForTimeout(1500);
 await page.evaluate(()=>{const original=JSON.stringify;(window as any).inkSerializations=0;JSON.stringify=function(value:any,...args:any[]){if(value?.version===1&&Array.isArray(value?.notes)&&value.notes.some((n:any)=>n.notebook))(window as any).inkSerializations++;return original(value,...args as [any,any]);} as typeof JSON.stringify;});
 await editor.click();await page.keyboard.type('Immediate typing stays responsive while notebook ink is stored.',{delay:8});await expect(editor).toContainText('Immediate typing stays responsive');expect(await page.evaluate(()=>(window as any).inkSerializations)).toBe(0);
 await expect.poll(()=>page.evaluate(()=>(window as any).inkSerializations),{timeout:5000}).toBeGreaterThan(0);await page.waitForTimeout(500);await page.reload();await expect(editor).toContainText('Immediate typing stays responsive while notebook ink is stored.');
});
