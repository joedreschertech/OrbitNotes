import type { JSONContent } from '@tiptap/core';
import { CHART_LIMITS, defaultChartData, type ChartData, type ChartType } from './chart-model';

export type TableChartType = ChartType | 'connectedScatter';
export const TABLE_CHART_TYPES: { value: TableChartType; label: string }[] = [
  { value: 'connectedScatter', label: 'Scatter with connected points' },
  { value: 'scatter', label: 'Scatter · points only' },
  { value: 'line', label: 'Line' }, { value: 'column', label: 'Column' },
  { value: 'bar', label: 'Bar' }, { value: 'area', label: 'Area' },
  { value: 'pie', label: 'Pie' }, { value: 'doughnut', label: 'Doughnut' }, { value: 'radar', label: 'Radar' },
];
const cellText = (node: JSONContent): string => node.text ?? (node.content ?? []).map(cellText).join(node.type === 'tableCell' || node.type === 'tableHeader' ? ' ' : '');

function numberFromCell(value: string, location: string): number {
  let raw = value.trim().replaceAll('\u2212', '-');
  const negative = /^\(.*\)$/.test(raw);
  if (negative) raw = raw.slice(1, -1);
  raw = raw.replace(/^[$£€¥]\s*/, '').replace(/%$/, '').trim();
  // Thousands separators are accepted only as complete groups; blanks and placeholders are never zero.
  if (!/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) throw new Error(`${location} needs a number. The table has not been changed.`);
  const parsed = Number(raw.replaceAll(',', '')) * (negative ? -1 : 1);
  if (!Number.isFinite(parsed) || Math.abs(parsed) > CHART_LIMITS.value) throw new Error(`${location} is outside the supported numeric range.`);
  return parsed;
}

export function tableToChart(table: JSONContent, type: TableChartType): ChartData {
  const rows = table.content ?? [];
  const width = rows[0]?.content?.length ?? 0;
  if (table.type !== 'table' || !width || width < 2 || !rows.length) throw new Error('Use a table with an X/category column and at least one numeric series.');
  if (rows.some(row => row.content?.length !== width)) throw new Error('Every table row must have the same number of columns.');
  if (rows.some(row => row.content?.some(cell => (cell.attrs?.colspan ?? 1) !== 1 || (cell.attrs?.rowspan ?? 1) !== 1))) throw new Error('Split merged cells before creating a graph.');
  const header = rows[0].content!.every(cell => cell.type === 'tableHeader');
  const raw = rows.map(row => row.content!.map(cell => cellText(cell).trim()));
  const body = header ? raw.slice(1) : raw;
  if (!body.length) throw new Error('Add at least one data row below the table header.');
  if (body.length > CHART_LIMITS.categories || width - 1 > CHART_LIMITS.series) throw new Error('A graph supports up to 40 rows and 8 numeric series.');
  if (raw.flat().some(cell => cell.length > CHART_LIMITS.text)) throw new Error('Keep table labels and cells to 120 characters.');
  if (body.some(row => row[0] === '')) throw new Error('Every data row needs an X value or category label.');
  const scatter = type === 'scatter' || type === 'connectedScatter';
  const parsed = body.map((row, i) => ({
    category: scatter ? String(numberFromCell(row[0], `Row ${i + (header ? 2 : 1)}, X value (numeric)`)) : row[0],
    values: row.slice(1).map((value, c) => numberFromCell(value, `Row ${i + (header ? 2 : 1)}, column ${c + 2}`)),
  }));
  // Sort complete rows, keeping X and every Y paired, for an economic curve rather than a zig-zag.
  const ordered = type === 'connectedScatter' ? [...parsed].sort((a, b) => Number(a.category) - Number(b.category)) : parsed;
  const series = raw[0].slice(1).map((name, c) => ({ name: header ? name || `Series ${c + 1}` : `Series ${c + 1}`, values: ordered.map(row => row.values[c]) }));
  return { ...defaultChartData(scatter ? 'scatter' : type), title: '', categories: ordered.map(row => row.category), series,
    xAxisTitle: header ? raw[0][0] : '', yAxisTitle: header && series.length === 1 ? series[0].name : '', connectPoints: type === 'connectedScatter' };
}
