import { describe, expect, it } from 'vitest'
import { chartDomain, defaultChartData, exportChartDelimited, isChartData, normalizeChartData, parseChartDelimited, updateChartCell } from './chart-model'

describe('chart model', () => {
  it('creates independent complete defaults', () => {
    const first = defaultChartData(); const second = defaultChartData('line')
    expect(isChartData(first)).toBe(true); expect(second.type).toBe('line')
    expect(first.series).not.toBe(second.series)
  })
  it('rejects unknown and malformed records', () => {
    for (const input of [null, {}, [], { ...defaultChartData(), type: 'script' }, { ...defaultChartData(), categories: [] }, { ...defaultChartData(), series: [{name:'A',values:[NaN]}] }]) expect(isChartData(input)).toBe(false)
  })
  it('normalizes hostile values to bounded renderable data', () => {
    const result = normalizeChartData({ type:'line', categories: Array(80).fill('x'.repeat(300)), series: [{name:'A',values:Array(80).fill(Infinity)}],palette:['javascript:foo'],title:'x'.repeat(500) })
    expect(result.categories).toHaveLength(40); expect(result.categories[0]).toHaveLength(120)
    expect(result.title).toHaveLength(200); expect(result.series[0].values.every(v => v === 0)).toBe(true)
    expect(result.palette[0]).toMatch(/^#/); expect(isChartData(result)).toBe(true)
  })
  it('preserves decimals, negatives, zero, flags and safe colors', () => {
    const result = normalizeChartData({...defaultChartData(),categories:['a','b','c'],series:[{name:'One',values:[-2.5,0,3.75]}],showGrid:false,showLabels:true,palette:['#123456']})
    expect(result.series[0].values).toEqual([-2.5,0,3.75]); expect(result.showGrid).toBe(false); expect(result.showLabels).toBe(true); expect(result.palette).toEqual(['#123456'])
  })
  it('checks all persisted schema boundaries and normalizes partial input', () => {
    const good = defaultChartData()
    for (const patch of [{version:2},{variant:'bad'},{title:'a'.repeat(201)},{xAxisTitle:4},{yAxisTitle:null},{showGrid:1},{showLegend:null},{showLabels:undefined},{palette:[]},{palette:['#fff']},{categories:[4]},{categories:Array(41).fill('a')},{series:[]},{series:Array(9).fill(good.series[0])},{series:[{name:3,values:[1,2,3]}]},{series:[{name:'A',values:[1,2]}]},{series:[{name:'A',values:[1,2,1e13]}]}]) expect(isChartData({...good,...patch})).toBe(false)
    expect(normalizeChartData(null)).toEqual(good)
    expect(normalizeChartData({series:[null],palette:[],type:'bad',variant:'bad'}).series[0].values).toEqual([0,0,0])
    expect(normalizeChartData({categories:['Only'],series:[]}).series[0].values).toEqual([0])
  })
  it('updates cells immutably and validates numeric edits', () => {
    const original = defaultChartData(); const next = updateChartCell(original,0,1,'-12.5')
    expect(next.series[0].values[0]).toBe(-12.5); expect(original.series[0].values[0]).not.toBe(-12.5)
    expect(updateChartCell(original,0,0,'Renamed').categories[0]).toBe('Renamed')
    expect(() => updateChartCell(original,0,1,'nope')).toThrow(/number/)
    expect(() => updateChartCell(original,-1,1,'5')).toThrow(/cell/)
    expect(() => updateChartCell(original,0,20,'5')).toThrow(/cell/)
    expect(() => updateChartCell(original,0,1,'1e13')).toThrow(/range/)
    expect(updateChartCell(original,0,1,'').series[0].values[0]).toBe(0)
  })
  it('parses quoted CSV with commas, escaped quotes and multiline labels', () => {
    const parsed = parseChartDelimited('Category,"A, B","He said ""yes"""\r\n"Jan\nFeb",-2.5,3\r\nMarch,0,4')
    expect(parsed.categories).toEqual(['Jan\nFeb','March']); expect(parsed.series[0]).toEqual({name:'A, B',values:[-2.5,0]})
    expect(parsed.series[1].name).toBe('He said "yes"')
  })
  it('parses TSV and blank cells as zero without evaluating formulas', () => {
    expect(parseChartDelimited('Category\tOne\tTwo\nA\t\t1.5\nB\t-4\t2').series[0].values).toEqual([0,-4])
    expect(() => parseChartDelimited('Category,One\nA,=1+2')).toThrow(/number/)
    expect(parseChartDelimited('Category,"A\tB"\nX,2').series[0].name).toBe('A\tB')
    expect(() => parseChartDelimited('Category,A\n"X"bad,1')).toThrow(/closing quote/)
  })
  it.each(['', 'Category\nA', 'Category,A\nX,1,2', 'Category,A\nX,no', 'Category,A\n"X,1'])('rejects invalid delimited data %s', text => {
    expect(() => parseChartDelimited(text)).toThrow()
  })
  it('rejects oversized data instead of silently truncating imports', () => {
    expect(() => parseChartDelimited('Category,A\n'+Array(41).fill('A,1').join('\n'))).toThrow(/40/)
    expect(() => parseChartDelimited('Category,A\nA,1000000000001')).toThrow(/range/)
    expect(() => parseChartDelimited('x'.repeat(200001))).toThrow(/large/)
    expect(() => parseChartDelimited('Category,A\n'+ 'x'.repeat(121)+',1')).toThrow(/120/)
    expect(() => parseChartDelimited('Category,A\nA,b"ad')).toThrow(/Quotes/)
  })
  it('roundtrips CSV and TSV with escaped titles', () => {
    const data = normalizeChartData({...defaultChartData(),categories:['A, B','Line\nTwo','"quotes"']})
    for (const separator of [',','\t'] as const) expect(parseChartDelimited(exportChartDelimited(data,separator))).toEqual({categories:data.categories,series:data.series})
  })
  it('computes stable domains for zero, decimals, negatives, stacks and percentages', () => {
    const withValues = (values:number[],variant:'grouped'|'stacked'|'percent'='grouped') => normalizeChartData({...defaultChartData(),variant,categories:['A','B'],series:[{name:'A',values},{name:'B',values}]})
    expect(chartDomain(withValues([0,0]))).toEqual([0,1])
    expect(chartDomain(withValues([-2,3]))).toEqual([-2,3])
    expect(chartDomain(withValues([-2,3],'stacked'))).toEqual([-4,6])
    expect(chartDomain(withValues([-2,3],'percent'))).toEqual([-100,100])
    expect(chartDomain(withValues([2,3],'percent'))).toEqual([0,100])
  })
})
