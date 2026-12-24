import { useId, type ReactNode } from 'react'
import { chartDomain, normalizeChartData, type ChartData } from './chart-model'
import './chart.css'

const WIDTH = 800, HEIGHT = 460
const format = (n: number) => new Intl.NumberFormat('en', { maximumFractionDigits: 3, notation: Math.abs(n) >= 1e6 ? 'compact' : 'standard' }).format(n)
const shorten = (text: string, max = 16) => text.length > max ? text.slice(0, max - 1) + '…' : text
const points = (pairs: number[][]) => pairs.map(pair => pair.join(',')).join(' ')
const colorAt = (data: ChartData, index: number) => data.palette[index % data.palette.length]

function axisTicks(low: number, high: number): number[] {
  return Array.from({ length: 6 }, (_, i) => low + (high - low) * i / 5)
}

function Cartesian({ data, clipId }: { data: ChartData; clipId: string }) {
  const horizontal = data.type === 'bar'
  const left = horizontal ? 120 : 72, right = 765, top = 65, bottom = 355
  const width = right - left, height = bottom - top
  const [low, high] = chartDomain(data)
  const valueY = (v: number) => bottom - (v - low) / (high - low) * height
  const valueX = (v: number) => left + (v - low) / (high - low) * width
  const count = data.categories.length
  const band = (horizontal ? height : width) / count
  const stacked = ['column', 'bar', 'area'].includes(data.type) && data.variant !== 'grouped'
  const percentage = stacked && data.variant === 'percent'
  const value = (s: number, i: number) => {
    const raw = data.series[s].values[i]
    const total = data.series.reduce((sum, item) => sum + (raw < 0 ? Math.abs(Math.min(0, item.values[i])) : Math.max(0, item.values[i])), 0)
    return percentage ? total ? raw / total * 100 : 0 : raw
  }
  const baseline = (s: number, i: number) => stacked ? data.series.slice(0, s).reduce((sum, _, n) => {
    const previous = value(n, i)
    return sum + (value(s, i) < 0 ? Math.min(0, previous) : Math.max(0, previous))
  }, 0) : 0
  const categoryX = (i: number) => left + band * (i + .5)
  const categoryY = (i: number) => top + band * (i + .5)
  const numericX = data.type === 'scatter' && data.categories.every(c => c.trim() !== '' && Number.isFinite(Number(c)))
  const xValues = data.categories.map((c, i) => numericX ? Number(c) : i + 1)
  const xLow = Math.min(...xValues), xHigh = Math.max(...xValues)
  const scatterX = (i: number) => left + 10 + (xValues[i] - xLow) / (xHigh === xLow ? 1 : xHigh - xLow) * (width - 20)
  const visibleLabel = (i: number) => i % Math.max(1, Math.ceil(count / (horizontal ? 12 : 8))) === 0
  const labels = data.categories.map((label, i) => visibleLabel(i) && (horizontal
    ? <text key={i} x={left - 10} y={categoryY(i) + 4} textAnchor="end"><title>{label}</title>{shorten(label, 18)}</text>
    : <text key={i} x={data.type === 'scatter' ? scatterX(i) : categoryX(i)} y={bottom + 21} textAnchor="middle"><title>{label}</title>{shorten(label, 13)}</text>))
  return <g className="chart-axes">
    <defs><clipPath id={clipId}><rect x={left - 1} y={top - 8} width={width + 2} height={height + 16} /></clipPath></defs>
    {axisTicks(low, high).map((tick, i) => <g key={i}>
      {data.showGrid && <line className="chart-grid" x1={horizontal ? valueX(tick) : left} y1={horizontal ? top : valueY(tick)} x2={horizontal ? valueX(tick) : right} y2={horizontal ? bottom : valueY(tick)} />}
      <text x={horizontal ? valueX(tick) : left - 10} y={horizontal ? bottom + 21 : valueY(tick) + 4} textAnchor={horizontal ? 'middle' : 'end'}>{format(tick)}{percentage ? '%' : ''}</text>
    </g>)}
    <line className="chart-axis" x1={horizontal ? valueX(0) : left} y1={horizontal ? top : valueY(0)} x2={horizontal ? valueX(0) : right} y2={horizontal ? bottom : valueY(0)} />
    {labels}
    <g clipPath={`url(#${clipId})`}>
      {data.series.map((series, s) => {
        const fill = colorAt(data, s)
        if (data.type === 'column' || horizontal) return <g key={s}>{series.values.map((_, i) => {
          const start = baseline(s, i), end = start + value(s, i)
          const thickness = Math.max(1, band * .72 / (stacked ? 1 : data.series.length))
          const categoryOffset = band * .14 + (stacked ? 0 : s * thickness)
          return <g key={i}><rect fill={fill}
            x={horizontal ? Math.min(valueX(start), valueX(end)) : left + i * band + categoryOffset}
            y={horizontal ? top + i * band + categoryOffset : Math.min(valueY(start), valueY(end))}
            width={horizontal ? Math.abs(valueX(end) - valueX(start)) : Math.max(.5, thickness - 1)}
            height={horizontal ? Math.max(.5, thickness - 1) : Math.abs(valueY(end) - valueY(start))} rx="1">
            <title>{`${data.categories[i]} · ${series.name}: ${format(series.values[i])}`}</title></rect>
            {data.showLabels && <text className="chart-data-label" textAnchor={horizontal ? 'start' : 'middle'}
              x={horizontal ? valueX(end) + 5 : left + i * band + categoryOffset + thickness / 2}
              y={horizontal ? categoryY(i) + 4 : valueY(end) + (end < start ? 14 : -6)}>{format(value(s, i))}{percentage ? '%' : ''}</text>}
          </g>
        })}</g>
        const coordinates = series.values.map((_, i) => [data.type === 'scatter' ? scatterX(i) : categoryX(i), valueY(baseline(s, i) + value(s, i))])
        const lower = series.values.map((_, i) => [categoryX(i), valueY(baseline(s, i))]).reverse()
        return <g key={s}>
          {data.type === 'area' && <polygon points={points([...coordinates, ...lower])} fill={fill} fillOpacity=".28" />}
          {(data.type !== 'scatter' || data.connectPoints) && <polyline data-connected-series={data.type === 'scatter' ? series.name : undefined} points={points(coordinates)} fill="none" stroke={fill} strokeWidth="2.5" strokeLinejoin="round" />}
          {coordinates.map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r={data.type === 'scatter' ? 5 : 3.5} fill={fill}><title>{`${data.categories[i]} · ${series.name}: ${format(series.values[i])}`}</title></circle>
            {data.showLabels && <text className="chart-data-label" x={x} y={y - 10} textAnchor="middle">{format(value(s, i))}{percentage ? '%' : ''}</text>}
          </g>)}
        </g>
      })}
    </g>
    {data.xAxisTitle && <text className="chart-axis-title" x={(left + right) / 2} y={bottom + 51} textAnchor="middle">{data.xAxisTitle}</text>}
    {data.yAxisTitle && <text className="chart-axis-title" transform={`translate(18 ${(top + bottom) / 2}) rotate(-90)`} textAnchor="middle">{data.yAxisTitle}</text>}
  </g>
}

