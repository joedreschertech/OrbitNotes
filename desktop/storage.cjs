'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { validChartData } = require('./chart-validation.cjs');
const { validateEmbeddedSheets } = require('./sheet-validation.cjs');
const { validateNotebook } = require('./notebook-validation.cjs');
const MAX_BYTES = 128 * 1024 * 1024;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const name = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 200;
const nullableId = value => value === null || name(value);
const noteIcons=['file-text','notebook','graduation-cap','book-open','pencil','calculator','chart-line','flask','atom','globe','languages','landmark','brain','code','music','palette'];
const noteColors=['purple','blue','teal','green','amber','orange','rose','gray'];
const inline = ['text', 'equation', 'hardBreak'];
const blocks = ['paragraph','heading','bulletList','orderedList','taskList','blockquote','codeBlock','horizontalRule','table','image','chart','sheetReference'];
function validateDocument(node, depth = 0) {
  if (!record(node) || depth > 30 || typeof node.type !== 'string' || (node.content !== undefined && !Array.isArray(node.content))) throw new Error('Invalid document structure.');
  const children = node.content || [];
  const all = types => children.every(child => record(child) && types.includes(child.type));
  let valid = false;
  if (['doc','blockquote','tableCell','tableHeader'].includes(node.type)) valid = children.length > 0 && all(blocks);
  if (['paragraph','heading'].includes(node.type)) valid = all(inline);
  if (node.type === 'codeBlock') valid = all(['text']);
  if (['bulletList','orderedList','taskList'].includes(node.type)) valid = children.length > 0 && all([node.type === 'taskList' ? 'taskItem' : 'listItem']);
  if (['listItem','taskItem'].includes(node.type)) valid = children.length > 0 && children[0].type === 'paragraph' && all(blocks);
  if (node.type === 'table') valid = children.length > 0 && all(['tableRow']);
  if (node.type === 'tableRow') valid = children.length > 0 && all(['tableCell','tableHeader']);
  if (['horizontalRule','hardBreak'].includes(node.type)) valid = children.length === 0;
  if (node.type === 'text') valid = children.length === 0 && typeof node.text === 'string' && node.text.length > 0 && node.text.length <= 1000000;
  if(node.type==='text'&&Array.isArray(node.marks)&&node.marks.some(mark=>['textColor','highlight'].includes(mark?.type)&&mark.attrs?.color!=null&&(typeof mark.attrs.color!=='string'||!/^#[0-9a-f]{6}$/i.test(mark.attrs.color))))valid=false;
  if (node.type === 'equation') valid = children.length === 0 && record(node.attrs) && typeof node.attrs.latex === 'string' && node.attrs.latex.length <= 10000 && (node.attrs.display === undefined || typeof node.attrs.display === 'boolean');
  if (node.type === 'sheetReference') valid = children.length === 0 && record(node.attrs) && name(node.attrs.sheetId);
  if (node.type === 'chart') valid = children.length === 0 && record(node.attrs) && validChartData(node.attrs.data);
  if (node.type === 'image') valid = children.length === 0 && record(node.attrs) && typeof node.attrs.src === 'string' && node.attrs.src.length <= 2800000 && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(node.attrs.src) && (node.attrs.width == null || (Number.isFinite(node.attrs.width) && node.attrs.width >= 100 && node.attrs.width <= 1200)) && (node.attrs.alt === undefined || (typeof node.attrs.alt === 'string' && node.attrs.alt.length <= 500));
  if (node.type === 'image' && node.attrs?.align != null && !['left','center','right'].includes(node.attrs.align)) valid = false;
  if (node.type === 'image' && node.attrs?.layout != null && !['inline','square','topBottom','behind','front'].includes(node.attrs.layout)) valid = false;
  if (node.type === 'image' && ['offsetX','offsetY'].some(key => node.attrs?.[key] != null && (!Number.isInteger(node.attrs[key]) || node.attrs[key] < -1200 || node.attrs[key] > 1200))) valid = false;
  if (!valid) throw new Error('Invalid document content model.');
  for (const child of children) validateDocument(child, depth + 1);
}
function validateVault(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_BYTES) throw new Error('Vault exceeds the 128 MB limit.');
  let value;
  try { value = JSON.parse(text); } catch { throw new Error('Vault is not valid JSON.'); }
  if (!record(value) || value.version !== 1 || !Array.isArray(value.folders) || !Array.isArray(value.notes) || !nullableId(value.activeNoteId)) throw new Error('Unsupported vault format.');
  if (value.folders.length > 2000 || value.notes.length > 5000) throw new Error('Vault contains too many folders or notes.');
  const ids = new Set();
  for (const folder of value.folders) {
    if (!record(folder) || !name(folder.id) || !name(folder.name) || !nullableId(folder.parentId) || ids.has(folder.id)) throw new Error('Invalid folder record.');
    ids.add(folder.id);
  }
  for (const note of value.notes) {
    if (!record(note) || !name(note.id) || !name(note.title) || !nullableId(note.folderId) || !record(note.content) || note.content.type !== 'doc' || !Number.isFinite(note.createdAt) || !Number.isFinite(note.updatedAt) || (note.starred !== undefined && typeof note.starred !== 'boolean') || ids.has(note.id)) throw new Error('Invalid note record.');
    if ((note.icon !== undefined && !noteIcons.includes(note.icon)) || (note.iconColor !== undefined && !noteColors.includes(note.iconColor))) throw new Error('Invalid note icon or color.');
    if(note.kind!==undefined&&!['note','notebook'].includes(note.kind))throw new Error('Unsupported note type.');
    if(note.kind==='notebook')validateNotebook(note.notebook);
    else if(note.notebook!==undefined)throw new Error('Handwriting must belong to a notebook.');
    if(note.embeddedSheets!==undefined)validateEmbeddedSheets(note.embeddedSheets);
    ids.add(note.id);
  }
  const folders = new Map(value.folders.map(folder => [folder.id, folder]));
  for (const folder of value.folders) {
    const visited = new Set([folder.id]); let parent = folder.parentId;
    while (parent !== null) {
      if (!folders.has(parent) || visited.has(parent) || visited.size >= 32) throw new Error('Invalid folder relationship.');
      visited.add(parent); parent = folders.get(parent).parentId;
    }
  }
  for (const note of value.notes) {
    if (note.folderId !== null && !folders.has(note.folderId)) throw new Error('Invalid note folder.');
    validateDocument(note.content);
  }
  if (value.activeNoteId !== null && !value.notes.some(note => note.id === value.activeNoteId)) throw new Error('Invalid active note.');
  return value;
}
function loadVault(directory) {
  const filename = path.join(directory, 'vault.json');
  try {
    if (!fs.existsSync(filename)) return { vault: null, error: null };
    if (fs.statSync(filename).size > MAX_BYTES) throw new Error('Vault exceeds the 128 MB limit.');
    return { vault: validateVault(fs.readFileSync(filename, 'utf8')), error: null };
  } catch (error) { return { vault: null, error: `Could not read your saved notes: ${error.message}` }; }
}
function atomicWrite(filename, text) {
  const temporary = path.join(path.dirname(filename), `.joenotes-${crypto.randomUUID()}.tmp`);
  let descriptor;
  try {
    descriptor = fs.openSync(temporary, 'wx', 0o600);
    fs.writeFileSync(descriptor, text, 'utf8');
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor); descriptor = undefined;
    fs.renameSync(temporary, filename);
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
function saveVault(directory, text) {
  validateVault(text);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  atomicWrite(path.join(directory, 'vault.json'), text);
}
function validateDownload(filename, text) {
  if (typeof filename !== 'string' || filename.length > 200 || /[\\/\u0000-\u001f]/.test(filename) || filename.startsWith('.') || !/\.(json|md)$/i.test(filename)) throw new Error('Choose a Markdown or JSON filename.');
  const limit=/\.json$/i.test(filename)?MAX_BYTES:10*1024*1024;
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > limit) throw new Error(`Export exceeds the ${limit/1024/1024} MB limit.`);
  return { filename, text, extension: path.extname(filename).slice(1).toLowerCase() };
}
function safeExternalUrl(value) {
  if (typeof value !== 'string' || value.length > 10000) return false;
  try { return ['https:', 'http:', 'mailto:'].includes(new URL(value).protocol); } catch { return false; }
}
module.exports = { MAX_BYTES, atomicWrite, validateVault, loadVault, saveVault, validateDownload, safeExternalUrl };
