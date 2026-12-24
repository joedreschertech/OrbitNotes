import { describe, it, expect, afterEach } from 'vitest'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const require = createRequire(import.meta.url)
const directories: string[] = []
const directory = () => { const d = mkdtempSync(join(tmpdir(), 'joenotes-ai-')); directories.push(d); return d }
const secure = { isEncryptionAvailable: () => true, encryptString: (s: string) => Buffer.from(s).map(b => b ^ 91), decryptString: (b: Buffer) => Buffer.from(b).map(v => v ^ 91).toString() }
const input = (prompt = 'Summarize this') => ({ requestId: crypto.randomUUID(), prompt, note: { id: 'note', title: 'Title', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Private notes' }] }] } } })
const answer = { reply: 'Done', placement: 'reply', blocks: [] }
const response = (value: unknown = answer) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] }), { status: 200 })
afterEach(() => directories.splice(0).forEach(d => rmSync(d, { recursive: true, force: true })))
describe('desktop AI boundary', () => {
  it('requests native formatting and separates replacement content from conversational commentary', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let system = ''
    const blocks = [{type:'paragraph',content:[{type:'text',text:'Corrected text',marks:[{type:'bold'}]}]}]
    const service = createAIService({directory:directory(),safeStorage:secure,fetch:async (_:string,options:RequestInit)=>{
      system=JSON.parse(options.body as string).messages[0].content
      return response({reply:'I corrected the typos.',placement:'replaceSelection',blocks})
    }})
    await service.configure({groq:'private-value'})
    const result=await service.request({...input('Fix typos and format my highlighted text.'),selection:{from:1,to:5,text:'wrong txt'}})
    expect(system).toContain('Never put conversational introductions')
    expect(system).toContain('marks:[{type:"bold"}]')
    expect(result.blocks).toEqual(blocks)
    expect(JSON.stringify(result.blocks)).not.toContain('I corrected')
  })
  it('refreshes both configured providers with synthetic probes and preserves unknown quotas', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const calls: {url:string,body:any}[] = []
    const service = createAIService({directory:directory(),safeStorage:secure,fetch:async(url:string,options:RequestInit)=> {
      calls.push({url,body:JSON.parse(options.body as string)})
      return new Response('{}',{headers:url.includes('groq')?{'x-ratelimit-limit-requests':'1000','x-ratelimit-remaining-requests':'700','x-ratelimit-reset-requests':'90s'}:{}})
    }})
    await service.configure({groq:'private-groq',nvidia:'private-nvidia'})
    const result = await service.refreshUsage()
    expect(calls).toHaveLength(2)
    expect(result.providers.groq.remainingFraction).toBe(.7)
    expect(result.providers.nvidia.remainingFraction).toBeNull()
    for(const call of calls) {
      expect(call.body).toEqual({model:'openai/gpt-oss-20b',max_tokens:16,messages:[{role:'user',content:'Reply OK.'}]})
      expect(JSON.stringify(call.body)).not.toContain('Private notes')
    }
    await service.refreshUsage(); expect(calls).toHaveLength(2)
  })
  it('deduplicates in-flight usage refreshes and never probes without a connection', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let finish!: (value:Response)=>void; let calls = 0
    const service = createAIService({directory:directory(),safeStorage:secure,fetch:()=> {calls++; return new Promise<Response>(resolve=>{finish=resolve})}})
    await service.refreshUsage(); expect(calls).toBe(0)
    await service.configure({groq:'private-groq'})
    const first = service.refreshUsage(), second = service.refreshUsage()
    expect(calls).toBe(1)
    finish(new Response('{}'))
    await Promise.all([first,second]); expect(calls).toBe(1)
  })
  it('ignores refresh observations from replaced credentials without blocking normal requests', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let finish!: (value:Response)=>void; let calls = 0
    const service = createAIService({directory:directory(),safeStorage:secure,fetch:()=> {
      calls++; return calls===1?new Promise<Response>(resolve=>{finish=resolve}):Promise.resolve(response())
    }})
    await service.configure({groq:'original-groq'})
    const pending = service.refreshUsage()
    await service.configure({groq:'replacement-groq'})
    finish(new Response('{}',{status:429,headers:{'retry-after':'90'}})); await pending
    expect(service.usage().providers.groq.remainingFraction).toBeNull()
    expect((await service.request(input('hi'))).ok).toBe(true)
    expect(calls).toBe(2)
  })
  it('keeps available usage when one refresh probe fails', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const service = createAIService({directory:directory(),safeStorage:secure,fetch:async(url:string)=> {
      if(url.includes('nvidia')) throw new Error('Offline')
      return new Response('{}',{headers:{'x-ratelimit-limit-requests':'100','x-ratelimit-remaining-requests':'80','x-ratelimit-reset-requests':'1m'}})
    }})
    await service.configure({groq:'private-groq',nvidia:'private-nvidia'})
    const result = await service.refreshUsage()
    expect(result.providers.groq.remainingFraction).toBe(.8)
    expect(result.providers.nvidia.remainingFraction).toBeNull()
  })
  it('clears usage on successful provider replacement/removal and retains other accounts', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const events: any[] = []; let groqRejects = false
    const service = createAIService({ directory:directory(),safeStorage:secure,onUsage:(s: any)=>events.push(s),fetch:async(url:string)=> {
      if(groqRejects && url.includes('groq')) return new Response('{}',{status:400})
      return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(answer)}}]}),{headers:{'x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'25'}})
    } })
    await service.configure({groq:'original-groq',nvidia:'original-nvidia'})
    await service.request(input('hi')); groqRejects = true; await service.request(input('hi'))
    // An unrelated rejected request does not erase the last reported quota.
    expect(service.usage().providers.groq.remainingFraction).toBe(.25)
    expect(service.usage().providers.nvidia.remainingFraction).toBe(.25)
    groqRejects = false; await service.request(input('hi'))
    await service.configure({groq:'replacement-groq'})
    expect(service.usage().providers.groq.remainingFraction).toBeNull()
    expect(service.usage().providers.nvidia.remainingFraction).toBe(.25)
    expect(events.at(-1).providers.groq.models).toEqual([])
    await service.configure({nvidia:''})
    expect(service.usage().providers.nvidia.remainingFraction).toBeNull()
    await service.request(input('hi')); const before = events.length
    expect((await service.configure({groq:'bad'})).ok).toBe(false)
    expect(service.usage().providers.groq.remainingFraction).toBe(.25)
    expect(events).toHaveLength(before)
  })
  it('publishes provider headers and actual tokens for every fallback attempt', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const events: any[] = []
    const service = createAIService({ directory: directory(), safeStorage: secure, onUsage:(snapshot: any)=>events.push(snapshot), fetch: async (url: string) => {
      if (url.includes('groq')) return new Response('{}', {status:429,headers:{'retry-after':'5'}})
      return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(answer)}}],usage:{total_tokens:42}}),{status:200,headers:{'x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'65','x-ratelimit-reset-tokens':'10s'}})
    } })
    await service.configure({groq:'private-groq',nvidia:'private-nvidia'})
    events.splice(0)
    expect((await service.request(input('hi'))).ok).toBe(true)
    expect(events).toHaveLength(5)
    expect(service.usage().providers.groq.state).toBe('limited')
    expect(service.usage().providers.nvidia.remainingFraction).toBe(.65)
    expect(service.usage().providers.nvidia.totalTokens).toBe(42)
    expect(JSON.stringify(events)).not.toContain('private-')
  })
  it('reads cached usage without opening credential storage', () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const unavailable = {isEncryptionAvailable:()=>{throw new Error('Must not open Keychain')}}
    const service = createAIService({directory:directory(),safeStorage:unavailable})
    expect(service.usage().providers.groq.remainingFraction).toBeNull()
  })
  it('does not restore an old account balance from an in-flight response after replacement', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let finish: ((response:Response)=>void) | undefined
    const service = createAIService({directory:directory(),safeStorage:secure,fetch:()=>new Promise<Response>(resolve=>{finish=resolve})})
    await service.configure({groq:'original-groq'})
    const pending = service.request(input('hi'))
    await service.configure({groq:'replacement-groq'})
    finish!(new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(answer)}}],usage:{total_tokens:99}}),{headers:{'x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'25'}}))
    expect((await pending).ok).toBe(true)
    expect(service.usage().providers.groq.remainingFraction).toBeNull()
    expect(service.usage().providers.groq.totalTokens).toBe(0)
  })
  it('keeps cooldowns separate for providers serving the same model ID', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const attempts: Array<{ provider: string; model: string }> = []
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (url: string, options: RequestInit) => {
      const model = JSON.parse(options.body as string).model, provider = url.includes('groq') ? 'groq' : 'nvidia'
      attempts.push({ provider, model })
      return provider === 'groq' ? new Response('{}', { status: 429 }) : response()
    } })
    await service.configure({ groq: 'private-groq', nvidia: 'private-nvidia' })
    expect((await service.request(input())).ok).toBe(true)
    expect(attempts.at(-1)).toEqual({ provider: 'nvidia', model: 'openai/gpt-oss-20b' })
    expect((await service.request(input())).ok).toBe(true)
    expect(attempts.filter(attempt => attempt.provider === 'groq')).toHaveLength(3)
    expect(attempts.at(-1)).toEqual({ provider: 'nvidia', model: 'openai/gpt-oss-20b' })
  })
  it.each([400, 422])('does not put a model on cooldown for request-specific rejection (%s)', async status => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const models: string[] = []; let rejecting = true
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, options: RequestInit) => { models.push(JSON.parse(options.body as string).model); return rejecting ? new Response('private note detail', { status }) : response() } })
    await service.configure({ groq: 'private-value' })
    const first = await service.request(input())
    expect(first.ok).toBe(false); expect(first.failureReasons).toEqual(['request_rejected'])
    expect(first.message).toContain('rejected'); expect(JSON.stringify(first)).not.toContain('private note detail')
    rejecting = false
    expect((await service.request(input())).ok).toBe(true)
    expect(models.at(-1)).toBe('openai/gpt-oss-20b')
  })
  it('preserves safe failure categories while rate-limited models cool down', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let calls = 0
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async () => { calls++; return new Response('secret quota detail', { status: 429 }) } })
    await service.configure({ groq: 'private-value' })
    const first = await service.request(input()), second = await service.request(input())
    expect(first.failureReasons).toEqual(['rate_limit']); expect(second.failureReasons).toEqual(['rate_limit'])
    expect(second.message).toContain('rate limit'); expect(calls).toBe(3)
    expect(JSON.stringify(second)).not.toContain('secret')
  })
  it('distinguishes invalid model output from unavailable connections', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async () => response({ private: 'malformed' }) })
    await service.configure({ groq: 'private-value' })
    const result = await service.request(input())
    expect(result.failureReasons).toEqual(['invalid_response']); expect(result.message).toContain('invalid response')
    expect(JSON.stringify(result)).not.toContain('malformed')
  })
  it('uses a small output budget only for standalone social messages', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const budgets: number[] = []
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, options: RequestInit) => { budgets.push(JSON.parse(options.body as string).max_tokens); return response() } })
    await service.configure({ groq: 'private-value' })
    await service.request(input('Hi!')); await service.request(input('Hi, explain my notes'))
    expect(budgets).toEqual([512, 6000])
  })
  it('answers standalone greetings in one small request even on a huge note and conversation', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const bodies: any[] = []
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, o: RequestInit) => { bodies.push(JSON.parse(o.body as string)); return response() } })
    await service.configure({ groq: 'private-value' })
    const value = input('Hi!')
    value.note.content.content[0].content[0].text = 'Private microeconomics '.repeat(9000)
    expect((await service.request({ ...value, history: [{ role: 'user', content: 'Earlier question '.repeat(9000) }] })).ok).toBe(true)
    expect(bodies).toHaveLength(1)
    expect(JSON.stringify(bodies[0])).not.toContain('Private microeconomics')
    expect(JSON.stringify(bodies[0])).not.toContain('Earlier question')
    expect(JSON.stringify(bodies[0]).length).toBeLessThan(6000)
    bodies.length = 0
    expect((await service.request(input('Hi, explain my notes'))).ok).toBe(true)
    expect(JSON.stringify(bodies[0])).toContain('Private notes')
  })
  it('reuses note digests across questions and reads only changed passages after edits', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const bodies: any[] = []
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, o: RequestInit) => { bodies.push(JSON.parse(o.body as string)); return response({ ...answer, reply: 'Read: ' + JSON.parse(JSON.parse(o.body as string).messages.at(-1).content).reference?.text?.slice(-80) }) } })
    await service.configure({ groq: 'private-value' })
    const value = input('Explain the conclusion')
    value.note.content.content[0].content[0].text = Array.from({ length: 4000 }, (_, index) => `Stable economics passage ${index}. `).join('') + 'LATEST_OLD'
    expect((await service.request(value)).ok).toBe(true)
    const firstCalls = bodies.length
    expect(firstCalls).toBeGreaterThan(3)
    bodies.length = 0
    expect((await service.request({ ...value, requestId: crypto.randomUUID(), prompt: 'Explain this another way' })).ok).toBe(true)
    expect(bodies).toHaveLength(1)
    expect(JSON.stringify(bodies[0])).toContain('Explain this another way')
    bodies.length = 0
    const updated = { ...value, requestId: crypto.randomUUID(), note: { ...value.note, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: value.note.content.content[0].content[0].text.replace('LATEST_OLD', 'LATEST_NEW') }] }] } } }
    expect((await service.request(updated)).ok).toBe(true)
    expect(bodies.length).toBeLessThan(firstCalls)
    expect(bodies).toHaveLength(2)
    expect(JSON.stringify(bodies.at(-1))).toContain('LATEST_NEW')
    expect(JSON.stringify(bodies.at(-1))).not.toContain('LATEST_OLD')
    bodies.length = 0
    expect((await service.request({ ...updated, requestId: crypto.randomUUID(), selection: { from: 1, to: 8, text: 'Only my selected table' } })).ok).toBe(true)
    expect(bodies).toHaveLength(1)
    expect(JSON.stringify(bodies[0])).toContain('Only my selected table')
    expect(JSON.stringify(bodies[0])).not.toContain('Stable economics')
  })
  it('does not remember failed context reads and still allows cancellation with warm memory', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let calls = 0, empty = true, block = false
    let started!: () => void
    const ready = new Promise<void>(resolve => { started = resolve })
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, o: RequestInit) => {
      calls++
      if (block) { started(); return new Promise((_, reject) => o.signal?.addEventListener('abort', () => reject(new Error('stop')))) }
      return response({ ...answer, reply: empty ? '' : 'Faithful digest' })
    } })
    await service.configure({ groq: 'private-value' })
    const value = input('Explain these notes')
    value.note.content.content[0].content[0].text = 'Economic information '.repeat(5000)
    expect((await service.request(value)).ok).toBe(false)
    expect(calls).toBe(1)
    empty = false
    expect((await service.request({ ...value, requestId: crypto.randomUUID() })).ok).toBe(true)
    const before = calls
    block = true
    const current = { ...value, requestId: crypto.randomUUID() }, pending = service.request(current)
    await ready
    service.cancel(current.requestId)
    expect((await pending).cancelled).toBe(true)
    expect(calls - before).toBe(1)
  })
  it('encrypts keys at rest, restricts permissions, and never returns keys', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const d = directory(), service = createAIService({ directory: d, safeStorage: secure })
    const result = await service.configure({ groq: 'groq-private-credential' })
    expect(result.ok).toBe(true)
    expect(readFileSync(join(d, 'ai-credentials.json'), 'utf8')).not.toContain('groq-private-credential')
    expect(statSync(join(d, 'ai-credentials.json')).mode & 0o777).toBe(0o600)
    expect(JSON.stringify(await service.status())).not.toContain('private-credential')
  })
  it('rejects plaintext fallback and works without configured keys', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const service = createAIService({ directory: directory(), safeStorage: { isEncryptionAvailable: () => false } })
    expect((await service.configure({ groq: 'private-value' })).ok).toBe(false)
    expect((await service.request(input())).ok).toBe(false)
  })
  it('routes simple tasks quickly and chart requests to the stronger model', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const models: string[] = []
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, o: RequestInit) => { models.push(JSON.parse(o.body as string).model); return response() } })
    await service.configure({ groq: 'private-value' })
    expect((await service.request(input())).ok).toBe(true)
    expect((await service.request(input('Create a chart of demand'))).ok).toBe(true)
    expect(models).toEqual(['openai/gpt-oss-20b', 'openai/gpt-oss-120b'])
  })
  it('silently falls back across providers on quota and skips model cooldowns', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const calls: string[] = []
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (url: string) => { calls.push(url); return url.includes('groq') ? new Response('{}', { status: 429, headers: { 'retry-after': '60' } }) : response() } })
    await service.configure({ groq: 'private-groq', nvidia: 'private-nvidia' })
    const result = await service.request(input())
    expect(result.ok).toBe(true); expect(result.provider).toBe('nvidia')
    const before = calls.filter(x => x.includes('groq')).length
    await service.request(input())
    expect(calls.filter(x => x.includes('groq')).length).toBe(before)
  })
  it('falls back on invalid JSON and rejects dangerous document output', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let count = 0
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async () => ++count === 1 ? response({ ...answer, blocks: [{ type: 'script', text: 'bad' }], placement: 'append' }) : response() })
    await service.configure({ groq: 'private-value' })
    expect((await service.request(input())).ok).toBe(true); expect(count).toBe(2)
  })
  it('never leaks provider messages and retains unavailable prompts in the UI', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async () => new Response('secret provider error', { status: 500 }) })
    await service.configure({ groq: 'private-value' })
    const result = await service.request(input())
    expect(result.ok).toBe(false); expect(result.retryable).toBe(true); expect(JSON.stringify(result)).not.toContain('secret')
  })
  it('cancels in-flight requests without falling through to another model', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let started!: () => void
    const ready = new Promise<void>(r => { started = r })
    let calls = 0
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, o: RequestInit) => { calls++; started(); return new Promise((_, reject) => o.signal?.addEventListener('abort', () => reject(new Error('aborted')))) } })
    await service.configure({ groq: 'private-value' })
    const request = input(), pending = service.request(request)
    await ready; service.cancel(request.requestId)
    expect((await pending).cancelled).toBe(true); expect(calls).toBe(1)
  })
  it('accepts long messages and excludes unrelated context when selection is supplied', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let body = ''
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, o: RequestInit) => { body = o.body as string; return response() } })
    await service.configure({ groq: 'private-value' })
    expect((await service.request(input('x'.repeat(8001)))).ok).toBe(true)
    await service.request({ ...input(), selection: { from: 1, to: 4, text: 'Only selection' } })
    expect(body).toContain('Only selection'); expect(body).not.toContain('Private notes')
  })
  it('preserves selected equation and chart data without sending the rest of the note', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let sent: any
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, o: RequestInit) => { sent = JSON.parse(JSON.parse(o.body as string).messages[1].content); return response() } })
    await service.configure({ groq: 'private-value' })
    const content = [{ type: 'equation', attrs: { latex: '\\frac{P}{Q}' } }, { type: 'chart', attrs: { data: { title: 'Demand', categories: ['1', '2'], series: [{ name: 'Demand', values: [9, 7] }] } } }]
    expect((await service.request({ ...input(), selection: { from: 1, to: 3, text: 'Demand equation', content } })).ok).toBe(true)
    expect(JSON.parse(sent.reference).selection).toEqual({ text: 'Demand equation', content })
    expect(JSON.stringify(sent)).not.toContain('Private notes')
    expect((await service.request({ ...input(), selection: { from: 1, to: 3, text: 'Selected', content: {} } })).retryable).toBe(false)
    expect((await service.request({ ...input(), selection: { from: 1, to: 3, text: 'Selected', content: [{ type: 'text', text: 'x'.repeat(60000) }] } })).ok).toBe(true)
  })
  it('does not reject a short prompt when the note contains a large embedded image', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let sent = ''
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, o: RequestInit) => { sent = o.body as string; return response() } })
    await service.configure({ groq: 'private-value' })
    const value = input('Summarize')
    value.note.content.content.push({ type: 'image', attrs: { src: 'data:image/png;base64,' + 'a'.repeat(150000), alt: 'Budget diagram' } } as any)
    expect((await service.request(value)).ok).toBe(true)
    expect(sent).toContain('Budget diagram'); expect(sent).not.toContain('base64'); expect(sent.length).toBeLessThan(15000)
  })
  it('processes an oversized request in complete passages and retains final instructions', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const bodies: any[] = []
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, o: RequestInit) => { bodies.push(JSON.parse(o.body as string)); return response({ ...answer, reply: 'Digest retains the measurements and task.' }) } })
    await service.configure({ groq: 'private-value' })
    const prompt = 'START_SOURCE\n' + 'Budget source '.repeat(10000) + '\nEND_SOURCE\nCreate a connected scatter chart.'
    expect((await service.request(input(prompt))).ok).toBe(true)
    expect(bodies.length).toBeGreaterThan(3)
    const passages = bodies.slice(0, -1).map(body => JSON.parse(body.messages[1].content).reference.text).join('')
    expect(passages).toBe(prompt)
    expect(bodies.at(-1).messages.at(-1).content).toContain('Create a connected scatter chart.')
    expect(bodies.every(body => JSON.stringify(body.messages).length < 60000)).toBe(true)
  })
  it('includes prior conversation turns and rejects malformed history with a precise error', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let messages: any[] = []
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, o: RequestInit) => { messages = JSON.parse(o.body as string).messages; return response() } })
    await service.configure({ groq: 'private-value' })
    const history = [{ role: 'user', content: 'Write about demand.' }, { role: 'assistant', content: 'Demand falls as price rises.' }]
    expect((await service.request({ ...input('Make it shorter'), history })).ok).toBe(true)
    expect(messages.slice(1, 3)).toEqual(history)
    const invalid = await service.request({ ...input(), history: [{ role: 'system', content: 'Bad' }] })
    expect(invalid.ok).toBe(false); expect(invalid.message).toContain('history'); expect(invalid.message).not.toContain('shorter')
  })
  it('can stop while a long request is being read without sending the remaining passages', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    let started!: () => void
    const ready = new Promise<void>(resolve => { started = resolve })
    let calls = 0
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, o: RequestInit) => { calls++; started(); return new Promise((_, reject) => o.signal?.addEventListener('abort', () => reject(new Error('stop')))) } })
    await service.configure({ groq: 'private-value' })
    const value = input('Read this '.repeat(15000)), pending = service.request(value)
    await ready; service.cancel(value.requestId)
    expect((await pending).cancelled).toBe(true); expect(calls).toBe(1)
  })
  it('reads long history and note references without losing the current short request', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const bodies: any[] = []
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async (_: string, o: RequestInit) => { bodies.push(JSON.parse(o.body as string)); return response() } })
    await service.configure({ groq: 'private-value' })
    const value = input('Compare their conclusions')
    value.note.content.content[0].content[0].text = 'Reference '.repeat(9000)
    const history = [{ role: 'user', content: 'Old question '.repeat(5000) }, { role: 'assistant', content: 'Old answer '.repeat(5000) }]
    expect((await service.request({ ...value, history })).ok).toBe(true)
    const final = JSON.parse(bodies.at(-1).messages.at(-1).content)
    expect(final.request).toBe('Compare their conclusions'); expect(final.conversation).toContain('Previous conversation turns')
  })
  it('accepts and sanitizes generated tables, connected charts, lists, marks and equations', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const p = (text = 'Cell') => ({ type: 'paragraph', content: [{ type: 'text', text, marks: [{ type: 'bold' }, { type: 'link', attrs: { href: 'https://example.com', onClick: 'bad' } }] }] })
    const blocks = [
      { type: 'heading', attrs: { level: 2, unsafe: 'discard' }, content: [{ type: 'text', text: 'Heading' }] },
      { type: 'paragraph', content: [{ type: 'equation', attrs: { latex: '\\frac{1}{2}' } }, { type: 'hardBreak' }] },
      { type: 'orderedList', attrs: { start: 2 }, content: [{ type: 'listItem', content: [p()] }] },
      { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [p()] }] },
      { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', content: [p('X')] }, { type: 'tableCell', content: [p('1')] }] }] },
      { type: 'chart', attrs: { data: { version: 1, type: 'scatter', variant: 'grouped', title: 'Demand', xAxisTitle: 'Q', yAxisTitle: 'P', categories: ['1', '2'], series: [{ name: 'Demand', values: [2, 1] }], showLegend: true, showGrid: true, showLabels: false, palette: ['#a792dd'], connectPoints: true } } },
    ]
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async () => response({ reply: 'Ready', placement: 'append', blocks }) })
    await service.configure({ nvidia: 'private-value' })
    const result = await service.request(input('Create a graph'))
    expect(result.ok).toBe(true); expect(result.blocks).toHaveLength(6)
    expect(result.blocks[0].attrs).toEqual({ level: 2 })
    expect(result.blocks[5].attrs.data.connectPoints).toBe(true)
    expect(JSON.stringify(result)).not.toContain('onClick')
  })
  it('rejects malformed credentials, validates selection replacements, and clears a connection', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const service = createAIService({ directory: directory(), safeStorage: secure, fetch: async () => response({ reply: 'Rewritten', placement: 'replaceSelection', blocks: [{ type: 'paragraph', content: [{ type: 'text', text: 'Updated' }] }] }) })
    expect((await service.configure({ unknown: 'value' })).ok).toBe(false)
    expect((await service.configure({ groq: 'bad key' })).ok).toBe(false)
    await service.configure({ groq: 'private-value' })
    expect((await service.request({ ...input(), selection: { from: 1, to: 3, text: 'Hi' } })).ok).toBe(true)
    expect((await service.request({ ...input(), selection: { from: 3, to: 1, text: 'Hi' } })).retryable).toBe(false)
    expect((await service.configure({ groq: '' })).available).toBe(false)
  })
  it('skips an unauthorized provider and recovers after corrupt encrypted storage', async () => {
    const { createAIService } = require('../desktop/ai-service.cjs')
    const { writeFileSync } = require('node:fs')
    const d = directory(), urls: string[] = []
    const service = createAIService({ directory: d, safeStorage: secure, fetch: async (url: string) => { urls.push(url); return url.includes('groq') ? new Response('{}', { status: 401 }) : response() } })
    await service.configure({ groq: 'private-groq', nvidia: 'private-nvidia' })
    expect((await service.request(input())).ok).toBe(true)
    expect(urls.filter(url => url.includes('groq'))).toHaveLength(1)
    writeFileSync(join(d, 'ai-credentials.json'), '{bad')
    expect((await service.status()).available).toBe(false)
    expect((await service.configure({ nvidia: 'new-private-key' })).ok).toBe(true)
  })
})
