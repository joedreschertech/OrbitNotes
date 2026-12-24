import { useState } from 'react';
import { Modal } from './Dialogs';
import { ChartGraphic } from './ChartGraphic';
import { CHART_PALETTES, defaultChartData, normalizeChartData, parseChartDelimited, updateChartCell, type ChartData, type ChartType } from './chart-model';
import './chart.css';

const types: { value: ChartType; label: string }[] = [
  { value: 'column', label: 'Column' }, { value: 'bar', label: 'Bar' }, { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' }, { value: 'pie', label: 'Pie' }, { value: 'doughnut', label: 'Doughnut' },
  { value: 'scatter', label: 'Scatter' }, { value: 'radar', label: 'Radar' },
];
const palettes = Object.entries(CHART_PALETTES).map(([name, colors]) => ({ name, colors: [...colors] }));

const numericDrafts = (data: ChartData) => data.categories.map((_, row) => data.series.map(series => String(series.values[row])));
const validDraft = (value: string) => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) && Number.isFinite(Number(value)) && Math.abs(Number(value)) <= 1e12;

export function ChartDialog({ initial, editing, onClose, onSave }: {
  initial?: ChartData; editing: boolean; onClose: () => void; onSave: (data: ChartData) => void;
}) {
  const [data, setData] = useState(() => normalizeChartData(initial ?? defaultChartData()));
  const [drafts, setDrafts] = useState(() => numericDrafts(data));
  const [pasted, setPasted] = useState('');
  const [error, setError] = useState('');
  const invalid = drafts.some(row => row.some(value => !validDraft(value)));
  const patch = (next: Partial<ChartData>) => { setData(current => normalizeChartData({ ...current, ...next })); setError(''); };
  const importData = (text: string) => {
    try { const parsed = parseChartDelimited(text); patch(parsed); setDrafts(numericDrafts({...data,...parsed})); return true; }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Check the pasted data.'); return false; }
  };
  const setCell = (row: number, col: number, value: string) => {
    setDrafts(current => current.map((values,r) => r === row ? values.map((v,c) => c === col ? value : v) : values));
    setError('');
    if (!validDraft(value)) return;
    try { setData(current => updateChartCell(current, row, col + 1, value)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Enter a finite number.'); }
  };
  return <Modal title={editing ? 'Edit chart' : 'Insert chart'} open onClose={onClose} description="Choose a chart, enter your data, and preview it before adding it to your note.">
    <form className="chart-composer" onSubmit={event => { event.preventDefault(); if (!error && !invalid) onSave(normalizeChartData(data)); }}>
      <div className="chart-options">
        <label>Chart type<select className="form-input" aria-label="Chart type" value={data.type} onChange={event => patch({ type: event.target.value as ChartType })}>{types.map(type => <option value={type.value} key={type.value}>{type.label}</option>)}</select></label>
        <label>Chart title<input className="form-input" aria-label="Chart title" maxLength={200} value={data.title} onChange={event => patch({ title: event.target.value })} /></label>
        {['column', 'bar', 'area'].includes(data.type) && <label>Arrangement<select className="form-input" aria-label="Chart arrangement" value={data.variant} onChange={event => patch({ variant: event.target.value as ChartData['variant'] })}><option value="grouped">Grouped</option><option value="stacked">Stacked</option><option value="percent">100% stacked</option></select></label>}
      </div>
      <div className="chart-live-preview" aria-label="Chart preview"><ChartGraphic data={data} /></div>
      <fieldset className="chart-data-section"><legend>Chart data</legend>
        <p className="chart-hint">Each row is a category. Each column is a series. Paste a spreadsheet directly into the grid, or use the import field below.</p>
        <div className="chart-data-scroll" onPaste={event => {
          const text = event.clipboardData.getData('text/plain');
          if (text.includes('\t') || text.includes('\n')) { event.preventDefault(); importData(text); }
        }}><table className="chart-data-grid"><thead><tr><th scope="col">Category</th>{data.series.map((series, col) => <th scope="col" key={col}>
          <input aria-label={`Series ${col + 1} name`} maxLength={120} value={series.name} onChange={event => patch({ series: data.series.map((s, i) => i === col ? { ...s, name: event.target.value } : s) })} />
          <button type="button" aria-label={`Remove series ${col + 1}`} disabled={data.series.length === 1} onClick={() => { patch({ series: data.series.filter((_, i) => i !== col) }); setDrafts(current => current.map(row => row.filter((_,i) => i !== col))); }}>×</button>
        </th>)}<th scope="col" className="sr-only">Remove category</th></tr></thead><tbody>{data.categories.map((category, row) => <tr key={row}>
          <th scope="row"><input aria-label={`Category ${row + 1}`} maxLength={120} value={category} onChange={event => patch({ categories: data.categories.map((name, i) => i === row ? event.target.value : name) })} /></th>
          {data.series.map((_, col) => <td key={col}><input aria-label={`Value row ${row + 1} series ${col + 1}`} inputMode="decimal" value={drafts[row][col]} aria-invalid={!validDraft(drafts[row][col])} onChange={event => setCell(row, col, event.target.value)} /></td>)}
          <td><button type="button" aria-label={`Remove category ${row + 1}`} disabled={data.categories.length === 1} onClick={() => { patch({ categories: data.categories.filter((_, i) => i !== row), series: data.series.map(series => ({ ...series, values: series.values.filter((_, i) => i !== row) })) }); setDrafts(current => current.filter((_,i) => i !== row)); }}>×</button></td>
        </tr>)}</tbody></table></div>
        <div className="chart-data-actions"><button className="secondary-button" type="button" disabled={data.categories.length >= 40} onClick={() => { patch({ categories: [...data.categories, `Category ${data.categories.length + 1}`], series: data.series.map(series => ({ ...series, values: [...series.values, 0] })) }); setDrafts(current => [...current,data.series.map(() => '0')]); }}>Add category</button>
          <button className="secondary-button" type="button" disabled={data.series.length >= 8} onClick={() => { patch({ series: [...data.series, { name: `Series ${data.series.length + 1}`, values: data.categories.map(() => 0) }] }); setDrafts(current => current.map(row => [...row,'0'])); }}>Add series</button>
          <button className="secondary-button" type="button" disabled={data.categories.length > 8} title={data.categories.length > 8 ? 'Use eight or fewer categories to switch rows and columns.' : undefined} onClick={() => { patch({ categories: data.series.map(series => series.name), series: data.categories.map((name, row) => ({ name, values: data.series.map(series => series.values[row]) })) }); setDrafts(current => data.series.map((_,col) => current.map(row => row[col]))); }}>Switch rows / columns</button></div>
        <details><summary>Paste CSV or spreadsheet data</summary><textarea className="form-input" aria-label="Paste CSV or spreadsheet data" value={pasted} onChange={event => setPasted(event.target.value)} placeholder={'Category,Series 1,Series 2\nJanuary,12,20\nFebruary,18,24'} />
          <button className="secondary-button" type="button" onClick={() => importData(pasted)}>Use pasted data</button></details>
      </fieldset>
      <div className="chart-options"><label>Horizontal axis title<input className="form-input" aria-label="Horizontal axis title" value={data.xAxisTitle} maxLength={120} onChange={event => patch({ xAxisTitle: event.target.value })} /></label>
        <label>Vertical axis title<input className="form-input" aria-label="Vertical axis title" value={data.yAxisTitle} maxLength={120} onChange={event => patch({ yAxisTitle: event.target.value })} /></label>
        <label>Colors<select className="form-input" aria-label="Chart colors" value={palettes.find(palette => palette.colors[0] === data.palette[0])?.name ?? ''} onChange={event => patch({ palette: palettes.find(palette => palette.name === event.target.value)!.colors })}><option value="" disabled>Custom</option>{palettes.map(palette => <option key={palette.name}>{palette.name}</option>)}</select></label></div>
      <div className="chart-display-options">{([['showLegend', 'Legend'], ['showGrid', 'Grid lines'], ['showLabels', 'Data labels']] as const).map(([key, label]) => <label key={key}><input type="checkbox" checked={data[key]} onChange={event => patch({ [key]: event.target.checked })} />{label}</label>)}</div>
      {data.type === 'scatter' && <label className="chart-hint"><input type="checkbox" checked={Boolean(data.connectPoints)} onChange={event => patch({ connectPoints: event.target.checked })} /> Connect points with lines</label>}
      {['pie', 'doughnut'].includes(data.type) && <p className="chart-hint">Pie and doughnut charts display the first series. Choose another chart type to compare multiple series.</p>}
      {error && <p role="alert" className="form-error">{error}</p>}
      {invalid && <p role="alert" className="form-error">Enter a number between −1 trillion and 1 trillion in each chart value.</p>}
      <div className="modal-actions"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={Boolean(error) || invalid}>{editing ? 'Save chart' : 'Insert chart'}</button></div>
    </form>
  </Modal>;
}
