import {describe,it,expect} from 'vitest';
import {seed} from '../seed';
import {normalizeVault,createNotebookNote} from '../vault';
import {isStarterWorkspace} from './starter-workspace';
describe('starter workspace protection',()=>{
 it('recognizes untouched starter notes after normalization and a later launch',()=>{
  const next=normalizeVault(structuredClone(seed));
  expect(isStarterWorkspace({...next,activeNoteId:'daily',notes:next.notes.map(n=>({...n,createdAt:123,updatedAt:456}))})).toBe(true);
 });
 it('never treats user writing or notebooks as starter content',()=>{
  expect(isStarterWorkspace({...seed,notes:seed.notes.map((n,i)=>i? n:{...n,title:'My writing'})})).toBe(false);
  expect(isStarterWorkspace(createNotebookNote(seed,'My notebook'))).toBe(false);
 });
});
