import {describe,it,expect,vi} from 'vitest'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const input={requestId:'request-1',prompt:'Summarize',note:{id:'note-1',title:'Notes',content:{type:'doc',content:[]}}}
const environment={AI_ALLOWED_USER_IDS:'owner',SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public-key',GROQ_API_KEY:'server-secret',JOENOTES_ACCESS_KEY:'hosted-ai-test-access-key',JOENOTES_ACCESS_SIGNING_SECRET:'hosted-ai-test-cookie-signing-secret-32-characters'}
async function accessCookie(){
  const {createAccessHandler}=require('../server/site-access.cjs')
  const res:any={headers:{},setHeader(k:string,v:string){this.headers[k]=v},status(){return this},json(){return this}}
  await createAccessHandler({environment})({method:'POST',headers:{host:'notes.test',origin:'https://notes.test'},body:{key:environment.JOENOTES_ACCESS_KEY}},res)
  return res.headers['Set-Cookie'].split(';')[0]
}
async function call(options:any={},body:any=input,method='POST',headers:any={authorization:'Bearer valid-token'}) {
  const {createHostedHandler}=require('../server/hosted-ai.cjs')
  const fetch=vi.fn(async (url:string)=>url.endsWith('/user')?new Response(JSON.stringify({id:'owner'})):new Response(JSON.stringify(true)))
  const request=vi.fn(async()=>({ok:true,reply:'Summary',blocks:[],placement:'reply',provider:'groq',model:'model'}))
  const service={request,cancel:vi.fn(),status:async()=>({available:true,providers:{groq:true,nvidia:false},secureStorage:true}),usage:()=>({updatedAt:null,providers:{}})}
  const handler=createHostedHandler({environment,fetch,createService:()=>service,...options})
  const req:any={method,headers:{cookie:await accessCookie(),...headers},body,once:vi.fn(),removeListener:vi.fn()}
  const res:any={headers:{},once(event:string,listener:()=>void){if(options.disconnect&&event==='close')queueMicrotask(listener)},removeListener:vi.fn(),setHeader(k:string,v:any){this.headers[k]=v},status(n:number){this.statusCode=n;return this},json(value:any){this.value=value;return this}}
  await handler(options.operation || 'request',req,res)
  return{res,fetch,request,service}
}
describe('hosted AI security boundary',()=>{
  it('validates signed-in users without requiring the old shared cookie',async()=>{
    for(const cookie of [undefined,'joenotes_access=forged',`${await accessCookie()}x`]){
      const {res,fetch,request}=await call({},input,'POST',{authorization:'Bearer valid-token',cookie})
      expect(res.statusCode).toBe(200);expect(fetch).toHaveBeenCalled();expect(request).toHaveBeenCalled()
    }
  })
  it('requires a session before reading notes or calling a provider',async()=>{
    const {res,fetch,request}=await call({},input,'POST',{})
    expect(res.statusCode).toBe(401);expect(fetch).not.toHaveBeenCalled();expect(request).not.toHaveBeenCalled()
  })
  it('verifies the token against Supabase, then atomically reserves a request',async()=>{
    const {res,fetch,request}=await call()
    expect(res.statusCode).toBe(200);expect(request).toHaveBeenCalledWith(input)
    expect(fetch.mock.calls[0][0]).toBe('https://example.supabase.co/auth/v1/user')
    expect(fetch.mock.calls[1][0]).toBe('https://example.supabase.co/rest/v1/rpc/consume_joenotes_ai_request')
    expect(JSON.stringify(res.value)).not.toContain('server-secret')
    expect(res.headers['Cache-Control']).toContain('no-store')
  })
  it('rejects invalid sessions and never trusts a supplied user id',async()=>{
    const fetch=vi.fn(async()=>new Response('{}',{status:401}))
    const {res,request}=await call({fetch},{...input,userId:'other-owner'})
    expect(res.statusCode).toBe(401);expect(request).not.toHaveBeenCalled();expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('fails closed when quota storage is unavailable',async()=>{
    const fetch=vi.fn(async(url:string)=>url.endsWith('/user')?new Response('{"id":"owner"}'):new Response('{}',{status:500}))
    const {res,request}=await call({fetch})
    expect(res.statusCode).toBe(503);expect(request).not.toHaveBeenCalled()
  })
  it('rejects exhausted quotas with a recoverable message',async()=>{
    const fetch=vi.fn(async(url:string)=>new Response(url.endsWith('/user')?'{"id":"owner"}':'false'))
    const {res,request}=await call({fetch})
    expect(res.statusCode).toBe(429);expect(request).not.toHaveBeenCalled()
  })
  it('validates document data before consuming a quota',async()=>{
    const {res,fetch,request}=await call({}, {...input,note:null})
    expect(res.statusCode).toBe(400);expect(fetch).toHaveBeenCalledTimes(1);expect(request).not.toHaveBeenCalled()
  })
  it('validates handwriting images before consuming quota and never fetches remote image URLs',async()=>{
    const {res,fetch,request}=await call({}, {...input,handwriting:{scope:'pages',pages:[{pageNumber:1,label:'Page 1',image:'https://private.example/image'}]}})
    expect(res.statusCode).toBe(400);expect(fetch).toHaveBeenCalledTimes(1);expect(request).not.toHaveBeenCalled()
  })
  it('bounds payloads and prompts',async()=>{
    const {res,request}=await call({}, {...input,prompt:'a'.repeat(20001)})
    expect(res.statusCode).toBe(413);expect(request).not.toHaveBeenCalled()
  })
  it('rejects cross-origin browser requests and unsupported methods',async()=>{
    expect((await call({},input,'POST',{authorization:'Bearer valid-token',origin:'https://evil.test',host:'joenotes.vercel.app'})).res.statusCode).toBe(403)
    expect((await call({},input,'DELETE')).res.statusCode).toBe(405)
  })
  it('does not expose internal failures',async()=>{
    const {res}=await call({fetch:async()=>{throw new Error('server-secret')}})
    expect(res.statusCode).toBe(503);expect(JSON.stringify(res.value)).not.toContain('server-secret')
  })
  it('limits the hosted assistant to the configured owner accounts',async()=>{
    const {res,fetch,request}=await call({environment:{...environment,AI_ALLOWED_USER_IDS:'different-owner'}})
    expect(res.statusCode).toBe(403);expect(fetch).toHaveBeenCalledTimes(1);expect(request).not.toHaveBeenCalled()
    expect((await call({environment:{...environment,AI_ALLOWED_USER_IDS:'owner'}})).res.statusCode).toBe(200)
    for(const list of [undefined,'',' , ']){
      const blocked=await call({environment:{...environment,AI_ALLOWED_USER_IDS:list,JOENOTES_AI_ALLOWED_EMAILS:'writer@example.test'},fetch:vi.fn(async()=>Response.json({id:'owner',email:'writer@example.test'}))});
      expect(blocked.res.statusCode).toBe(403);expect(blocked.request).not.toHaveBeenCalled();
    }
    expect((await call({environment:{...environment,JOENOTES_AI_ALLOWED_EMAILS:' owner@example.test, '}})).res.statusCode).toBe(403)
  })
  it('offers authenticated status and observed-only usage without spending quota',async()=>{
    for (const operation of ['status','usage']) {
      const {res,fetch,request}=await call({operation},undefined,'GET')
      expect(res.statusCode).toBe(200);expect(fetch).toHaveBeenCalledTimes(1);expect(request).not.toHaveBeenCalled()
    }
  })
  it('fails safely when environment configuration or provider keys are absent',async()=>{
    expect((await call({environment:{}})).res.statusCode).toBe(503)
    expect((await call({environment:{...environment,GROQ_API_KEY:''}})).res.statusCode).toBe(503)
  })
  it('rejects malformed, oversized, and excessive-history requests before quota',async()=>{
    for (const body of ['{invalid', {...input,history:Array(101).fill({role:'user',content:'a'})}, {...input,prompt:'a'.repeat(4*1024*1024+1)}]) {
      const {res,fetch}=await call({},body)
      expect([400,413]).toContain(res.statusCode);expect(fetch).toHaveBeenCalledTimes(1)
    }
    expect((await call({},input,'POST',{authorization:'Bearer valid-token','content-length':'5000000'})).res.statusCode).toBe(413)
  })
  it('runs the actual validated AI service using server keys without touching native credentials',async()=>{
    const {createAIService}=require('../desktop/ai-service.cjs')
    const providerCalls:any[]=[]
    const fetch=vi.fn(async(url:string,options:any)=>{
      if(url.endsWith('/user'))return new Response('{"id":"owner"}')
      if(url.includes('/rpc/'))return new Response('true')
      providerCalls.push(options)
      return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({reply:'A real summary',placement:'append',blocks:[{type:'paragraph',content:[{type:'text',text:'Summary inserted'}]}]})}}]}))
    })
    const {res}=await call({fetch,createService:createAIService})
    expect(res.statusCode).toBe(200);expect(res.value.reply).toBe('A real summary')
    expect(res.value.blocks[0].content[0].text).toBe('Summary inserted')
    expect(providerCalls[0].headers.Authorization).toBe('Bearer server-secret')
    expect(providerCalls[0].signal).toBeInstanceOf(AbortSignal)
    expect(JSON.stringify(res.value)).not.toContain('server-secret')
  })
  it('cancels provider work when the browser disconnects',async()=>{
    let resolve:any
    const cancel=vi.fn(()=>resolve({ok:false,message:'Stopped.'}))
    const createService=()=>({request:()=>new Promise(value=>{resolve=value}),cancel})
    const {res}=await call({disconnect:true,createService})
    expect(cancel).toHaveBeenCalledWith('request-1');expect(res.value.message).toBe('Stopped.')
  })
})
