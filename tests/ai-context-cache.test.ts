import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
const { createContextCache } = createRequire(import.meta.url)('../desktop/ai-context-cache.cjs')

describe('local AI context memory', () => {
  it('keys exact content and source roles, including changed selected chart data', () => {
    const cache = createContextCache()
    const source = JSON.stringify({ selection: { kind: 'chart', values: [1, 2] } })
    cache.set('reference:v1', source, 'Original chart digest')
    expect(cache.get('reference:v1', source)).toBe('Original chart digest')
    expect(cache.get('prompt:v1', source)).toBeUndefined()
    expect(cache.get('reference:v2', source)).toBeUndefined()
    expect(cache.get('reference:v1', source.replace('[1,2]', '[1,3]'))).toBeUndefined()
  })

  it('evicts least recently used entries by count and accounts for replacements', () => {
    const cache = createContextCache({ maxEntries: 2, maxBytes: 100 })
    cache.set('note', 'A', 'first')
    cache.set('note', 'B', 'second')
    expect(cache.get('note', 'A')).toBe('first')
    cache.set('note', 'C', 'third')
    expect(cache.get('note', 'B')).toBeUndefined()
    cache.set('note', 'A', 'updated')
    expect(cache.get('note', 'A')).toBe('updated')
    expect(cache.get('note', 'C')).toBe('third')
  })

  it('bounds actual UTF-8 bytes and declines oversized digests', () => {
    const cache = createContextCache({ maxEntries: 10, maxBytes: 8 })
    cache.set('note', 'A', '😀')
    cache.set('note', 'B', '😀')
    cache.set('note', 'C', 'a')
    expect(cache.get('note', 'A')).toBeUndefined()
    expect(cache.get('note', 'B')).toBe('😀')
    cache.set('note', 'huge', 'longer than eight bytes')
    expect(cache.get('note', 'huge')).toBeUndefined()
    cache.set('note', 'B', 'b')
    cache.set('note', 'D', '123456')
    expect(cache.get('note', 'B')).toBe('b')
    expect(cache.get('note', 'C')).toBe('a')
  })
})
