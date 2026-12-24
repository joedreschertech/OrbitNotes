export const CHART_TYPES = ['column', 'bar', 'line', 'area', 'pie', 'doughnut', 'scatter', 'radar'] as const
export type ChartType = typeof CHART_TYPES[number]
export type ChartVariant = 'grouped' | 'stacked' | 'percent'
export interface ChartSeries { name: string; values: number[] }
export interface ChartData {
  version: 1; type: ChartType; variant: ChartVariant; title: string
  xAxisTitle: string; yAxisTitle: string; categories: string[]; series: ChartSeries[]
  showLegend: boolean; showGrid: boolean; showLabels: boolean; palette: string[]; connectPoints?: boolean
}
export const CHART_LIMITS = { categories: 40, series: 8, value: 1e12, text: 120, title: 200 } as const
export const CHART_PALETTES = {
  Violet: ['#a792dd', '#6b9fc8', '#c095ad', '#8bab91', '#cfad79', '#8e88bd', '#bf8b7e', '#75b7af'],
  Ocean: ['#5c9ec4', '#82beb6', '#b9a1d7', '#d4b77c', '#8ba4c9', '#bc91aa', '#8bae87', '#bc957b'],
  Warm: ['#cb927e', '#d4b578', '#b3b785', '#aa94c4', '#89b5b4', '#c186a5', '#8fa3c0', '#b2a28c'],
} as const
const variants: ChartVariant[] = ['grouped', 'stacked', 'percent']
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const validText = (value: unknown, max: number = CHART_LIMITS.text): value is string => typeof value === 'string' && value.length <= max
const text = (value: unknown, fallback = '', max: number = CHART_LIMITS.text) => typeof value === 'string' ? value.slice(0, max) : fallback
const validNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= CHART_LIMITS.value
const color = (value: unknown): value is string => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)

export function defaultChartData(type: ChartType = 'column'): ChartData {
  return { version: 1, type, variant: 'grouped', title: 'Chart title', xAxisTitle: '', yAxisTitle: '',
    categories: ['Category 1', 'Category 2', 'Category 3'],
    series: [{ name: 'Series 1', values: [4, 7, 5] }, { name: 'Series 2', values: [6, 3, 8] }],
    showLegend: true, showGrid: true, showLabels: false, palette: [...CHART_PALETTES.Violet] }
}

export function isChartData(value: unknown): value is ChartData {
  if (!record(value) || value.version !== 1 || !CHART_TYPES.includes(value.type as ChartType) || !variants.includes(value.variant as ChartVariant)) return false
  if (value.connectPoints !== undefined && typeof value.connectPoints !== 'boolean') return false
  if (!validText(value.title, CHART_LIMITS.title) || !validText(value.xAxisTitle) || !validText(value.yAxisTitle)) return false
  if (!Array.isArray(value.categories) || value.categories.length < 1 || value.categories.length > CHART_LIMITS.categories || !value.categories.every(v => validText(v))) return false
  const count = value.categories.length
  if (!Array.isArray(value.series) || value.series.length < 1 || value.series.length > CHART_LIMITS.series) return false
  if (!value.series.every(s => record(s) && validText(s.name) && Array.isArray(s.values) && s.values.length === count && s.values.every(validNumber))) return false
  return ['showLegend', 'showGrid', 'showLabels'].every(key => typeof value[key] === 'boolean') && Array.isArray(value.palette) && value.palette.length > 0 && value.palette.length <= 8 && value.palette.every(color)
}

export function normalizeChartData(value: unknown): ChartData {
  const fallback = defaultChartData()
  if (!record(value)) return fallback
  const categories = Array.isArray(value.categories) && value.categories.length ? value.categories.slice(0, 40).map((v, i) => text(v, `Category ${i + 1}`)) : fallback.categories
  const series = Array.isArray(value.series) && value.series.length ? value.series.slice(0, 8).map((raw, i) => {
    const item = record(raw) ? raw : {}
    return { name: text(item.name, `Series ${i + 1}`), values: categories.map((_, n) => Array.isArray(item.values) && validNumber(item.values[n]) ? item.values[n] as number : 0) }
  }) : [{ name: 'Series 1', values: categories.map(() => 0) }]
  const palette = Array.isArray(value.palette) ? value.palette.filter(color).slice(0, 8) : []
  return { version: 1, type: CHART_TYPES.includes(value.type as ChartType) ? value.type as ChartType : 'column',
    variant: variants.includes(value.variant as ChartVariant) ? value.variant as ChartVariant : 'grouped',
    title: text(value.title, fallback.title, CHART_LIMITS.title), xAxisTitle: text(value.xAxisTitle), yAxisTitle: text(value.yAxisTitle), categories, series,
    showLegend: typeof value.showLegend === 'boolean' ? value.showLegend : true,
    showGrid: typeof value.showGrid === 'boolean' ? value.showGrid : true,
    showLabels: typeof value.showLabels === 'boolean' ? value.showLabels : false, palette: palette.length ? palette : fallback.palette,
    ...(typeof value.connectPoints === 'boolean' ? { connectPoints: value.connectPoints } : {}) }
}

