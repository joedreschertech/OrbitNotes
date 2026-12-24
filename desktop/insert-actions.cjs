'use strict';
const insertItems = Object.freeze([
  ['fraction', 'Fraction'], ['equation', 'Equation'], ['table', 'Table'], ['chart', 'Chart…'],
  ['sheet', 'JoeCells Sheet…'], ['image', 'Image…'], ['link', 'Link…'],
  ['bulletList', 'Bulleted List'], ['orderedList', 'Numbered List'], ['taskList', 'Checklist'],
  ['quote', 'Quote'], ['codeBlock', 'Code Block'], ['divider', 'Horizontal Line'],
  ['date', 'Current Date'], ['time', 'Current Time'],
  ['heading1', 'Heading 1'], ['heading2', 'Heading 2'], ['heading3', 'Heading 3'], ['paragraph', 'Normal Text'],
  ['highlight', 'Highlight'], ['superscript', 'Superscript'], ['subscript', 'Subscript'],
  ['sqrt', 'Square Root'], ['sum', 'Summation'], ['integral', 'Integral'],
].map(item => Object.freeze(item)));
const tableItems = Object.freeze([
  ['rowBefore', 'Row Above'], ['rowAfter', 'Row Below'],
  ['columnBefore', 'Column Before'], ['columnAfter', 'Column After'],
  ['toggleHeader', 'Toggle Header Row'], ['mergeCells', 'Merge Cells'], ['splitCell', 'Split Cell'],
  ['deleteRow', 'Delete Row'], ['deleteColumn', 'Delete Column'], ['deleteTable', 'Delete Table'],
].map(item => Object.freeze(item)));
const actionIds = Object.freeze([...insertItems, ...tableItems].map(([id]) => id));
module.exports = { insertItems, tableItems, actionIds };
