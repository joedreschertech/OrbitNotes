import { Extension } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export type NoteMatch = { from: number; to: number };
export type FindState = { query: string; caseSensitive: boolean; active: number; matches: NoteMatch[] };
export const noteFindKey = new PluginKey<FindState>('noteFind');
export const emptyFind: FindState = { query: '', caseSensitive: false, active: 0, matches: [] };

export function findNoteMatches(doc: Node, query: string, caseSensitive: boolean): NoteMatch[] {
  if (!query) return [];
  const matches: NoteMatch[] = [];
  const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(literal, caseSensitive ? 'g' : 'gi');
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // A placeholder per inline atom preserves document positions and prevents
    // a search from crossing an image, equation or hard break invisibly.
    let text = '';
    node.forEach(child => { text += child.isText ? child.text : '\uFFFC'.repeat(child.nodeSize); });
    for (const match of text.matchAll(pattern)) matches.push({ from: pos + 1 + match.index, to: pos + 1 + match.index + match[0].length });
    return false;
  });
  return matches;
}

export const NoteFindExtension = Extension.create({
  name: 'noteFind',
  addProseMirrorPlugins() {
    return [new Plugin<FindState>({
      key: noteFindKey,
      state: {
        init: () => emptyFind,
        apply: (transaction, previous) => {
          const change = transaction.getMeta(noteFindKey) as Partial<FindState> | undefined;
          if (!change && !transaction.docChanged) return previous;
          const next = { ...previous, ...change };
          const matches = findNoteMatches(transaction.doc, next.query, next.caseSensitive);
          return { ...next, matches, active: matches.length ? ((next.active % matches.length) + matches.length) % matches.length : 0 };
        },
      },
      props: {
        decorations: state => {
          const find = noteFindKey.getState(state) ?? emptyFind;
          return DecorationSet.create(state.doc, find.matches.map((match, index) => Decoration.inline(match.from, match.to, {
            class: index === find.active ? 'note-find-match note-find-current' : 'note-find-match',
            ...(index === find.active ? { 'data-note-find-current': 'true' } : {}),
          })));
        },
      },
    })];
  },
});
