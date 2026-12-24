'use strict';
const {validateWorkspace} = require('./ai-workspace.cjs');
const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const MODEL_INPUT_CHARS = 60000;
const CHUNK_CHARS = 18000;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const string = (value, nonempty = false) => typeof value === 'string' && (!nonempty || value.trim().length > 0);
const withoutBinary = value => value.replace(/data:[^\s"<>]*;base64,[a-z0-9+/=\r\n]*/gi, '[embedded attachment]');

// Send meaningful document data, rather than binary attachments or editor metadata.
function referenceNode(node, depth = 0, budget = { count: 0 }) {
  if (!record(node) || !string(node.type, true) || depth > 100 || ++budget.count > 200000) throw new Error('The note contains invalid document data.');
  const result = { type: node.type };
  if (node.text !== undefined) {
    if (!string(node.text)) throw new Error('The note contains invalid text.');
    result.text = withoutBinary(node.text);
  }
  if (node.attrs !== undefined && !record(node.attrs)) throw new Error('The note contains invalid document attributes.');
  const attrs = node.attrs || {};
  if (node.type === 'image') result.attrs = { alt: string(attrs.alt) ? withoutBinary(attrs.alt) : '', attachment: 'Image embedded in note' };
  else if (node.type === 'chart' && record(attrs.data)) result.attrs = { data: cleanReference(attrs.data, depth + 1, budget) };
  else {
    const meaningful = ['latex', 'display', 'level', 'checked', 'start', 'colspan', 'rowspan'];
    const selected = Object.fromEntries(meaningful.filter(key => attrs[key] !== undefined).map(key => [key, attrs[key]]));
    if (Object.keys(selected).length) result.attrs = cleanReference(selected, depth + 1, budget);
  }
  if (node.content !== undefined) {
    if (!Array.isArray(node.content)) throw new Error('The note contains invalid document content.');
    result.content = node.content.map(child => referenceNode(child, depth + 1, budget));
  }
  return result;
}

function cleanReference(value, depth = 0, budget = { count: 0 }) {
  if (depth > 100 || ++budget.count > 200000) throw new Error('The note contains invalid document data.');
  if (string(value)) return withoutBinary(value);
  if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
  if (Array.isArray(value)) return value.map(item => cleanReference(item, depth + 1, budget));
  if (!record(value)) throw new Error('The note contains invalid document attributes.');
  return Object.fromEntries(Object.entries(value).filter(([key]) => !['src', 'base64', 'binary', '__proto__', 'constructor', 'prototype'].includes(key)).map(([key, item]) => [key, cleanReference(item, depth + 1, budget)]));
}

function cellText(node) {
  if (node.type === 'text') return node.text || '';
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'equation') return node.attrs?.latex || '';
  const children = node.content || [];
  return children.map(cellText).join(children.some(child => ['paragraph', 'heading', 'listItem'].includes(child.type)) ? '\n' : '');
}

function tableReference(table) {
  const rows = table.content || [];
  if (rows.length > 1000 || rows.some(row => row.type !== 'tableRow')) throw new Error('The selected table has invalid rows.');
  // One bounded column tracker handles row spans without allocating a grid.
  const occupiedUntil = Array(1000).fill(0);
  const cells = [];
  let columnCount = 0, rowCount = rows.length;
  rows.forEach((row, rowIndex) => {
    let column = 0;
    for (const cell of row.content || []) {
      const rowSpan = cell.attrs?.rowspan ?? 1, columnSpan = cell.attrs?.colspan ?? 1;
      if (!['tableCell', 'tableHeader'].includes(cell.type) || ![rowSpan, columnSpan].every(span => Number.isInteger(span) && span >= 1 && span <= 1000) || rowIndex + rowSpan > 1000 || cells.length >= 200000) throw new Error('The selected table has invalid cells or spans.');
      while (column < 1000 && occupiedUntil[column] > rowIndex) column++;
      if (column + columnSpan > 1000 || occupiedUntil.slice(column, column + columnSpan).some(until => until > rowIndex)) throw new Error('The selected table has overlapping or excessive columns.');
      cells.push({ row: rowIndex + 1, column: column + 1, rowSpan, columnSpan, header: cell.type === 'tableHeader', text: cellText(cell) });
      occupiedUntil.fill(rowIndex + rowSpan, column, column + columnSpan);
      column += columnSpan;
      columnCount = Math.max(columnCount, column);
      rowCount = Math.max(rowCount, rowIndex + rowSpan);
    }
  });
  return { rowCount, columnCount, cells };
}

function tablesIn(nodes) {
  return nodes.flatMap(node => [ ...(node.type === 'table' ? [tableReference(node)] : []), ...tablesIn(node.content || []) ]);
}

function selectionReference(selection) {
  const content = selection.content?.map(node => referenceNode(node));
  const tables = tablesIn(content || []);
  const kind = tables.length && content.every(node => node.type === 'table') ? 'table' : selection.kind;
  const text = kind === 'table' && tables.length ? tables.map((table, index) => `Table ${index + 1} (${table.rowCount} rows, ${table.columnCount} columns)\n${table.cells.map(cell => `R${cell.row}C${cell.column}: ${cell.text}`).join('\n')}`).join('\n\n') : withoutBinary(selection.text);
  return { text, ...(string(kind) ? { kind } : {}), ...(content === undefined ? {} : { content }), ...(tables.length ? { tables } : {}) };
}

function prepareInput(input) {
  if (!record(input) || !string(input.requestId, true) || input.requestId.length > 100 || !string(input.prompt, true)) throw new Error('Write a message to the assistant, then try again.');
  if (!record(input.note) || !string(input.note.id, true) || input.note.id.length > 200 || !string(input.note.title) || input.note.title.length > 200 || !record(input.note.content) || input.note.content.type !== 'doc') throw new Error('The current note could not be read. Reopen it and try again.');
  // A transport safety boundary, independent of a model's context window or the chat UI.
  let bytes;
  try { bytes = Buffer.byteLength(JSON.stringify(input), 'utf8'); } catch { throw new Error('The assistant received invalid request data.'); }
  if (bytes > MAX_INPUT_BYTES) throw new Error('This request exceeds the 20 MB transfer capacity. Attach the source in separate messages.');
  const selection = input.selection;
  if (selection !== undefined && (!record(selection) || !Number.isInteger(selection.from) || !Number.isInteger(selection.to) || selection.from < 0 || selection.to <= selection.from || !string(selection.text))) throw new Error('The selection could not be read. Select it again and retry.');
  if (selection?.content !== undefined && !Array.isArray(selection.content)) throw new Error('The selected content could not be read. Select it again and retry.');
  if (selection && !selection.text.trim() && !selection.content?.length) throw new Error('The selection is empty. Select content again and retry.');
  const context = JSON.stringify(selection ? { title: input.note.title, selection: selectionReference(selection) } : { title: input.note.title, note: referenceNode(input.note.content) });
  const history = input.history === undefined ? [] : input.history;
  if (!Array.isArray(history) || !history.every(turn => record(turn) && ['user', 'assistant'].includes(turn.role) && string(turn.content))) throw new Error('The conversation history could not be read. Start a new chat and retry.');
  const workspace = validateWorkspace(input.workspace);
  return { context, prompt: input.prompt, selection: !!selection, history: history.map(turn => ({ role: turn.role, content: withoutBinary(turn.content) })), ...(workspace ? {workspace,currentNoteId:input.note.id} : {}) };
}

// Prefer paragraph/line boundaries; Unicode iteration avoids cutting surrogate pairs.
function splitText(text, size = CHUNK_CHARS) {
  const chunks = [];
  for (let offset = 0; offset < text.length;) {
    let end = Math.min(offset + size, text.length);
    // Account for JSON escaping (including control characters) before this text
    // is wrapped in a request envelope.
    while (end > offset + 1 && JSON.stringify(text.slice(offset, end)).length > size + 2) end = offset + Math.max(1, Math.floor((end - offset) * 0.75));
    if (end < text.length) {
      const boundary = text.lastIndexOf('\n', end);
      if (boundary > offset + size / 2) end = boundary + 1;
      if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    }
    chunks.push(text.slice(offset, end)); offset = end;
  }
  return chunks;
}
module.exports = { prepareInput, splitText, MODEL_INPUT_CHARS, CHUNK_CHARS };
