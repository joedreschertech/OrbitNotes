import {describe,it,expect,afterEach} from 'vitest';
import {createRequire} from 'node:module';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const {createAIService}=createRequire(import.meta.url)('../desktop/ai-service.cjs');
const directories:string[]=[];
const secure={isEncryptionAvailable:()=>true,encryptString:(s:string)=>Buffer.from(s),decryptString:(b:Buffer)=>b.toString()};
const heading=(text:string)=>({type:'heading',attrs:{level:1},content:[{type:'text',text}]});
const paragraph=(text:string)=>({type:'paragraph',content:[{type:'text',text}]});
const input=(prompt:string)=>({requestId:crypto.randomUUID(),prompt,note:{id:'economics',title:'Economics',content:{type:'doc',content:[heading('Markets'),paragraph('Prices reflect supply and demand.'),heading('Production'),paragraph('OTHER_UNIT_SECRET about marginal cost.')] }},history:[{role:'assistant',content:'OLD_HISTORY_SECRET outside the requested unit'}]});
afterEach(()=>directories.splice(0).forEach(d=>rmSync(d,{recursive:true,force:true})));
async function service(){
 const directory=mkdtempSync(join(tmpdir(),'joenotes-section-'));directories.push(directory);const calls:any[]=[];
 const ai=createAIService({directory,safeStorage:secure,fetch:async(_:string,options:RequestInit)=>{
  calls.push(JSON.parse(String(options.body)));
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({reply:'Markets study guide',placement:'reply',blocks:[]})}}]}));
 }});
 await ai.configure({groq:'test-placeholder'});return{ai,calls};
}
describe('section context at the provider boundary',()=>{
 it('sends only the requested unit and excludes unrelated note and chat material',async()=>{
  const {ai,calls}=await service();const result=await ai.request(input('Make a study guide based only on the market unit.'));
  expect(result.ok).toBe(true);expect(result.scope.title).toBe('Markets');
  const sent=JSON.stringify(calls);expect(sent).toContain('Prices reflect supply and demand');
  expect(sent).not.toContain('OTHER_UNIT_SECRET');expect(sent).not.toContain('OLD_HISTORY_SECRET');
  expect(calls[0].messages.filter((message:any)=>message.role==='system').map((message:any)=>message.content).join('\n')).toContain('Only use');
 });
 it('asks for clarification without sending the whole note when the unit cannot be found',async()=>{
  const {ai,calls}=await service();const result=await ai.request(input('Make flashcards from the banking unit.'));
  expect(result.ok).toBe(true);expect(result.placement).toBe('reply');expect(result.reply).toMatch(/banking|unit|section/i);
  expect(calls).toHaveLength(0);
 });
 it.each(['Make a quiz only on the market unit, not the entire note.','Use all notes from the markets unit.'])('keeps a unit restriction when the prompt also mentions a broader scope: %s',async prompt=>{
  const {ai,calls}=await service();const result=await ai.request(input(prompt));
  expect(result.scope?.title).toBe('Markets');expect(JSON.stringify(calls)).not.toContain('OTHER_UNIT_SECRET');expect(JSON.stringify(calls)).not.toContain('OLD_HISTORY_SECRET');
 });
 it('does not send an old unrelated selection when a named unit is explicitly requested',async()=>{
  const {ai,calls}=await service();const result=await ai.request({...input('Make a quiz from the markets unit.'),selection:{from:1,to:10,text:'UNRELATED_SELECTION_SECRET',content:[paragraph('UNRELATED_SELECTION_SECRET')]}});
  expect(result.scope?.title).toBe('Markets');expect(JSON.stringify(calls)).not.toContain('UNRELATED_SELECTION_SECRET');expect(JSON.stringify(calls)).not.toContain('OTHER_UNIT_SECRET');
 });
 it('clarifies a missing source topic without sending the full note',async()=>{
  const {ai,calls}=await service();const result=await ai.request(input('Make a quiz based on Labor Markets.'));
  expect(result.ok).toBe(true);expect(result.placement).toBe('reply');expect(calls).toHaveLength(0);
 });
 it('keeps long-unit digest and fallback requests inside the same source boundary',async()=>{
  const {ai,calls}=await service();const value=input('Make a study guide from the markets unit.');
  value.note.content.content[1]=paragraph('Selected market facts. '.repeat(3500));
  const result=await ai.request(value);
  expect(result.ok).toBe(true);expect(result.scope?.title).toBe('Markets');expect(calls.length).toBeGreaterThan(1);
  expect(JSON.stringify(calls)).not.toContain('OTHER_UNIT_SECRET');expect(JSON.stringify(calls)).not.toContain('OLD_HISTORY_SECRET');
  for(const call of calls)expect(call.messages.filter((message:any)=>message.role==='system').map((message:any)=>message.content).join('\n')).toContain('Only use');
 });
});