function Circular({ data }: { data: ChartData }) {
  const values = data.series[0].values.map(v => Math.max(0, v)), total = values.reduce((a, b) => a + b, 0)
  const cx = 400, cy = 228, radius = 143, inner = data.type === 'doughnut' ? 82 : 0
  const position = (angle: number, r: number) => [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]
  let angle = -Math.PI / 2
  return <g>
    {!total && <><circle cx={cx} cy={cy} r={radius} className="chart-empty-ring" fill="none" strokeWidth={inner ? radius - inner : 2} /><text x={cx} y={cy} textAnchor="middle">No positive values</text></>}
    {values.map((value, i) => {
      if (!value) return null
      const start = angle, sweep = value / total * Math.PI * 2, end = start + Math.min(sweep, Math.PI * 2 - .00001)
      angle += sweep
      const a = position(start, radius), b = position(end, radius), c = position(end, inner), d = position(start, inner)
      const path = `M ${a.join(' ')} A ${radius} ${radius} 0 ${sweep > Math.PI ? 1 : 0} 1 ${b.join(' ')} L ${c.join(' ')} ${inner ? `A ${inner} ${inner} 0 ${sweep > Math.PI ? 1 : 0} 0 ${d.join(' ')}` : ''} Z`
      const label = position(start + sweep / 2, radius + 19)
      return <g key={i}><path d={path} fill={colorAt(data, i)} stroke="var(--chart-surface, #202023)" strokeWidth="2"><title>{`${data.categories[i]}: ${format(value)} (${format(value / total * 100)}%)`}</title></path>
        {data.showLabels && sweep > .15 && <text className="chart-data-label" x={label[0]} y={label[1]} textAnchor="middle">{format(value / total * 100)}%</text>}
      </g>
    })}
    {data.series.length > 1 && <text x="400" y="405" textAnchor="middle">{data.series[0].name} · first series</text>}
    {data.series[0].values.some(v => v < 0) && <text x="400" y="424" textAnchor="middle">Negative values are omitted from this chart</text>}
  </g>
}

