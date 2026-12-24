import { Plugin } from '@tiptap/pm/state';
import { Extension, InputRule, Mark, Node, mergeAttributes } from '@tiptap/core';
import { resolveSlashCommand, resolveImmediateFraction, runInsert, insertEquation } from './insert-commands';
import { normalizeFontSize, normalizeIndent, standaloneMultiplication } from './text-format';
import {ReactNodeViewRenderer} from '@tiptap/react';
import {ImageView} from './ImageView';
import {normalizeImageLayout,imageOffset} from './image-layout';

declare module '@tiptap/core' {
  interface Storage { equation: { pendingFocusPosition: number | null } }
}


export const arrowReplacement = (sequence: string): string | null =>
  ({ '<->': '↔', '←>': '↔', '->': '→', '<-': '←', '=>': '⇒', '<=': '⇐' }[sequence] ?? null);

export const wikiTarget = (title: string): string | null =>
  title.trim() ? `joenote:${encodeURIComponent(title.trim())}` : null;

export function safeLink(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return ['http:', 'https:', 'joenote:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

export const WritingShortcuts = Extension.create({
  name: 'writingShortcuts',
  priority: 1000,
  addInputRules() {
    return [
      new InputRule({
        find: /(?:^|\s)x $/,
        handler: ({ state, range, match }) => {
          if (state.selection.$from.parent.type.name === 'codeBlock' ||
            state.selection.$from.marks().some(mark => ['code', 'link'].includes(mark.type.name))) return null;
          const replacement = standaloneMultiplication(match[0]);
          if (replacement) state.tr.insertText(replacement, range.from, range.to);
        },
      }),
      new InputRule({
        find: /(<->|←>|->|<-|=>|<=)$/,
        handler: ({ state, range, match }) => {
          const replacement = arrowReplacement(match[1]);
          if (replacement) state.tr.insertText(replacement, range.from, range.to);
        },
      }),
      new InputRule({
        find: /^---$/,
        handler: ({ chain, range }) => {
          chain().deleteRange(range).setHorizontalRule().run();
        },
      }),
      new InputRule({
        find: /\[\[([^\]\n]+)\]\]$/,
        handler: ({ state, range, match }) => {
          const href = wikiTarget(match[1]);
          const mark = state.schema.marks.link;
          if (href && mark) state.tr.replaceWith(range.from, range.to,
            state.schema.text(match[1], [mark.create({ href })]));
        },
      }),
    ];
  },
  addKeyboardShortcuts() {
    return {
      Tab: () => this.editor.commands.sinkListItem('listItem') || this.editor.commands.sinkListItem('taskItem') || changeListIndent(this.editor, 1),
      Backspace: () => {
        const { empty, $from } = this.editor.state.selection;
        if (!empty || $from.parentOffset !== 0) return false;
        return changeListIndent(this.editor, -1) || this.editor.commands.liftListItem('listItem') || this.editor.commands.liftListItem('taskItem');
      },
      'Shift-Tab': () => changeListIndent(this.editor, -1) || this.editor.commands.liftListItem('listItem') || this.editor.commands.liftListItem('taskItem'),
    };
  },
});

export const Equation = Node.create({
  name: 'equation',
  addStorage() { return { pendingFocusPosition: null as number | null }; },
  addProseMirrorPlugins() {
    const storage = this.storage;
    return [new Plugin({
      view: view => {
        const cancel = () => { storage.pendingFocusPosition = null; };
        const key = (event: KeyboardEvent) => {
          if (storage.pendingFocusPosition === null || !['Escape', 'Enter'].includes(event.key)) return;
          if (!(event.target instanceof globalThis.Node) || !view.dom.contains(event.target)) return;
          if (event.composedPath().some(target => target instanceof Element && target.tagName === 'MATH-FIELD')) return;
          cancel(); event.preventDefault(); event.stopPropagation(); view.focus();
        };
        const pointer = (event: PointerEvent) => {
          if (!event.composedPath().some(target => target instanceof Element && target.tagName === 'MATH-FIELD')) cancel();
        };
        window.addEventListener('keydown', key, true);
        window.addEventListener('pointerdown', pointer, true);
        return {
          update: current => {
            const pos = storage.pendingFocusPosition;
            if (pos !== null && (!current.state.selection.empty || current.state.selection.from !== pos + 1 || current.state.doc.nodeAt(pos)?.type.name !== 'equation')) cancel();
          },
          destroy: () => { cancel(); window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', pointer, true); },
        };
      },
    })];
  },
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() { return { latex: { default: '' }, display: { default: false } }; },
  parseHTML() { return [{ tag: 'span[data-equation]' }]; },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-equation': '', class: 'equation' }), HTMLAttributes.latex];
  },

});


function changeListIndent(editor: import('@tiptap/core').Editor, direction: 1 | -1): boolean {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (!['listItem', 'taskItem'].includes(node.type.name)) continue;
    const current = normalizeIndent(node.attrs.indent);
    if (direction < 0 && current === 0) return false;
    const indent = Math.max(0, Math.min(6, current + direction));
    editor.view.dispatch(editor.state.tr.setNodeMarkup($from.before(depth), undefined, { ...node.attrs, indent }));
    return true;
  }
  return false;
}

export const ListIndent = Extension.create({
  name: 'listIndent',
  addGlobalAttributes() {
    return [{ types: ['listItem', 'taskItem'], attributes: { indent: {
      default: 0,
      parseHTML: element => normalizeIndent(Number(element.getAttribute('data-indent'))),
      renderHTML: attributes => ({ 'data-indent': normalizeIndent(attributes.indent) }),
    } } }];
  },
});

