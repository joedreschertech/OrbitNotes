import {describe,it,expect,vi} from 'vitest';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=';
const input={requestId:'vision-1',prompt:'Read page 2',note:{id:'book',title:'Notebook',content:{type:'doc',content:[]}},handwriting:{scope:'pages',pages:[{pageNumber:2,label:'Page 2',image}]}};
describe('handwriting vision boundary',()=>{
 it('rejects remote URLs, malformed pixels and excessive pages',()=>{
  const {validateHandwriting}=require('../desktop/ai-vision.cjs');
  expect(validateHandwriting(input.handwriting).pages).toHaveLength(1);
  for(const bad of [{scope:'pages',pages:[]},{scope:'pages',pages:Array(9).fill(input.handwriting.pages[0])},{...input.handwriting,pages:[{...input.handwriting.pages[0],image:'https://private.example/image'}]},{...input.handwriting,pages:[{...input.handwriting.pages[0],image:'data:image/png;base64,YmFk'}]}])expect(()=>validateHandwriting(bad)).toThrow();
 });
 it('sends actual image pixels and page labels only to the fixed provider endpoint',async()=>{
  const {requestHandwritingVision}=require('../desktop/ai-vision.cjs');
  const fetch=vi.fn(async()=>new Response(JSON.stringify({choices:[{message:{content:'Page 2 reads x = 7.'}}]})));
  const result=await requestHandwritingVision(input,{keys:{groq:'private-key'},fetch,signal:new AbortController().signal});
  expect(result.ok).toBe(true);expect(result.placement).toBe('reply');expect(result.reply).toContain('x = 7');
  const [url,options]=fetch.mock.calls[0] as any;expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
  const body=JSON.parse(options.body),content=body.messages.at(-1).content;
  expect(content.some((part:any)=>part.image_url?.url===image)).toBe(true);expect(content.some((part:any)=>part.text?.includes('Page 2'))).toBe(true);expect(JSON.stringify(result)).not.toContain('private-key');
 });
 it('fails clearly when vision is unavailable and does not pretend to read handwriting',async()=>{
  const {requestHandwritingVision}=require('../desktop/ai-vision.cjs');
  const fetch=vi.fn(async()=>new Response('{}',{status:503}));
  const result=await requestHandwritingVision(input,{keys:{groq:'key'},fetch,signal:new AbortController().signal});
  expect(result.ok).toBe(false);expect(result.message).toContain('handwriting');expect(result.retryable).toBe(true);
  expect((await requestHandwritingVision(input,{keys:{},fetch})).ok).toBe(false);
 });
 it('batches page images within the provider limit and preserves all page labels',async()=>{
  const {requestHandwritingVision}=require('../desktop/ai-vision.cjs');
  const fetch=vi.fn(async()=>new Response(JSON.stringify({choices:[{message:{content:'Read attached pages.'}}]})));
  const pages=Array.from({length:8},(_,i)=>({...input.handwriting.pages[0],pageNumber:i+1,label:`Page ${i+1}`}));
  const result=await requestHandwritingVision({...input,handwriting:{scope:'pages',pages}},{keys:{groq:'private-key'},fetch});
  expect(result.ok).toBe(true);expect(fetch).toHaveBeenCalledTimes(4);
  expect(fetch.mock.calls.map((call:any)=>JSON.parse(call[1].body).messages.at(-1).content.filter((p:any)=>p.type==='image_url').length)).toEqual([2,2,2,2]);
  expect(result.scope.title).toContain('1, 2, 3, 4, 5, 6, 7, 8');
 });
});
