import {it,expect,afterEach} from 'vitest';
import {createRequire} from 'node:module';
import {mkdtempSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
const require=createRequire(import.meta.url);
const {readAIHistory,writeAIHistory}=require('../desktop/ai-history.cjs');
const dirs:string[]=[];const directory=()=>{const d=mkdtempSync(join(tmpdir(),'joenotes-history-'));dirs.push(d);return d;};
afterEach(()=>dirs.splice(0).forEach(d=>rmSync(d,{recursive:true,force:true})));
const threads=[{id:'chat1',noteId:'note1',noteTitle:'Economics',updatedAt:1,messages:[{id:'m1',role:'user',content:'x'.repeat(9000)},{id:'m2',role:'assistant',content:'Explanation'}]}];
it('saves and reloads long chat history separately from notes with private permissions',()=>{
 const d=directory();expect(readAIHistory(d)).toEqual([]);expect(writeAIHistory(d,JSON.stringify(threads))).toEqual({ok:true});expect(readAIHistory(d)).toEqual(threads);expect(statSync(join(d,'ai-history.json')).mode&0o777).toBe(0o600);
});
it('rejects malformed history without replacing valid saved conversations',()=>{
 const d=directory();writeAIHistory(d,JSON.stringify(threads));const raw=readFileSync(join(d,'ai-history.json'),'utf8');
 for(const value of ['{}','bad',JSON.stringify([{...threads[0],messages:[{id:'bad',role:'system',content:'bad'}]}])])expect(writeAIHistory(d,value).ok).toBe(false);
 expect(readFileSync(join(d,'ai-history.json'),'utf8')).toBe(raw);
});
it('preserves an unreadable history file when a new chat is saved',()=>{
 const d=directory();writeFileSync(join(d,'ai-history.json'),'damaged original');
 expect(readAIHistory(d)).toEqual([]);expect(writeAIHistory(d,JSON.stringify(threads)).ok).toBe(false);
 expect(readFileSync(join(d,'ai-history.json'),'utf8')).toBe('damaged original');
});
