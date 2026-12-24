import {afterEach,describe,it,expect,vi} from 'vitest';
vi.mock('./cloud/transport',()=>({getCloudAISession:vi.fn()}));
import {getCloudAISession} from './cloud/transport';
import {aiClient} from './ai-client';
const session=vi.mocked(getCloudAISession);
const input={requestId:'test',prompt:'Explain',note:{id:'note',title:'Test',content:{type:'doc'}}};
afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks();});
describe('hosted AI client',()=>{
 it('retains native AI and usage APIs',async()=>{
  const requestAI=vi.fn(async()=>({ok:false as const,message:'native'}));vi.stubGlobal('window',{joeDesktop:{requestAI}});
  expect(await aiClient.request(input)).toEqual({ok:false,message:'native'});expect(requestAI).toHaveBeenCalledWith(input);
 });
 it('requires sign in before sending any note to the server',async()=>{
  vi.stubGlobal('window',{});session.mockResolvedValue(null);const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
  expect(await aiClient.request(input)).toMatchObject({ok:false,message:expect.stringContaining('Sign in')});expect(fetch).not.toHaveBeenCalled();
 });
 it('uses same-origin bearer authentication and preserves structured responses',async()=>{
  vi.stubGlobal('window',{});session.mockResolvedValue({access_token:'private-token',user:{id:'owner'}});
  const result={ok:true,reply:'Answer',blocks:[{type:'paragraph'}],placement:'append',provider:'groq',model:'test'};
  const fetch=vi.fn(async()=>({ok:true,json:async()=>result}));vi.stubGlobal('fetch',fetch);
  expect(await aiClient.request(input)).toEqual(result);expect(fetch).toHaveBeenCalledWith('/api/ai/request',expect.objectContaining({method:'POST',credentials:'same-origin',headers:expect.objectContaining({Authorization:'Bearer private-token'}),body:JSON.stringify(input)}));
 });
 it('preserves actionable authentication and rate-limit errors',async()=>{
  vi.stubGlobal('window',{});session.mockResolvedValue({access_token:'token',user:{id:'owner'}});
  vi.stubGlobal('fetch',vi.fn(async()=>({ok:false,json:async()=>({ok:false,message:'Please sign in again.',retryable:false})})));
  expect(await aiClient.request(input)).toMatchObject({ok:false,message:'Please sign in again.'});
 });
 it('removes large embedded image sources from hosted requests without changing the local insertion snapshot',async()=>{
  vi.stubGlobal('window',{});session.mockResolvedValue({access_token:'token',user:{id:'owner'}});
  const source=`data:image/png;base64,${'A'.repeat(2400000)}`;
  const image={type:'image',attrs:{src:source,alt:'Supply and demand graph',width:600}};
  const request={...input,note:{...input.note,content:{type:'doc',content:[image,image]}},selection:{from:1,to:2,text:'Supply and demand graph',kind:'image' as const,content:[image]}};
  const fetch=vi.fn(async(_url:string,_options:RequestInit)=>({ok:true,json:async()=>({ok:true,reply:'Answer',placement:'reply',provider:'groq',model:'test'})}));vi.stubGlobal('fetch',fetch);
  expect(JSON.stringify(request).length).toBeGreaterThan(4*1024*1024);await aiClient.request(request);
  const body=fetch.mock.calls[0][1].body as string;expect(body.length).toBeLessThan(2000);expect(body).not.toContain(source);
  const sent=JSON.parse(body);expect(sent.note.content.content[0].attrs.alt).toBe('Supply and demand graph');expect(sent.selection.content[0].attrs.alt).toBe('Supply and demand graph');expect(sent.selection.from).toBe(1);expect(sent.selection.to).toBe(2);
  expect(request.note.content.content[0]).toBe(image);expect(request.selection.content[0]).toBe(image);expect(image.attrs.src).toBe(source);
 });
 it('discards a response if the account changed while waiting',async()=>{
  vi.stubGlobal('window',{});session.mockResolvedValueOnce({access_token:'a',user:{id:'a'}}).mockResolvedValue({access_token:'b',user:{id:'b'}});
  vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({ok:true,reply:'Private A answer'})})));
  expect(await aiClient.request(input)).toMatchObject({ok:false,message:expect.stringContaining('account changed')});
 });
 it('cancels pending hosted requests without retaining note content',async()=>{
  vi.stubGlobal('window',{});session.mockResolvedValue({access_token:'token',user:{id:'owner'}});
  let started!:()=>void;const ready=new Promise<void>(resolve=>{started=resolve;});
  vi.stubGlobal('fetch',vi.fn((_url,options:RequestInit)=>new Promise((_resolve,reject)=>{options.signal?.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')));started();})));
  const pending=aiClient.request(input);await ready;await aiClient.cancel('test');expect(await pending).toMatchObject({ok:false,message:'Stopped.'});
 });
 it('fetches status and observed usage without exposing provider keys',async()=>{
  vi.stubGlobal('window',{});session.mockResolvedValue({access_token:'token',user:{id:'owner'}});
  const fetch=vi.fn(async(_url:string)=>({ok:true,json:async()=>({available:true,providers:{groq:true,nvidia:false},secureStorage:true})}));vi.stubGlobal('fetch',fetch);
  expect((await aiClient.status()).available).toBe(true);await aiClient.usage();expect(fetch.mock.calls.map(call=>call[0])).toEqual(['/api/ai/status','/api/ai/usage']);
 });
});