function splitDelimited(input: string, delimiter: string): string[][] {
  let rows: string[][] = [], row: string[] = [], cell = '', quoted = false, closed = false
  for (let i = 0; i < input.length; i++) {
    const char = input[i]
    if (char === '"') {
      if (quoted && input[i + 1] === '"') { cell += '"'; i++ }
      else if (!quoted && cell !== '') throw new Error('Quotes must surround the entire cell.')
      else { quoted = !quoted; closed = !quoted }
    } else if (!quoted && char === delimiter) { row = [...row, cell]; cell = ''; closed = false }
    else if (!quoted && (char === '\n' || char === '\r')) {
      rows = [...rows, [...row, cell]]; row = []; cell = ''; closed = false
      if (char === '\r' && input[i + 1] === '\n') i++
    } else {
      if (closed) throw new Error('Unexpected text after a closing quote.')
      cell += char
    }
  }
  if (quoted) throw new Error('A quoted cell is missing its closing quote.')
  return [...rows, [...row, cell]].filter(r => r.some(v => v.trim() !== ''))
}

function chartDelimiter(input: string): ',' | '\t' {
  let quoted = false
  for (let i = 0; i < input.length; i++) {
    if (input[i] === '"') {
      if (quoted && input[i + 1] === '"') i++
      else quoted = !quoted
    } else if (!quoted && input[i] === '\t') return '\t'
    else if (!quoted && /[\r\n]/.test(input[i])) break
  }
  return ','
}

export function parseChartDelimited(input: string): Pick<ChartData, 'categories' | 'series'> {
  if (input.length > 200000) throw new Error('The data is too large. Use at most 40 rows and 8 series.')
  const rows = splitDelimited(input.replace(/^\uFEFF/, ''), chartDelimiter(input))
  const header = rows[0]
  if (!header || rows.length < 2 || header.length < 2) throw new Error('Include a header row, a category column, and at least one numeric series.')
  if (rows.length - 1 > 40 || header.length - 1 > 8) throw new Error('Use at most 40 categories and 8 series.')
  if (rows.some(row => row.length !== header.length)) throw new Error('Every row must have the same number of columns.')
  if (rows.flat().some(cell => cell.length > 120)) throw new Error('Keep labels and cells to 120 characters.')
  const numericRows = rows.slice(1).map((row, r) => row.slice(1).map((cell, c) => {
    const trimmed = cell.trim()
    if (trimmed !== '' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) throw new Error(`Row ${r + 2}, column ${c + 2} needs a number.`)
    const number = Number(trimmed)
    if (!validNumber(number)) throw new Error(`Row ${r + 2}, column ${c + 2} is outside the supported range.`)
    return number
  }))
  return { categories: rows.slice(1).map(row => row[0]), series: header.slice(1).map((name, c) => ({name, values: numericRows.map(row => row[c])})) }
}

export function exportChartDelimited(data: ChartData, delimiter: ',' | '\t' = ','): string {
  const quote = (value: string) => /["\r\n,\t]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
  return [['Category', ...data.series.map(s => s.name)], ...data.categories.map((category, i) => [category, ...data.series.map(s => String(s.values[i]))])].map(row => row.map(quote).join(delimiter)).join('\n')
}

export function updateChartCell(data: ChartData, row: number, column: number, value: string): ChartData {
  if (!Number.isInteger(row) || row < 0 || row >= data.categories.length || !Number.isInteger(column) || column < 0 || column > data.series.length) throw new Error('This chart cell does not exist.')
  if (column === 0) return { ...data, categories: data.categories.map((v, i) => i === row ? value.slice(0, 120) : v) }
  if (value.trim() && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) throw new Error('Enter a number for this cell.')
  const numeric = Number(value)
  if (!validNumber(numeric)) throw new Error('Enter a number within the supported range.')
  return { ...data, series: data.series.map((series, i) => i === column - 1 ? { ...series, values: series.values.map((v, j) => j === row ? numeric : v) } : series) }
}

export function chartDomain(data: ChartData): [number, number] {
  const stacked = ['column', 'bar', 'area'].includes(data.type) && data.variant !== 'grouped'
  if (stacked && data.variant === 'percent') return [data.series.some(s => s.values.some(v => v < 0)) ? -100 : 0, 100]
  const values = stacked ? data.categories.flatMap((_, i) => [data.series.reduce((n, s) => n + Math.min(0, s.values[i]), 0), data.series.reduce((n, s) => n + Math.max(0, s.values[i]), 0)]) : data.series.flatMap(s => s.values)
  const low = Math.min(0, ...values), high = Math.max(0, ...values)
  return low === high ? [0, 1] : [low, high]
}
