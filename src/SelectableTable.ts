import { TableView } from '@tiptap/extension-table';
import { CellSelection, TableMap } from '@tiptap/pm/tables';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import type { Editor } from '@tiptap/core';
import './table-selection.css';
import './table-fit.css';
import { fitTable } from './table-fit';

export function selectedTable(editor: Editor): { node: PMNode; pos: number } | null {
  const selection = editor.state.selection;
  const selectedNode = editor.state.doc.nodeAt(selection.from);
  if (selectedNode?.type.name === 'table') return { node: selectedNode, pos: selection.from };
  for (let depth = selection.$from.depth; depth > 0; depth--) {
    if (selection.$from.node(depth).type.name === 'table') return { node: selection.$from.node(depth), pos: selection.$from.before(depth) };
  }
  return null;
}

export function selectWholeTable(editor: Editor): void {
  const table = selectedTable(editor);
  if (table) selectTableAt(editor.view, table.pos, table.node);
}

function selectTableAt(view: EditorView, pos: number, node: PMNode) {
  const map = TableMap.get(node);
  const selection = CellSelection.create(view.state.doc, pos + 1 + map.map[0], pos + 1 + map.map[map.map.length - 1]);
  view.dispatch(view.state.tr.setSelection(selection));
  view.focus();
}

export class SelectableTableView extends TableView {
  private disposeFit: () => void;
  constructor(node: PMNode, cellMinWidth: number, view: EditorView, attributes?: Record<string, unknown>) {
    super(node, cellMinWidth, view, attributes);
    this.dom.classList.add('selectable-table');
    const handle = document.createElement('button');
    handle.type = 'button'; handle.contentEditable = 'false'; handle.className = 'table-select-handle';
    handle.setAttribute('aria-label', 'Select entire table'); handle.title = 'Select entire table';
    handle.innerHTML = '<span aria-hidden="true">⠿</span><span>Table</span>';
    handle.addEventListener('mousedown', event => event.preventDefault());
    handle.addEventListener('click', () => {
      const position = view.posAtDOM(this.contentDOM, 0);
      const resolved = view.state.doc.resolve(position);
      for (let depth = resolved.depth; depth > 0; depth--) {
        if (resolved.node(depth).type.name === 'table') { selectTableAt(view, resolved.before(depth), resolved.node(depth)); break; }
      }
    });
    this.dom.prepend(handle);
    this.disposeFit = fitTable(this.dom, this.table);
  }
  destroy() { this.disposeFit(); }
  stopEvent(event: Event) { return event.target instanceof Element && Boolean(event.target.closest('.table-select-handle')); }
}
