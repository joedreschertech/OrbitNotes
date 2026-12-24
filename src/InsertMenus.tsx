import { useEffect, useRef, useState } from 'react';
import * as ContextMenu from '@radix-ui/react-context-menu';
import type { Editor } from '@tiptap/core';
import { INSERT_COMMANDS, runInsert } from './insert-commands';
import { selectWholeTable } from './SelectableTable';
import { TABLE_CHART_TYPES, type TableChartType } from './table-chart';
export function TableChartSubmenu({ onConvert }: { onConvert: (type: TableChartType) => void }) {
  return <ContextMenu.Sub><ContextMenu.SubTrigger className="format-menu-item">Turn into graph <span aria-hidden="true">›</span></ContextMenu.SubTrigger>
    <ContextMenu.Portal><ContextMenu.SubContent className="format-menu" alignOffset={-4} aria-label="Graph types">
      {TABLE_CHART_TYPES.map(type => <ContextMenu.Item key={type.value} className="format-menu-item" onSelect={() => onConvert(type.value)}>{type.label}</ContextMenu.Item>)}
    </ContextMenu.SubContent></ContextMenu.Portal>
  </ContextMenu.Sub>;
}
export function InsertSubmenu({ onInsert }: { onInsert: (id: string) => void }) {
  return <ContextMenu.Sub>
    <ContextMenu.SubTrigger className="format-menu-item">Insert <span aria-hidden="true">›</span></ContextMenu.SubTrigger>
    <ContextMenu.Portal><ContextMenu.SubContent className="format-menu insert-menu" aria-label="Insert content">
      {INSERT_COMMANDS.map(command => <ContextMenu.Item key={command.id} className="format-menu-item" onSelect={() => onInsert(command.id)}>
        <span>{command.label}</span><span className="format-menu-shortcut" aria-hidden="true">{command.slash}</span>
      </ContextMenu.Item>)}
    </ContextMenu.SubContent></ContextMenu.Portal>
  </ContextMenu.Sub>;
}
export function TableSubmenu({ editor }: { editor: Editor }) {
  const actions = [['rowBefore', 'Add row above'], ['rowAfter', 'Add row below'], ['columnBefore', 'Add column left'], ['columnAfter', 'Add column right'], ['toggleHeader', 'Toggle header row'], ['mergeCells', 'Merge selected cells'], ['splitCell', 'Split cell'], ['deleteRow', 'Delete row'], ['deleteColumn', 'Delete column'], ['deleteTable', 'Delete table']];
  return <ContextMenu.Sub><ContextMenu.SubTrigger className="format-menu-item">Table actions <span aria-hidden="true">›</span></ContextMenu.SubTrigger>
    <ContextMenu.Portal><ContextMenu.SubContent className="format-menu" aria-label="Table actions">
      <ContextMenu.Item className="format-menu-item" onSelect={() => selectWholeTable(editor)}>Select entire table</ContextMenu.Item>
      {actions.map(([id, label]) => <ContextMenu.Item className="format-menu-item" key={id} onSelect={() => runInsert(editor, id)}>{label}</ContextMenu.Item>)}
    </ContextMenu.SubContent></ContextMenu.Portal>
  </ContextMenu.Sub>;
}
type Query = { from: number; to: number; prefix: string; left: number; top: number };
export function SlashPicker({ editor }: { editor: Editor }) {
  const [query, setQuery] = useState<Query | null>(null);
  const [index, setIndex] = useState(0);
  const current = useRef<Query | null>(null);
  const selectionIndex = useRef(0);
  useEffect(() => {
    const update = () => {
      const { $from, empty } = editor.state.selection;
      const text = $from.parent.textBetween(0, $from.parentOffset, '\n', '\ufffc');
      const match = /(?:^|\s)(\/[a-z0-9]*)$/.exec(text);
      if (!empty || !match || editor.isActive('codeBlock') || editor.isActive('code')) { current.current = null; setQuery(null); return; }
      const coordinates = editor.view.coordsAtPos($from.pos);
      const next = { from: $from.pos - match[1].length, to: $from.pos, prefix: match[1], left: Math.min(coordinates.left, window.innerWidth - 330), top: Math.min(coordinates.bottom + 8, window.innerHeight - 340) };
      if (current.current?.prefix !== next.prefix) { selectionIndex.current = 0; setIndex(0); }
      current.current = next; setQuery(next);
    };
    const keydown = (event: KeyboardEvent) => {
      const q = current.current;
      if (!q) return;
      const commands = INSERT_COMMANDS.filter(item => item.slash.startsWith(q.prefix));
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); current.current = null; setQuery(null); return; }
      if (!commands.length || !['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      if (event.key === 'Enter') { choose(commands[selectionIndex.current].id, q); return; }
      selectionIndex.current = (selectionIndex.current + (event.key === 'ArrowDown' ? 1 : commands.length - 1)) % commands.length;
      setIndex(selectionIndex.current);
    };
    const choose = (id: string, q: Query) => {
      current.current = null; setQuery(null); editor.chain().focus().deleteRange({ from: q.from, to: q.to }).run();
      runInsert(editor, id, Object.fromEntries(['link', 'image', 'table', 'chart', 'sheet'].map(action => [action, () => window.dispatchEvent(new CustomEvent('joenotes:insert', { detail: action }))])));
    };
    editor.on('update', update); editor.on('selectionUpdate', update); editor.view.dom.addEventListener('keydown', keydown, true);
    return () => { editor.off('update', update); editor.off('selectionUpdate', update); editor.view.dom.removeEventListener('keydown', keydown, true); };
  }, [editor]);
  if (!query) return null;
  const commands = INSERT_COMMANDS.filter(item => item.slash.startsWith(query.prefix));
  if (!commands.length) return null;
  return <div className="slash-picker format-menu" role="listbox" aria-label="Insert commands" style={{ position: 'fixed', left: Math.max(8, query.left), top: Math.max(8, query.top), zIndex: 80, maxHeight: 320, overflowY: 'auto', minWidth: 290 }}>
    {commands.map((command, i) => <button type="button" role="option" aria-selected={i === index} key={command.id} className={`format-menu-item ${i === index ? 'active' : ''}`} onMouseDown={event => event.preventDefault()} onClick={() => {
      current.current = null; setQuery(null); editor.chain().focus().deleteRange({ from: query.from, to: query.to }).run();
      runInsert(editor, command.id, Object.fromEntries(['link', 'image', 'table', 'chart', 'sheet'].map(id => [id, () => window.dispatchEvent(new CustomEvent('joenotes:insert', { detail: id }))])));
    }}><span>{command.label}</span><span className="format-menu-shortcut">{command.slash}</span></button>)}
  </div>;
}
