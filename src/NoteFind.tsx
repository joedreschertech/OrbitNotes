import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/core';
import { ArrowDown, ArrowUp, CaseSensitive, Search, X } from 'lucide-react';
import { emptyFind, noteFindKey, type FindState } from './note-find';
import './note-find.css';

export function NoteFind({ editor, noteId, host }: { editor: Editor; noteId: string; host?: HTMLElement | null }) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState<FindState>(emptyFind);
  const input = useRef<HTMLInputElement>(null);
  const update = (change: Partial<FindState>) => {
    if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(noteFindKey, change).setMeta('addToHistory', false));
  };
  const close = () => { setOpen(false); update({ query: '', active: 0 }); editor.commands.focus(); };
  useEffect(() => {
    const refresh = () => setFind(noteFindKey.getState(editor.state) ?? emptyFind);
    editor.on('transaction', refresh);
    return () => { editor.off('transaction', refresh); };
  }, [editor]);
  useEffect(() => { setOpen(false); update({ ...emptyFind }); }, [editor, noteId]);
  useEffect(() => {
    const show = () => {
      const { from, to } = editor.state.selection;
      const selected = editor.state.doc.textBetween(from, to, ' ');
      if (selected && !selected.includes('\n')) update({ query: selected, active: 0 });
      setOpen(true);
      requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); });
    };
    const keyboard = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f' && !event.altKey && !event.shiftKey) {
        event.preventDefault(); event.stopPropagation(); show();
      }
    };
    window.addEventListener('keydown', keyboard, true);
    window.addEventListener('joenotes:find', show);
    const unsubscribe=window.joeDesktop?.onFind?.(show);
    return () => { window.removeEventListener('keydown', keyboard, true); window.removeEventListener('joenotes:find', show); unsubscribe?.(); };
  }, [editor]);
  useEffect(() => {
    if (!open || !find.matches.length) return;
    const frame = requestAnimationFrame(() => editor.view.dom.querySelector('[data-note-find-current]')?.scrollIntoView({ block: 'center', inline: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [editor, open, find.active, find.query, find.caseSensitive, find.matches.length]);
  if (!open) return null;
  const move = (direction: number) => update({ active: find.active + direction });
  const bar = <div className="note-find-bar" role="search" aria-label="Search current note" onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    if (event.key === 'Enter') { event.preventDefault(); move(event.shiftKey ? -1 : 1); }
  }}>
    <Search size={15} aria-hidden="true" />
    <input ref={input} type="search" aria-label="Find in note" placeholder="Find in note…" value={find.query}
      onChange={event => update({ query: event.target.value, active: 0 })} />
    <span className="note-find-count" role="status" aria-live="polite">{!find.query ? 'Find text' : find.matches.length ? `${find.active + 1} of ${find.matches.length}` : 'No matches'}</span>
    <button type="button" aria-label="Match case" title="Match case" aria-pressed={find.caseSensitive} onClick={() => update({ caseSensitive: !find.caseSensitive, active: 0 })}><CaseSensitive size={17} /></button>
    <button type="button" aria-label="Previous match" title="Previous match (Shift Enter)" disabled={!find.matches.length} onClick={() => move(-1)}><ArrowUp size={16} /></button>
    <button type="button" aria-label="Next match" title="Next match (Enter)" disabled={!find.matches.length} onClick={() => move(1)}><ArrowDown size={16} /></button>
    <button type="button" aria-label="Close find" title="Close find (Escape)" onClick={close}><X size={16} /></button>
  </div>;
  return host ? createPortal(bar, host) : bar;
}
