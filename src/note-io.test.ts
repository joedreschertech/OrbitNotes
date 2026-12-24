import {it,expect} from 'vitest';
import {markdown,parseMarkdown} from './note-io';
it('exports an equation as portable LaTeX and keeps nested list structure',()=>{
 const doc={type:'doc',content:[{type:'heading',attrs:{level:2},content:[{type:'text',text:'Physics'}]},{type:'paragraph',content:[{type:'equation',attrs:{latex:'\\frac{1}{2}'}}]},{type:'bulletList',content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'Parent'}]},{type:'bulletList',content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'Child'}]}]}]}]}]}]};
 expect(markdown(doc)).toContain('## Physics');expect(markdown(doc)).toContain('$\\frac{1}{2}$');expect(markdown(doc)).toContain('  - Child');
});
it('imports headings tasks code and equations while keeping HTML inert',()=>{
 const parsed=parseMarkdown('# Notes\n\n- [x] Done\n- [ ] Next\n\n$$\\frac{a}{b}$$\n\n```js\nconsole.log(1)\n```\n<script>alert(1)</script>');
 const s=JSON.stringify(parsed);expect(s).toContain('taskList');expect(s).toContain('"checked":true');expect(s).toContain('equation');expect(s).toContain('codeBlock');expect(s).toContain('<script>alert(1)</script>');
});
it('keeps basic text and empty documents usable',()=>{expect(parseMarkdown('')).toEqual({type:'doc',content:[{type:'paragraph'}]});expect(markdown(parseMarkdown('Hello\n\n---\n\n> quote'))).toContain('Hello\n\n---\n\n> quote');});

it('reimports inline fractions without converting currency or code into math',()=>{
 const doc=parseMarkdown('The ratio is $\\frac{1}{2}$ in this sentence.\n\nCost $5 and $7.\n\n```\n$notmath$\n```');
 const serialized=JSON.stringify(doc);expect(serialized).toContain('equation');expect(serialized).toContain('Cost $5 and $7.');expect(serialized).toContain('$notmath$');
});
