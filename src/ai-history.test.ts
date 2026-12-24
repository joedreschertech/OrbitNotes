import {afterEach,describe,it,expect,vi} from 'vitest';
import {createChat,addChatMessage,parseChatHistory,chatTitle,readChatHistory,writeChatHistory} from './ai-history';
afterEach(()=>vi.unstubAllGlobals());
describe('assistant history',()=>{
 it('preserves long prompts and successful turns immutably',()=>{
  const chat=createChat('note','Economics');const text='Long request '.repeat(2000);
  const updated=addChatMessage(chat,{id:'u',role:'user',content:text});
  expect(chat.messages).toHaveLength(0);expect(updated.messages[0].content).toBe(text);
  expect(parseChatHistory(JSON.stringify([updated]))[0].messages[0].content).toBe(text);
 });
 it('validates imported history and derives readable titles',()=>{
  expect(parseChatHistory('bad')).toEqual([]);expect(parseChatHistory([{id:'x'}])).toEqual([]);
  const chat=addChatMessage(createChat('n','Note'),{id:'m',role:'user',content:'Explain\n  supply and demand'});
  expect(chatTitle(chat)).toBe('Explain supply and demand');
  expect(parseChatHistory([chat,{...chat,id:'bad',messages:[{role:'system',content:'bad'}]}])).toHaveLength(1);
 });
 it('persists browser history without private editor snapshots',async()=>{
  let saved='';vi.stubGlobal('window',{});vi.stubGlobal('localStorage',{setItem:(_key:string,value:string)=>{saved=value;},getItem:()=>saved});
  const chat=addChatMessage(createChat('n','Note'),{id:'a',role:'assistant',content:'Answer',context:{noteId:'n',content:{type:'doc',content:[{type:'text',text:'Private note'}]}}});
  await writeChatHistory([chat]);expect(saved).not.toContain('Private note');expect((await readChatHistory())[0].messages[0].content).toBe('Answer');expect(chat.messages[0].context).toBeDefined();
 });
 it('uses desktop storage and surfaces disk failures',async()=>{
  const chat=createChat('n','Note');const write=vi.fn(async()=>({ok:true}));vi.stubGlobal('window',{joeDesktop:{readAIHistory:async()=>[chat],writeAIHistory:write}});
  expect(await readChatHistory()).toEqual([chat]);await writeChatHistory([chat]);expect(write).toHaveBeenCalledWith(JSON.stringify([chat]));
  write.mockResolvedValue({ok:false});await expect(writeChatHistory([chat])).rejects.toThrow('Unable to save chat history.');
 });
});
