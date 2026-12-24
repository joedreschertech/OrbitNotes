import type { Editor } from '@tiptap/core';

export const INSERT_COMMANDS = [
  { id: 'fraction', label: 'Fraction', slash: '/frac', description: 'Stacked fraction in the current line', group: 'Math' },
  { id: 'equation', label: 'Equation', slash: '/math', description: 'Editable inline equation', group: 'Math' },
  { id: 'sqrt', label: 'Square root', slash: '/sqrt', description: 'Inline square root', group: 'Math' },
  { id: 'sum', label: 'Summation', slash: '/sum', description: 'Sum with upper and lower limits', group: 'Math' },
  { id: 'integral', label: 'Integral', slash: '/integral', description: 'Integral with limits', group: 'Math' },
  { id: 'sheet', label: 'JoeCells sheet', slash: '/sheet', description: 'Create a full spreadsheet linked to this note', group: 'Insert' },
  { id: 'table', label: 'Table', slash: '/table', description: 'Organize information in rows and columns', group: 'Insert' },
  { id: 'chart', label: 'Chart', slash: '/chart', description: 'Create a graph with editable chart data', group: 'Insert' },
  { id: 'image', label: 'Image', slash: '/image', description: 'Insert a local image into the note', group: 'Insert' },
  { id: 'link', label: 'Link', slash: '/link', description: 'Link to a website or another note', group: 'Insert' },
  { id: 'divider', label: 'Horizontal line', slash: '/line', description: 'Separate sections with a full line', group: 'Insert' },
  { id: 'date', label: 'Current date', slash: '/date', description: 'Insert today’s date', group: 'Insert' },
  { id: 'time', label: 'Current time', slash: '/time', description: 'Insert the current time', group: 'Insert' },
  { id: 'bulletList', label: 'Bullet list', slash: '/bullet', description: 'Nested bullets with Tab and Backspace', group: 'Lists' },
  { id: 'orderedList', label: 'Numbered list', slash: '/number', description: 'Automatically numbered items', group: 'Lists' },
  { id: 'taskList', label: 'Checklist', slash: '/todo', description: 'Tasks with checkboxes', group: 'Lists' },
  { id: 'quote', label: 'Quote', slash: '/quote', description: 'A quotation or callout', group: 'Blocks' },
  { id: 'codeBlock', label: 'Code block', slash: '/code', description: 'Preserve code and spacing', group: 'Blocks' },
  { id: 'heading1', label: 'Heading 1', slash: '/h1', description: 'Large section heading', group: 'Text' },
  { id: 'heading2', label: 'Heading 2', slash: '/h2', description: 'Medium section heading', group: 'Text' },
  { id: 'heading3', label: 'Heading 3', slash: '/h3', description: 'Small section heading', group: 'Text' },
  { id: 'paragraph', label: 'Normal text', slash: '/text', description: 'Regular paragraph', group: 'Text' },
  { id: 'highlight', label: 'Highlight', slash: '/highlight', description: 'Highlight selected text or what you type next', group: 'Text' },
  { id: 'superscript', label: 'Superscript', slash: '/sup', description: 'Raised text for powers and annotations', group: 'Text' },
  { id: 'subscript', label: 'Subscript', slash: '/sub', description: 'Lowered text for notation', group: 'Text' },
] as const;

export type InsertId = typeof INSERT_COMMANDS[number]['id'];
export interface InsertHooks { sheet?: () => void; link?: () => void; image?: () => void; table?: () => void; chart?: () => void }
const aliases: Readonly<Record<string, string>> = {
  fraction: 'fraction', frack: 'fraction', equation: 'equation', checklist: 'taskList', bullets: 'bulletList',
  numbered: 'orderedList', hr: 'divider', paragraph: 'paragraph', graph: 'chart',
};

