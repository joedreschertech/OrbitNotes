import {afterEach,describe,expect,it,vi} from 'vitest';

afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
const host='notes.supabase.co';
describe('account-specific browser workspace',()=>{
 it('preserves original storage keys when the desktop app has not entered a browser account',async()=>{
  const scope=await import('./browser-account');
  expect(scope.accountKey('vault')).toBe('vault');
  expect(scope.isBrowserAccount()).toBe(false);
  expect(scope.matchesBrowserAccount(host,null)).toBe(true);
 });
 it('keeps pending saves in one immutable namespace until the page is reloaded',async()=>{
  const scope=await import('./browser-account');
  scope.setBrowserAccount(host,'a');
  scope.setBrowserAccount(host,'a');
  expect(scope.isBrowserAccount()).toBe(true);
  expect(scope.matchesBrowserAccount(host,'a')).toBe(true);
  expect(scope.matchesBrowserAccount(host,null)).toBe(false);
  expect(scope.matchesBrowserAccount(host,'b')).toBe(false);
  expect(scope.matchesBrowserAccount('another.supabase.co','a')).toBe(false);
  expect(()=>scope.setBrowserAccount(host,'b')).toThrow();
  expect(scope.accountKey('vault')).not.toBe('vault');
  for(const [other,user] of [[host,'b'],['another.supabase.co','a']]){
   vi.resetModules();
   const next=await import('./browser-account');
   next.setBrowserAccount(other,user);
   expect(next.accountKey('vault')).not.toBe(scope.accountKey('vault'));
  }
 });
 it('rejects incomplete identities',async()=>{
  const scope=await import('./browser-account');
  expect(()=>scope.setBrowserAccount(host,'')).toThrow();
  expect(()=>scope.setBrowserAccount('','user')).toThrow();
 });
 it('isolates identical note IDs between users and ignores old unscoped chats',async()=>{
  vi.stubGlobal('window',{});
  const storage=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value)});
  const history=await import('../ai-history');
  await history.writeChatHistory([history.createChat('welcome','Local only')]);
  for(const id of ['a','b','a']){
   vi.resetModules();
   const account=await import('./browser-account');
   account.setBrowserAccount(host,id);
   const chats=await import('../ai-history');
   const read=await chats.readChatHistory();
   if(storage.size===3)expect(read.map(item=>item.noteTitle)).toEqual(['a']);
   else expect(read).toEqual([]);
   await chats.writeChatHistory([chats.createChat('welcome',id)]);
  }
 });
 it('reuses the auth client and blocks requests for another user',async()=>{
  const account=await import('./browser-account');
  const transport=await import('./transport');
  account.setBrowserAccount(host,'a');
  const config={url:'https://'+host,publishableKey:'sb_publishable_example'};
  const client=transport.createCloudClient(config);
  try{
   expect(transport.createCloudClient({...config})).toBe(client);
   vi.spyOn(client.auth,'getSession').mockResolvedValue({data:{session:{user:{id:'b'}} as never},error:null});
   await expect(transport.getCloudAISession()).rejects.toThrow('account changed');
  }finally{client.auth.stopAutoRefresh();transport.releaseCloudClient(client);}
 });
});
