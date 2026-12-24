import {it,expect} from 'vitest';
import {repairDocument} from './document-schema';
it('repairs equation and structural nodes at the document root',()=>{
 const doc=repairDocument({type:'doc',content:[{type:'equation',attrs:{latex:'\\frac{a}{b}'}},{type:'taskItem',attrs:{checked:true},content:[{type:'paragraph'}]},{type:'tableCell',content:[{type:'text',text:'Cell'}]}]});
 expect(doc.content?.map(n=>n.type)).toEqual(['paragraph','taskList','table']);
 expect(doc.content?.[0].content?.[0].attrs?.latex).toBe('\\frac{a}{b}');
});
it('keeps valid lists, nested fractions and tables intact',()=>{
 const doc={type:'doc',content:[{type:'paragraph',content:[{type:'equation',attrs:{latex:'\\frac{1}{\\frac{2}{3}}'}}]},{type:'bulletList',content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'Nested'}]}]}]},{type:'table',content:[{type:'tableRow',content:[{type:'tableCell',content:[{type:'paragraph'}]}]}]}]};
 expect(repairDocument(doc)).toEqual(doc);
});
it('repairs empty and misplaced child types without losing text',()=>{
 const doc=repairDocument({type:'doc',content:[{type:'paragraph',content:[{type:'bulletList',content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'Hello'}]}]}]}]},{type:'orderedList',content:[{type:'text',text:'List text'}]},{type:'codeBlock',content:[{type:'equation',attrs:{latex:'x^2'}}]},{type:'table',content:[]}]});
 expect(doc.content?.[0].content?.[0]).toEqual({type:'text',text:'Hello'});expect(doc.content?.[1].content?.[0].type).toBe('listItem');expect(doc.content?.[2].content?.[0].text).toBe('x^2');expect(doc.content?.[3].type).toBe('paragraph');
});
