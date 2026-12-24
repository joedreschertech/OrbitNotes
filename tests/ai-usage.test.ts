import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, statSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const require = createRequire(import.meta.url)
const tracker = (options = {}) => require('../desktop/ai-usage.cjs').createUsageTracker(options)
const res = (headers: Record<string,string> = {}, status = 200) => new Response('{}', {headers,status})
describe('provider-reported usage', () => {
  it('clears only the replaced provider and immediately publishes an immutable reset', () => {
    const events: any[] = []; const usage = tracker({onChange:(s: any)=>events.push(s)})
    const headers = {'x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'25'}
    usage.observe('groq','fast',res(headers)); usage.observe('nvidia','fast',res(headers))
    usage.recordTokens('groq','fast',{total_tokens:12}); usage.reset('groq')
    expect(events.at(-1).providers.groq.models).toEqual([])
    expect(events.at(-1).providers.groq.remainingFraction).toBeNull()
    expect(events.at(-1).providers.groq.totalTokens).toBe(0)
    expect(events.at(-1).providers.nvidia.remainingFraction).toBe(.25)
    expect(events.at(-2).providers.groq.totalTokens).toBe(12)
  })
  it('does not invent a balance for providers without usage headers', () => {
    const usage = tracker(); usage.observe('nvidia','model',res())
    expect(usage.snapshot().providers.nvidia.state).toBe('unknown')
    expect(usage.snapshot().providers.nvidia.remainingFraction).toBeNull()
  })
  it('uses the tighter observed token/request window and parses duration resets', () => {
    const usage = tracker({now:()=>1000})
    usage.observe('groq','fast',res({'x-ratelimit-limit-requests':'100','x-ratelimit-remaining-requests':'80','x-ratelimit-reset-requests':'2m59.56s','x-ratelimit-limit-tokens':'1000','x-ratelimit-remaining-tokens':'250','x-ratelimit-reset-tokens':'7.66s'}))
    const provider = usage.snapshot().providers.groq
    expect(provider.remainingFraction).toBe(.25)
    expect(provider.models[0].windows.map((w: any)=>w.resetAt)).toEqual([180560,8660])
  })
  it('shares no balances between models or providers and does not sum fallback quotas', () => {
    const usage = tracker()
    usage.observe('groq','fast',res({'x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'10'}))
    usage.observe('groq','quality',res({'x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'70'}))
    expect(usage.snapshot().providers.groq.remainingFraction).toBe(.7)
    expect(usage.snapshot().providers.nvidia.remainingFraction).toBeNull()
  })
  it('retains an expired observation as stale without claiming the balance refilled', () => {
    let now = 1000; const usage = tracker({now:()=>now})
    usage.observe('groq','fast',res({'x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'20','x-ratelimit-reset-tokens':'2s'}))
    now = 3001
    expect(usage.snapshot().providers.groq.remainingFraction).toBe(.2)
    expect(usage.snapshot().providers.groq.state).toBe('reported')
    expect(usage.snapshot().providers.groq.stale).toBe(true)
  })
  it('keeps daily request windows after a minute and uses fresh windows before stale ones', () => {
    let now = 1000; const usage = tracker({now:()=>now})
    usage.observe('groq','fast',res({'x-ratelimit-limit-requests':'100','x-ratelimit-remaining-requests':'80','x-ratelimit-reset-requests':'1d','x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'10','x-ratelimit-reset-tokens':'7s'}))
    now += 61000
    expect(usage.snapshot().providers.groq.remainingFraction).toBe(.8)
    expect(usage.snapshot().providers.groq.stale).toBe(false)
    expect(usage.snapshot().providers.groq.models[0].windows).toHaveLength(2)
  })
  it('retains earlier limits when later responses omit usage headers', () => {
    const usage = tracker({now:()=>1000})
    usage.observe('groq','fast',res({'x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'20','x-ratelimit-reset-tokens':'1h'}))
    usage.observe('groq','fast',res())
    expect(usage.snapshot().providers.groq.remainingFraction).toBe(.2)
  })
  it('labels windows without resets stale after a minute and prefers current fallback observations', () => {
    let now = 1000; const usage = tracker({now:()=>now})
    usage.observe('groq','fast',res({'x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'90'}))
    now += 61000
    expect(usage.snapshot().providers.groq.stale).toBe(true)
    expect(usage.snapshot().providers.groq.remainingFraction).toBe(.9)
    usage.observe('groq','quality',res({'x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'40'}))
    expect(usage.snapshot().providers.groq.remainingFraction).toBe(.4)
    expect(usage.snapshot().providers.groq.stale).toBe(false)
  })
  it('keeps observation available when persistence or a subscriber fails', () => {
    const directory = mkdtempSync(join(tmpdir(),'joenotes-usage-'))
    try {
      const file = join(directory,'not-a-directory'); writeFileSync(file,'x')
      const errors: unknown[] = []
      const usage = tracker({directory:file,onPersistenceError:(error: unknown)=>errors.push(error),onChange:()=>{throw new Error('subscriber')}})
      usage.observe('groq','fast',res({'x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'20'}))
      expect(usage.snapshot().providers.groq.remainingFraction).toBe(.2)
      expect(errors).toHaveLength(1)
    } finally { rmSync(directory,{recursive:true,force:true}) }
  })
  it('persists only sanitized observations across restarts and removes replaced provider data', () => {
    const directory = mkdtempSync(join(tmpdir(),'joenotes-usage-'))
    try {
      const usage = tracker({directory,now:()=>1000})
      usage.observe('groq','fast',res({'x-ratelimit-limit-tokens':'100','x-ratelimit-remaining-tokens':'20','x-ratelimit-reset-tokens':'1h','authorization':'secret'}))
      usage.recordTokens('groq','fast',{total_tokens:35})
      const restored = tracker({directory,now:()=>1100})
      expect(restored.snapshot().providers.groq.remainingFraction).toBe(.2)
      expect(restored.snapshot().providers.groq.totalTokens).toBe(35)
      expect(readFileSync(join(directory,'ai-usage.json'),'utf8')).not.toContain('secret')
      expect(statSync(join(directory,'ai-usage.json')).mode & 0o777).toBe(0o600)
      restored.reset('groq')
      expect(tracker({directory}).snapshot().providers.groq.models).toEqual([])
    } finally { rmSync(directory,{recursive:true,force:true}) }
  })
  it('ignores invalid or oversized saved telemetry', () => {
    const directory = mkdtempSync(join(tmpdir(),'joenotes-usage-'))
    try {
      writeFileSync(join(directory,'ai-usage.json'),JSON.stringify({version:1,updatedAt:1000,records:{groq:[{model:'fast',windows:[{kind:'tokens',limit:-1,remaining:100,observedAt:1,resetAt:2}],totalTokens:-5}],nvidia:[]}}))
      expect(tracker({directory}).snapshot().providers.groq.remainingFraction).toBeNull()
      writeFileSync(join(directory,'ai-usage.json'),' '.repeat(33000))
      expect(tracker({directory}).snapshot().providers.groq.models).toEqual([])
    } finally { rmSync(directory,{recursive:true,force:true}) }
  })
  it('marks a temporary rate limit even without balance headers and expires it', () => {
    let now = 1000; const usage = tracker({now:()=>now})
    usage.observe('nvidia','fast',res({'retry-after':'3'},429))
    expect(usage.snapshot().providers.nvidia.state).toBe('limited')
    expect(usage.snapshot().providers.nvidia.remainingFraction).toBe(0)
    now = 4001
    expect(usage.snapshot().providers.nvidia.remainingFraction).toBeNull()
  })
  it('publishes updated usage and counts actual billed tokens without estimating balance', () => {
    const events: any[] = []; const usage = tracker({onChange:(s: any)=>events.push(s)})
    usage.observe('nvidia','fast',res()); usage.recordTokens('nvidia','fast',{total_tokens:125})
    expect(events).toHaveLength(2)
    expect(events[1].providers.nvidia.totalTokens).toBe(125)
    expect(events[0].providers.nvidia.totalTokens).toBe(0)
    expect(events[1].providers.nvidia.remainingFraction).toBeNull()
  })
  it('rejects malformed limits and keeps telemetry bounded and free of response bodies', () => {
    const usage = tracker()
    usage.observe('groq','fast',res({'x-ratelimit-limit-tokens':'-1','x-ratelimit-remaining-tokens':'999'}))
    usage.recordTokens('groq','fast',{total_tokens:-50})
    for(let i=0;i<40;i++) usage.observe('groq',`m${i}`,res())
    expect(usage.snapshot().providers.groq.models.length).toBeLessThanOrEqual(12)
    expect(usage.snapshot().providers.groq.remainingFraction).toBeNull()
  })
})
