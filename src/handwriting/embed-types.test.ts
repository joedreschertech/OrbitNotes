import {describe,it,expect} from 'vitest';
import {resolveNotebookHost} from './embed-types';
import {createNotebook} from './model';
describe('OrbitNotes notebook host boundary',()=>{
 it('resolves only the selected record host',()=>{
  const first=createNotebook(),second=createNotebook();
  const hosts={first:{theme:'dark' as const,load:()=>first,save:()=>{}},second:{theme:'light' as const,load:()=>second,save:()=>{}}};
  expect(resolveNotebookHost({__joeNotebookHosts:hosts},'second').load()).toBe(second);
  expect(resolveNotebookHost({__joeNotebookHosts:hosts},'first').load()).toBe(first);
 });
 it('rejects absent, inherited, malformed or oversized host references',()=>{
  for(const token of ['','missing','constructor','x'.repeat(201)])expect(()=>resolveNotebookHost({__joeNotebookHosts:{}},token)).toThrow(/OrbitNotes/);
  expect(()=>resolveNotebookHost({},'test')).toThrow(/OrbitNotes/);
  expect(()=>resolveNotebookHost({__joeNotebookHosts:{test:{}} as never},'test')).toThrow(/connection/);
 });
});
