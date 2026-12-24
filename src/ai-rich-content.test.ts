import {describe,expect,it} from 'vitest';
import {aiInsertionBlocks,parseAIProse} from './ai-rich-content';
describe('AI rich replacement content',()=>{
 it('removes only a standalone editing introduction and converts emphasis to native marks',()=>{
  expect(parseAIProse("Here's the corrected version:\n\n**Demand** rises with *income*.")) .toEqual([{type:'paragraph',content:[{type:'text',text:'Demand',marks:[{type:'bold'}]},{type:'text',text:' rises with '},{type:'text',text:'income',marks:[{type:'italic'}]},{type:'text',text:'.'}]}]);
 });
 it('uses structured content rather than inserting the assistant explanation',()=>{
  const blocks=[{type:'paragraph',content:[{type:'text',text:'Demand',marks:[{type:'bold'}]}]}];
  expect(aiInsertionBlocks({reply:"Here's the corrected version",blocks})).toEqual(blocks);
 });
 it('normalizes markdown inside structured prose but preserves marked code and code blocks',()=>{
  const blocks=[{type:'paragraph',content:[{type:'text',text:'**Demand**'},{type:'text',text:'**literal**',marks:[{type:'code'}]}]},{type:'codeBlock',content:[{type:'text',text:'**literal**'}]}];
  const result=aiInsertionBlocks({reply:'Explanation',blocks});
  expect(result[0].content![0]).toEqual({type:'text',text:'Demand',marks:[{type:'bold'}]});
  expect(result[0].content![1]).toEqual(blocks[0].content[1]);expect(result[1]).toEqual(blocks[1]);
 });
 it('retains ordinary prose mentioning a corrected version and literal code',()=>{
  expect(JSON.stringify(parseAIProse('Here is the corrected version of the theory.\n\n`**literal**`'))).toContain('theory.');
  expect(parseAIProse('`**literal**`')[0].content).toEqual([{type:'text',text:'**literal**',marks:[{type:'code'}]}]);
 });
 it('unwraps a markdown document and preserves headings, lists and nested emphasis',()=>{
  const result=parseAIProse('```markdown\n## **Demand**\n\n- A **strong *point***\n- Next\n```');
  expect(result[0]).toMatchObject({type:'heading',attrs:{level:2},content:[{text:'Demand',marks:[{type:'bold'}]}]});
  expect(result[1].type).toBe('bulletList');
  expect(JSON.stringify(result)).toContain('italic');
 });
 it('keeps HTML inert and strips unsafe link targets',()=>{
  const result=parseAIProse('<img src=x onerror=alert(1)> [unsafe](javascript:alert)');
  expect(JSON.stringify(result)).not.toContain('"type":"image"');
  expect(JSON.stringify(result)).not.toContain('"type":"link"');
 });
 it('preserves escaped emphasis as literal text',()=>{
  expect(parseAIProse('\\**literal**')).toEqual([{type:'paragraph',content:[{type:'text',text:'**literal**'}]}]);
 });
});
