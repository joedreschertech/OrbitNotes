import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { prepareInput, splitText } = require('../desktop/ai-context.cjs')
const base = () => ({ requestId: 'request', prompt: 'Explain this', note: { id: 'note', title: 'Note', content: { type: 'doc', content: [] } } })
const paragraph = (text: string) => ({ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) })
const cell = (text: string, attrs = {}, type = 'tableCell') => ({ type, attrs, content: [paragraph(text)] })
describe('AI document context', () => {
  it('describes table cells with explicit coordinates, true headers, empty values, and merged spans', () => {
    const table = { type: 'table', content: [
      { type: 'tableRow', content: [cell('Price', { rowspan: 2 }, 'tableHeader'), cell('Quantity', { colspan: 2 }, 'tableHeader')] },
      { type: 'tableRow', content: [cell(''), { ...cell('Demand'), content: [paragraph('Demand'), paragraph('units')] }] },
      { type: 'tableRow', content: [cell('10'), cell('20'), cell('30')] },
    ] }
    const context = JSON.parse(prepareInput({ ...base(), selection: { from: 1, to: 50, text: 'PriceQuantityDemandunits102030', kind: 'text', content: [table] } }).context)
    expect(context.selection.kind).toBe('table')
    expect(context.selection.tables).toEqual([{ rowCount: 3, columnCount: 3, cells: [
      { row: 1, column: 1, rowSpan: 2, columnSpan: 1, header: true, text: 'Price' },
      { row: 1, column: 2, rowSpan: 1, columnSpan: 2, header: true, text: 'Quantity' },
      { row: 2, column: 2, rowSpan: 1, columnSpan: 1, header: false, text: '' },
      { row: 2, column: 3, rowSpan: 1, columnSpan: 1, header: false, text: 'Demand\nunits' },
      { row: 3, column: 1, rowSpan: 1, columnSpan: 1, header: false, text: '10' },
      { row: 3, column: 2, rowSpan: 1, columnSpan: 1, header: false, text: '20' },
      { row: 3, column: 3, rowSpan: 1, columnSpan: 1, header: false, text: '30' },
    ] }])
    expect(context.selection.text).toContain('R2C3: Demand\nunits')
    expect(context.selection.text).not.toContain('PriceQuantity')
    expect(context.selection.content[0].type).toBe('table')
    expect(context.selection.content[0].content[0].content[0]).toMatchObject({ type: 'tableHeader', attrs: { rowspan: 2 }, content: [paragraph('Price')] })
  })
  it('retains ordinary selection text and describes tables in mixed selections without inventing headers', () => {
    const selected = JSON.parse(prepareInput({ ...base(), selection: { from: 1, to: 5, text: 'Hello', kind: 'text', content: [paragraph('Hello')] } }).context)
    expect(selected.selection).toEqual({ text: 'Hello', kind: 'text', content: [paragraph('Hello')] })
    const table = { type: 'table', content: [{ type: 'tableRow', content: [cell('data:image/png;base64,AAAA')] }] }
    const content = [table, paragraph('Between'), table]
    const context = JSON.parse(prepareInput({ ...base(), selection: { from: 1, to: 10, text: 'Mixed selection', kind: 'content', content } }).context)
    expect(context.selection.kind).toBe('content')
    expect(context.selection.text).toBe('Mixed selection')
    expect(context.selection.tables).toHaveLength(2)
    expect(context.selection.tables[0].cells[0]).toMatchObject({ row: 1, column: 1, header: false, text: '[embedded attachment]' })
    const note = JSON.parse(prepareInput({ ...base(), note: { ...base().note, content: { type: 'doc', content } } }).context)
    expect(note.tables).toBeUndefined()
    expect(note.note.content).toHaveLength(3)
  })
  it('rejects oversized or invalid spans without allocating an unbounded table grid', () => {
    for (const colspan of [0, -1, 1.5, 1000000000]) {
      const table = { type: 'table', content: [{ type: 'tableRow', content: [cell('x', { colspan })] }] }
      expect(() => prepareInput({ ...base(), selection: { from: 1, to: 5, text: 'x', kind: 'table', content: [table] } })).toThrow(/table/)
    }
  })
  it('retains chart, equation, and table semantics without image data or editor metadata', () => {
    const content = [{ type: 'image', attrs: { src: 'data:image/png;base64,AAAA', alt: 'Diagram' } }, { type: 'equation', attrs: { latex: '\\frac{P}{Q}', display: false, temporary: true } }, { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: { colspan: 2, colwidth: [100, 100] }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Price 10' }] }] }] }] }]
    const prepared = prepareInput({ ...base(), selection: { from: 1, to: 6, text: '', kind: 'table', content } })
    expect(prepared.selection).toBe(true)
    expect(prepared.context).toContain('Price 10'); expect(prepared.context).toContain('Diagram'); expect(prepared.context).toContain('table')
    expect(prepared.context).not.toMatch(/base64|temporary|colwidth/)
  })
  it('accepts long requests while validating selection structure separately', () => {
    const value = prepareInput({ ...base(), prompt: 'z'.repeat(100000) })
    expect(value.prompt.length).toBe(100000)
    expect(() => prepareInput({ ...base(), selection: { from: 3, to: 1, text: 'Hi' } })).toThrow(/selection/)
    expect(() => prepareInput({ ...base(), selection: { from: 1, to: 2, text: '' } })).toThrow(/empty/)
    expect(() => prepareInput({ ...base(), selection: { from: 1, to: 2, text: 'Hi', content: {} } })).toThrow(/selected content/)
  })
  it('handles image-only notes and keeps image sources out of chat history references', () => {
    const prepared = prepareInput({ ...base(), note: { ...base().note, content: { type: 'doc', content: [{ type: 'image', attrs: { src: 'https://untrusted/image.png' } }] } }, history: [{ role: 'user', content: 'data:image/png;base64,AAAA' }] })
    expect(prepared.context).not.toContain('https://')
    expect(prepared.history[0].content).toBe('[embedded attachment]')
  })
  it('rejects malformed documents, deeply nested nodes, cyclic input, and transport exhaustion', () => {
    expect(() => prepareInput({ ...base(), prompt: '' })).toThrow(/message/)
    expect(() => prepareInput({ ...base(), note: {} })).toThrow(/note/)
    expect(() => prepareInput({ ...base(), note: { ...base().note, content: { type: 'doc', content: 'bad' } } })).toThrow(/content/)
    let nested: any = { type: 'paragraph' }
    for (let i = 0; i < 105; i++) nested = { type: 'paragraph', content: [nested] }
    expect(() => prepareInput({ ...base(), note: { ...base().note, content: { type: 'doc', content: [nested] } } })).toThrow(/document/)
    const cycle: any = base(); cycle.note.content.content.push(cycle)
    expect(() => prepareInput(cycle)).toThrow(/invalid request/)
    expect(() => prepareInput({ ...base(), prompt: 'x'.repeat(21 * 1024 * 1024) })).toThrow(/20 MB/)
  })
  it('splits without dropping characters, prefers line boundaries, and preserves Unicode pairs', () => {
    const text = ('A note\n😀 economics '.repeat(100))
    expect(splitText(text, 50).join('')).toBe(text)
    expect(splitText('x'.repeat(49) + '😀' + 'y'.repeat(49), 50).every((s: string) => !/[\uD800-\uDBFF]$/.test(s))).toBe(true)
    expect(splitText('')).toEqual([])
  })
})
