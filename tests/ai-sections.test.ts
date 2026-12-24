import {describe,it,expect} from 'vitest';
import {createRequire} from 'node:module';
const {resolveNoteSection}=createRequire(import.meta.url)('../desktop/ai-sections.cjs');
const p=(text:string,bold=false)=>({type:'paragraph',content:[{type:'text',text,...(bold?{marks:[{type:'bold'}]}:{})}]});
const h=(text:string,level=1)=>({type:'heading',attrs:{level},content:[{type:'text',text}]});
const request=(prompt:string,content:any[]=[])=>({requestId:'r',prompt,note:{id:'n',title:'Economics',content:{type:'doc',content}},history:[{role:'assistant',content:'PRIVATE_PRODUCTION_HISTORY'}]});
const lecture=()=>[h('Markets'),p('Demand and supply are market forces.'),h('Equilibrium',2),p('Market equilibrium occurs where supply meets demand.'),h('Production'),p('PRIVATE_PRODUCTION_SECRET')];

describe('named note section resolution',()=>{
 it.each(['Make a quiz based on the market unit','Create flashcards from the markets unit','Summarize the unit on markets','Explain the section about markets','Make a study guide based on Markets','Use the markets section for a practice test'])('scopes %s without including the rest of the note',prompt=>{
  const original=request(prompt,lecture());const result=resolveNoteSection(original);
  expect(result.scope?.title).toBe('Markets');
  expect(JSON.stringify(result.input.note.content)).toContain('Market equilibrium');
  expect(JSON.stringify(result.input)).not.toContain('PRIVATE_PRODUCTION');
  expect(result.input.history).toEqual([]);expect(original.history).toHaveLength(1);
  expect(result.input.selection).toBeUndefined();
 });
 it('uses complete boundaries including subordinate headings and exact ProseMirror offsets',()=>{
  const content=[p('Preface'),h('Markets',2),p('Market detail'),h('Demand',3),p('Demand detail'),h('Costs',2),p('OUTSIDE')];
  const result=resolveNoteSection(request('Explain the markets unit',content));
  expect(result.scope).toEqual({title:'Markets',from:9,to:56});
  expect(result.input.note.content.content).toEqual(content.slice(1,5));
 });
 it('supports standalone bold unit labels and plain numbered chapter labels',()=>{
  for(const label of [p('Markets',true),p('Unit 2: Markets'),p('Chapter 2 — Markets'),p('Markets unit')]){
   const result=resolveNoteSection(request('Make a quiz using the market unit',[label,p('IN_SCOPE'),p('Unit 3: Costs'),p('OUTSIDE')]));
   expect(result.scope?.title).toBeTruthy();expect(JSON.stringify(result.input.note.content)).toContain('IN_SCOPE');expect(JSON.stringify(result.input.note.content)).not.toContain('OUTSIDE');
  }
 });
 it('matches numbered units without confusing unit 2 with unit 20',()=>{
  const result=resolveNoteSection(request('Quiz me on unit 2',[h('Unit 2: Markets'),p('YES'),h('Unit 20: Costs'),p('NO')]));
  expect(result.scope?.title).toBe('Unit 2: Markets');expect(JSON.stringify(result.input.note.content)).not.toContain('"NO"');
 });
 it('clarifies ambiguous duplicate names and vague requests rather than using the full note',()=>{
  const content=[h('Markets'),p('FIRST'),h('Markets'),p('SECOND'),h('Costs'),p('THIRD')];
  for(const prompt of ['Make a quiz on the markets unit','Summarize this unit']){
   const result=resolveNoteSection(request(prompt,content));
   expect(result.clarification).toMatch(/which|choose/i);expect(result.scope).toBeUndefined();
  }
 });
 it('clarifies missing explicit sections and absent unit headings',()=>{
  for(const content of [lecture(),[p('There are market forces in this sentence.')]]){
   const result=resolveNoteSection(request('Make a quiz on the banking unit',content));
   expect(result.clarification).toMatch(/banking|section|unit/i);expect(result.scope).toBeUndefined();
  }
 });
 it('prefers a fully named specific unit to a shorter overlapping heading',()=>{
  const result=resolveNoteSection(request('Explain the market failures unit',[h('Markets'),p('GENERAL'),h('Market Failures'),p('EXTERNALITIES')]));
  expect(result.scope?.title).toBe('Market Failures');expect(JSON.stringify(result.input.note.content)).not.toContain('GENERAL');
 });
 it('preserves generic selection priority and explicit full note requests',()=>{
  const selected={...request('Explain the selected words',lecture()),selection:{from:1,to:4,text:'selected words'}};
  expect(resolveNoteSection(selected)).toEqual({input:selected});
  for(const prompt of ['Summarize the entire note including the markets unit','Make questions about all units','Use the whole note']){
   const original=request(prompt,lecture());expect(resolveNoteSection(original)).toEqual({input:original});
  }
 });
 it('does not treat general questions or body mentions as section instructions',()=>{
  for(const prompt of ['What is a market?','Hi','Create a table comparing demand and supply']){
   const original=request(prompt,lecture());expect(resolveNoteSection(original)).toEqual({input:original});
  }
 });
 it('accepts a bare exact section title as a clarification response',()=>{
  for(const prompt of ['Markets','markets','Unit 2: Markets']){
   const result=resolveNoteSection(request(prompt,prompt.startsWith('Unit')?[h('Unit 2: Markets'),p('YES'),h('Unit 3: Costs'),p('NO')]:lecture()));
   expect(result.scope?.title).toContain('Markets');expect(JSON.stringify(result.input)).not.toContain('PRIVATE_PRODUCTION');
  }
 });
 it.each(['Make a quiz only on the market unit, not the entire note','Use all notes from the markets unit','Use the entire note based on the markets unit'])('never expands a unit restriction into the whole note: %s',prompt=>{
  const result=resolveNoteSection(request(prompt,lecture()));expect(result.scope?.title).toBe('Markets');expect(JSON.stringify(result.input)).not.toContain('PRIVATE_PRODUCTION');
 });
 it('clarifies missing qualified unit names rather than substituting a broader heading',()=>{
  const result=resolveNoteSection(request('Make a quiz for the labor market unit',lecture()));
  expect(result.scope).toBeUndefined();expect(result.clarification).toBeTruthy();
 });
 it('matches the requested source phrase rather than other topics in the task',()=>{
  const result=resolveNoteSection(request('Summarize production and make a quiz for the market unit',lecture()));
  expect(result.scope?.title).toBe('Markets');expect(JSON.stringify(result.input)).not.toContain('PRIVATE_PRODUCTION');
 });
 it('fails closed for a missing source topic even without the word unit',()=>{
  const result=resolveNoteSection(request('Make a quiz based on Labor Markets',lecture()));
  expect(result.scope).toBeUndefined();expect(result.clarification).toBeTruthy();
 });
 it('supports based only on a named headings notes',()=>{
  const result=resolveNoteSection(request('Make a quiz based only on the Markets notes',lecture()));
  expect(result.scope?.title).toBe('Markets');expect(JSON.stringify(result.input)).not.toContain('PRIVATE_PRODUCTION');
 });
 it('explicit named units override a retained selection from another section',()=>{
  for(const prompt of ['Make a quiz on the markets unit','Make a quiz based on Markets']){
   const result=resolveNoteSection({...request(prompt,lecture()),selection:{from:90,to:120,text:'PRIVATE_PRODUCTION_SELECTION',kind:'table'}});
   expect(result.scope?.title).toBe('Markets');expect(result.input.selection).toBeUndefined();expect(JSON.stringify(result.input)).not.toContain('PRIVATE_PRODUCTION');
  }
 });
 it('explicit whole note requests override a retained selection',()=>{
  const original={...request('Summarize the entire note',lecture()),selection:{from:1,to:5,text:'small selection'}};
  const result=resolveNoteSection(original);expect(result.input.selection).toBeUndefined();expect(result.input.note.content.content).toEqual(lecture());expect(original.selection).toBeTruthy();
 });
 it.each(['Use bold formatting','Summarize in bullet points using simple language','Make a table based on this note','Make a graph from the selected data'])('keeps generic format/context requests unchanged: %s',prompt=>{
  const original=request(prompt,lecture());expect(resolveNoteSection(original)).toEqual({input:original});
 });
});
