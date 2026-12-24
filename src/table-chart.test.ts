import { describe, expect, it } from 'vitest';
import { tableToChart } from './table-chart';
const table = (rows: string[][]) => ({ type: 'table', content: rows.map((row, i) => ({ type: 'tableRow', content: row.map(text => ({ type: i ? 'tableCell' : 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })) })) });
describe('table to chart', () => {
  it('connects numeric economic coordinates and preserves each pair when sorting', () => {
    const chart = tableToChart(table([['Quantity', 'Demand', 'Supply'], ['20', '10', '30'], ['10', '30', '10']]), 'connectedScatter');
    expect(chart.type).toBe('scatter'); expect(chart.connectPoints).toBe(true);
    expect(chart.categories).toEqual(['10', '20']); expect(chart.series.map(s => s.values)).toEqual([[30, 10], [10, 30]]);
    expect(chart.xAxisTitle).toBe('Quantity');
  });
  it('supports grouped category charts and formatted numbers without changing percent units', () => {
    const chart = tableToChart(table([['Month', 'Revenue', 'Rate'], ['Jan', '$1,200.50', '10%'], ['Feb', '($800)', '5%']]), 'column');
    expect(chart.categories).toEqual(['Jan', 'Feb']); expect(chart.series.map(s => s.values)).toEqual([[1200.5, -800], [10, 5]]);
  });
  it.each(['', '—', '12cats', '1,20', 'NaN', 'Infinity', '1e20'])('rejects an invalid numeric cell %s without inventing data', value => {
    expect(() => tableToChart(table([['X', 'Y'], ['1', value]]), 'line')).toThrow();
  });
  it('requires numeric X coordinates for scatter plots', () => expect(() => tableToChart(table([['X', 'Y'], ['Apples', '2']]), 'scatter')).toThrow(/numeric/i));
  it('rejects merged cells, irregular rows, missing data, and unsupported size', () => {
    const merged = table([['X', 'Y'], ['1', '2']]); Object.assign(merged.content[1].content[0], { attrs: { colspan: 2 } });
    expect(() => tableToChart(merged, 'line')).toThrow(/merged/i);
    expect(() => tableToChart(table([['X', 'Y'], ['1']]), 'line')).toThrow();
    expect(() => tableToChart(table([['X', 'Y']]), 'line')).toThrow();
    expect(() => tableToChart(table([['X', 'Y'], ...Array.from({length:41}, () => ['1','2'])]), 'line')).toThrow();
  });
  it('uses first row as data when there is no header', () => {
    const raw = table([['1','3'],['2','4']]); raw.content[0].content.forEach(cell => { cell.type = 'tableCell'; });
    expect(tableToChart(raw,'scatter').series[0].values).toEqual([3,4]);
  });
});