export function resolveSlashCommand(text: string): { id: string; length: number; numerator?: string } | null {
  const command = /(?:^|\s)(\/([a-z][a-z0-9]*) )$/.exec(text);
  if (command) {
    const id = INSERT_COMMANDS.find(item => item.slash === `/${command[2]}`)?.id ?? aliases[command[2]];
    return id ? { id, length: command[1].length } : null;
  }
  const fraction = /(?:^|\s)((\d+(?:\.\d+)?|[a-zA-Z])\/ )$/.exec(text);
  return fraction ? { id: 'fraction', length: fraction[1].length, numerator: fraction[2] ?? '' } : null;
}

// A complete trailing token avoids treating URL/path segments as numerators.
export function resolveImmediateFraction(text: string): { length: number; numerator: string } | null {
  const match = /(?:^|\s)([a-zA-Z][a-zA-Z0-9]*|[+-]?\d+(?:\.\d+)?)$/.exec(text);
  return match ? { length: match[1].length, numerator: match[1] } : null;
}

export function insertEquation(editor: Editor, latex: string, range?: { from: number; to: number }): boolean {
  editor.view.focus();
  const storage = editor.storage.equation as { pendingFocusPosition: number | null };
  storage.pendingFocusPosition = range?.from ?? editor.state.selection.from;
  const chain = range ? editor.chain().deleteRange(range) : editor.chain();
  const inserted = chain.insertContent({ type: 'equation', attrs: { latex, display: false } }).run();
  if (!inserted) storage.pendingFocusPosition = null;
  return inserted;
}

export function runInsert(editor: Editor, id: string, hooks: InsertHooks = {}, focus = true): boolean {
  if (id === 'link' || id === 'image' || id === 'table' || id === 'chart' || id === 'sheet') {
    const hook = hooks[id];
    if (hook) { hook(); return true; }
    if (id !== 'table') return false;
  }
  const chain = () => focus ? editor.chain().focus() : editor.chain();
  if (['fraction', 'equation', 'sqrt', 'sum', 'integral'].includes(id)) {
    const latex: Record<string, string> = {
      fraction: '\\frac{\\placeholder{}}{\\placeholder{}}', equation: '',
      sqrt: '\\sqrt{\\placeholder{}}', sum: '\\sum_{\\placeholder{}}^{\\placeholder{}}',
      integral: '\\int_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}',
    };
    return insertEquation(editor, latex[id]);
  }
  switch (id) {
    case 'table': return chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    case 'bulletList': return chain().toggleBulletList().run();
    case 'orderedList': return chain().toggleOrderedList().run();
    case 'taskList': return chain().toggleTaskList().run();
    case 'quote': return chain().toggleBlockquote().run();
    case 'codeBlock': return chain().toggleCodeBlock().run();
    case 'divider': return chain().setHorizontalRule().run();
    case 'date': return chain().insertContent(new Date().toLocaleDateString()).run();
    case 'time': return chain().insertContent(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })).run();
    case 'heading1': return chain().setHeading({ level: 1 }).run();
    case 'heading2': return chain().setHeading({ level: 2 }).run();
    case 'heading3': return chain().setHeading({ level: 3 }).run();
    case 'paragraph': return chain().setParagraph().run();
    case 'highlight': return chain().toggleHighlight().run();
    case 'superscript': return chain().unsetMark('subscript').toggleMark('superscript').run();
    case 'subscript': return chain().unsetMark('superscript').toggleMark('subscript').run();
    case 'rowAfter': return chain().addRowAfter().run();
    case 'rowBefore': return chain().addRowBefore().run();
    case 'columnAfter': return chain().addColumnAfter().run();
    case 'columnBefore': return chain().addColumnBefore().run();
    case 'deleteRow': return chain().deleteRow().run();
    case 'deleteColumn': return chain().deleteColumn().run();
    case 'deleteTable': return chain().deleteTable().run();
    case 'toggleHeader': return chain().toggleHeaderRow().run();
    case 'mergeCells': return chain().mergeCells().run();
    case 'splitCell': return chain().splitCell().run();
    default: return false;
  }
}