export const TextSize = Mark.create({
  name: 'textSize',
  addAttributes() {
    return { fontSize: {
      default: null,
      parseHTML: element => normalizeFontSize(element.style.fontSize),
      renderHTML: attributes => {
        const size = normalizeFontSize(attributes.fontSize);
        return size ? { style: `font-size: ${size}` } : {};
      },
    } };
  },
  parseHTML() { return [{ tag: 'span[style]', getAttrs: element => normalizeFontSize(element.style.fontSize) ? {} : false }]; },
  renderHTML({ HTMLAttributes }) { return ['span', mergeAttributes(HTMLAttributes), 0]; },
});


export const SlashCommands = Extension.create({
  name: 'slashCommands',
  priority: 1100,
  addKeyboardShortcuts() {
    return {
      '/': () => {
        const { selection } = this.editor.state;
        if (!selection.empty || selection.$from.parent.type.name === 'codeBlock' ||
          selection.$from.marks().some(mark => ['code', 'link'].includes(mark.type.name))) return false;
        const text = selection.$from.parent.textBetween(0, selection.$from.parentOffset, '\n', '\ufffc');
        const fraction = resolveImmediateFraction(text);
        if (!fraction) return false;
        return insertEquation(this.editor, `\\frac{${fraction.numerator}}{\\placeholder{}}`,
          { from: selection.from - fraction.length, to: selection.from });
      },
      Space: () => {
        const { selection } = this.editor.state;
        if (!selection.empty || selection.$from.parent.type.name === 'codeBlock' ||
          selection.$from.marks().some(mark => ['code', 'link'].includes(mark.type.name))) return false;
        const text = selection.$from.parent.textBetween(0, selection.$from.parentOffset, '\n', '\ufffc');
        const command = resolveSlashCommand(`${text} `);
        if (!command) return false;
        const from = selection.from - command.length + 1;
        this.editor.commands.deleteRange({ from, to: selection.from });
        if (command.id === 'fraction' && command.numerator !== undefined) {
          insertEquation(this.editor, `\\frac{${command.numerator || '\\placeholder{}'}}{\\placeholder{}}`);
          return true;
        }
        if (['image', 'link', 'table', 'chart', 'sheet'].includes(command.id)) {
          this.editor.view.dom.dispatchEvent(new CustomEvent('joenotes:insert', { bubbles: true, detail: command.id }));
          return true;
        }
        return runInsert(this.editor, command.id, {}, false);
      },
    };
  },
});

export const Superscript = Mark.create({
  name: 'superscript', excludes: 'subscript',
  parseHTML() { return [{ tag: 'sup' }]; },
  renderHTML({ HTMLAttributes }) { return ['sup', mergeAttributes(HTMLAttributes), 0]; },
});
export const Subscript = Mark.create({
  name: 'subscript', excludes: 'superscript',
  parseHTML() { return [{ tag: 'sub' }]; },
  renderHTML({ HTMLAttributes }) { return ['sub', mergeAttributes(HTMLAttributes), 0]; },
});

export function safeImageSource(value: unknown): string | null {
  return typeof value === 'string' && value.length <= 2_800_000 &&
    /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : null;
}

export const ImageNode = Node.create({
  name: 'image', group: 'block', atom: true, draggable: true,
  addAttributes() {
    return {
      src: { default: null, parseHTML: element => safeImageSource(element.getAttribute('src')),
        renderHTML: attrs => ({ src: safeImageSource(attrs.src) ?? '' }) },
      alt: { default: '', parseHTML: element => (element.getAttribute('alt') ?? '').slice(0, 500) },
      title: { default: '', parseHTML: element => (element.getAttribute('title') ?? '').slice(0, 500) },
      align: {default:'left',parseHTML:element=>['left','center','right'].includes(element.getAttribute('data-align')??'')?element.getAttribute('data-align'):'left',renderHTML:attrs=>({'data-align':['left','center','right'].includes(attrs.align)?attrs.align:'left'})},
      layout:{default:'inline',parseHTML:element=>normalizeImageLayout(element.getAttribute('data-layout')),renderHTML:attrs=>({'data-layout':normalizeImageLayout(attrs.layout)})},
      offsetX:{default:0,parseHTML:element=>imageOffset(Number(element.getAttribute('data-offset-x'))),renderHTML:attrs=>({'data-offset-x':imageOffset(attrs.offsetX)})},
      offsetY:{default:0,parseHTML:element=>imageOffset(Number(element.getAttribute('data-offset-y'))),renderHTML:attrs=>({'data-offset-y':imageOffset(attrs.offsetY)})},
      width: { default: null,
        parseHTML: element => { const width = Number(element.getAttribute('width')); return width >= 100 && width <= 1200 ? width : null; },
        renderHTML: attrs => { const width = Number(attrs.width); return width >= 100 && width <= 1200 ? { width } : {}; } },
    };
  },
  parseHTML() { return [{ tag: 'img[src]', getAttrs: element => safeImageSource(element.getAttribute('src')) ? {} : false }]; },
  renderHTML({ HTMLAttributes }) { return ['img', mergeAttributes(HTMLAttributes, { class: 'note-image' })]; },
  addNodeView(){return ReactNodeViewRenderer(ImageView);},
});
