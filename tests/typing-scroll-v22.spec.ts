import {test,expect} from '@playwright/test';
import {createNote,updateNote} from '../src/vault';
for(const height of [900,600])test(`typed notes can scroll the last line into the middle at ${height}px height`,async({page})=>{
 await page.setViewportSize({width:1200,height});
 let vault=createNote({version:1,folders:[],notes:[],activeNoteId:null},'Comfortable writing',null,'typing-room',1);
 vault=updateNote(vault,'typing-room',{content:{type:'doc',content:Array.from({length:36},(_,i)=>({type:'paragraph',content:[{type:'text',text:`Writing line ${i+1}`}]}))}});
 await page.addInitScript(vault=>{if(!localStorage.getItem('joenotes.vault.v1'))localStorage.setItem('joenotes.vault.v1',JSON.stringify(vault));},vault);
 await page.goto('/');const editor=page.locator('.note-editor'),pane=page.locator('.writing-pane');await expect(editor).toContainText('Writing line 36');
 await pane.evaluate(element=>{element.scrollTop=element.scrollHeight;});
 const position=await page.locator('.note-editor p').last().evaluate(element=>{const pane=element.closest('.writing-pane')!,line=element.getBoundingClientRect(),viewport=pane.getBoundingClientRect();return{fraction:(line.bottom-viewport.top)/viewport.height,gap:viewport.bottom-line.bottom};});
 expect(position.fraction).toBeGreaterThan(.25);expect(position.fraction).toBeLessThan(.68);expect(position.gap).toBeGreaterThan(height*.28);
 // The extra room is layout space, never saved blank paragraphs.
 await expect(editor.locator('p')).toHaveCount(36);
 await editor.locator('p').last().click();await page.keyboard.press('End');await page.keyboard.type(' and more');await expect(editor.locator('p').last()).toContainText('and more');await expect(editor.locator('p')).toHaveCount(36);
});
