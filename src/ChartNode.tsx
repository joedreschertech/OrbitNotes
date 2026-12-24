import { Node, mergeAttributes } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { ChartGraphic } from './ChartGraphic';
import { defaultChartData, isChartData, normalizeChartData } from './chart-model';
import './chart.css';

function ChartView({ node, getPos, editor, selected }: NodeViewProps) {
  const edit = () => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    editor.commands.setNodeSelection(pos);
    window.dispatchEvent(new CustomEvent('joenotes:chart-edit', { detail: { pos, data: node.attrs.data } }));
  };
  return <NodeViewWrapper className={`chart-node ${selected ? 'is-selected' : ''}`} data-type="chart" contentEditable={false}>
    <div onDoubleClick={edit}><ChartGraphic data={normalizeChartData(node.attrs.data)} /></div>
    <div className="chart-node-actions"><button type="button" className="secondary-button" onClick={edit}>Edit chart</button>
      <button type="button" className="secondary-button" onClick={() => {
        const pos = getPos();
        if (typeof pos === 'number') editor.chain().focus().deleteRange({ from: pos, to: pos + node.nodeSize }).run();
      }}>Remove chart</button></div>
  </NodeViewWrapper>;
}

export const ChartNode = Node.create({
  name: 'chart', group: 'block', atom: true, draggable: true,
  addAttributes() { return { data: {
    default: defaultChartData(),
    parseHTML: element => {
      try {
        const text = element.getAttribute('data-chart');
        if (!text || text.length > 100000) return defaultChartData();
        const data: unknown = JSON.parse(text);
        return isChartData(data) ? data : defaultChartData();
      } catch { return defaultChartData(); }
    },
    renderHTML: attrs => ({ 'data-chart': JSON.stringify(normalizeChartData(attrs.data)) }),
  } }; },
  parseHTML() { return [{ tag: 'figure[data-type="chart"]' }]; },
  renderHTML({ HTMLAttributes }) { return ['figure', mergeAttributes(HTMLAttributes, { 'data-type': 'chart' }), 'Chart']; },
  addNodeView() { return ReactNodeViewRenderer(ChartView); },
});
