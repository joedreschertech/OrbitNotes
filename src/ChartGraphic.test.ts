import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ChartGraphic } from './ChartGraphic'
import { CHART_TYPES, defaultChartData, normalizeChartData } from './chart-model'

describe('offline chart rendering', () => {
  it.each(CHART_TYPES)('renders %s with negative, decimal and zero values accessibly', type => {
    for (const values of [[-2.5,0,4.2],[0,0,0],[1,0,0]]) {
      const data = normalizeChartData({...defaultChartData(type),title:'<script>alert(1)</script>',showLabels:true,xAxisTitle:'Time',yAxisTitle:'Amount',series:[{name:'Observed',values}]})
      const html = renderToStaticMarkup(createElement(ChartGraphic,{data}))
      expect(html).toContain('role="img"'); expect(html).toContain('Observed')
      expect(html).not.toMatch(/(?:NaN|Infinity|<script>)/)
      expect(html).toContain('&lt;script&gt;')
    }
  })
  it.each(['column','bar','area'] as const)('renders stacked and percent %s without invalid geometry', type => {
    for (const variant of ['stacked','percent'] as const) {
      const html = renderToStaticMarkup(createElement(ChartGraphic,{data: normalizeChartData({...defaultChartData(type),variant,showLabels:true,series:[{name:'A',values:[-2,0,3]},{name:'B',values:[-4,0,5]}]})}))
      expect(html).not.toMatch(/NaN|Infinity/)
      if (variant === 'percent') expect(html).toContain('%')
    }
  })
  it('renders numeric scatter x positions and single category without invalid geometry', () => {
    for (const categories of [['-1','0','20'],['10']]) {
      const data = normalizeChartData({...defaultChartData('scatter'),categories,showGrid:false,showLegend:false})
      const html = renderToStaticMarkup(createElement(ChartGraphic,{data}))
      expect(html).not.toMatch(/NaN|Infinity/); expect(html).not.toContain('class="chart-legend"')
    }
  })
})