function Radar({ data }: { data: ChartData }) {
  const cx = 400, cy = 235, radius = 135, count = data.categories.length, [low, high] = chartDomain(data)
  const point = (i: number, fraction: number) => [cx + Math.sin(i / count * Math.PI * 2) * radius * fraction, cy - Math.cos(i / count * Math.PI * 2) * radius * fraction]
  return <g>
    {data.showGrid && [0, .25, .5, .75, 1].map(step => <polygon key={step} points={points(data.categories.map((_, i) => point(i, step)))} fill="none" className="chart-grid" />)}
    {data.categories.map((label, i) => {
      const [x, y] = point(i, 1.15), end = point(i, 1)
      return <g key={i}><line x1={cx} y1={cy} x2={end[0]} y2={end[1]} className="chart-grid" /><text x={x} y={y + 4} textAnchor={Math.abs(x - cx) < 5 ? 'middle' : x > cx ? 'start' : 'end'}><title>{label}</title>{shorten(label, 20)}</text></g>
    })}
    {data.series.map((series, s) => <g key={s}><polygon points={points(series.values.map((v, i) => point(i, (v - low) / (high - low))))} fill={colorAt(data, s)} fillOpacity=".15" stroke={colorAt(data, s)} strokeWidth="2" />
      {series.values.map((v, i) => { const [x, y] = point(i, (v - low) / (high - low)); return <g key={i}><circle cx={x} cy={y} r="3" fill={colorAt(data, s)}><title>{`${data.categories[i]} · ${series.name}: ${format(v)}`}</title></circle>{data.showLabels && <text x={x} y={y - 7} textAnchor="middle">{format(v)}</text>}</g> })}
    </g>)}
    <text x="400" y="409" textAnchor="middle">Scale: {format(low)} to {format(high)}</text>
  </g>
}

function Legend({ data }: { data: ChartData }) {
  const circular = data.type === 'pie' || data.type === 'doughnut'
  const names = circular ? data.categories : data.series.map(s => s.name)
  // SVG is responsive, while the HTML legend wraps naturally even with long labels.
  return <div className="chart-legend" aria-hidden="true">{names.map((name, i) => <span key={i}><i style={{ backgroundColor: colorAt(data, i) }} />{name}</span>)}</div>
}

export function ChartGraphic({ data: raw, className = '' }: { data: ChartData; className?: string }) {
  const data = normalizeChartData(raw), id = useId().replaceAll(':', '')
  let graphic: ReactNode
  if (data.type === 'pie' || data.type === 'doughnut') graphic = <Circular data={data} />
  else if (data.type === 'radar') graphic = <Radar data={data} />
  else graphic = <Cartesian data={data} clipId={`${id}-clip`} />
  const description = data.series.map(series => `${series.name}: ${data.categories.map((category, i) => `${category} ${series.values[i]}`).join('; ')}`).join('. ')
  return <figure className={`chart-graphic ${className}`}>
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-labelledby={`${id}-title ${id}-desc`}>
      <title id={`${id}-title`}>{data.title || `${data.type} chart`}</title><desc id={`${id}-desc`}>{description}</desc>
      {data.title && <text className="chart-title" x="400" y="32" textAnchor="middle">{shorten(data.title, 75)}</text>}
      {graphic}
    </svg>
    {data.showLegend && <Legend data={data} />}
  </figure>
}
