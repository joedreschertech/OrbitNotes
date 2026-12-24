import { describe, expect, it } from 'vitest';
import { Schema } from '@tiptap/pm/model';
import { findNoteMatches } from './note-find';

const schema = new Schema({ nodes: {
  doc: { content: 'paragraph+' }, paragraph: { content: 'text*', group: 'block' }, text: {},
}, marks: { bold: {} } });
const paragraph = (...text: ReturnType<typeof schema.text>[]) => schema.node('paragraph', null, text);

describe('literal note find', () => {
  it('matches across formatting boundaries without changing the document', () => {
    const doc = schema.node('doc', null, [paragraph(schema.text('hello '), schema.text('world', [schema.mark('bold')]))]);
    const before = doc.toJSON();
    expect(findNoteMatches(doc, 'lo wor', false)).toEqual([{ from: 4, to: 10 }]);
    expect(doc.toJSON()).toEqual(before);
  });
  it('uses literal punctuation and optional case sensitivity', () => {
    const doc = schema.node('doc', null, [paragraph(schema.text('A+B a+b a.b'))]);
    expect(findNoteMatches(doc, 'a+b', false)).toHaveLength(2);
    expect(findNoteMatches(doc, 'a+b', true)).toEqual([{ from: 5, to: 8 }]);
    expect(findNoteMatches(doc, '.', false)).toEqual([{ from: 10, to: 11 }]);
  });
  it('does not join separate paragraphs and accepts empty or missing matches', () => {
    const doc = schema.node('doc', null, [paragraph(schema.text('one')), paragraph(schema.text('two'))]);
    expect(findNoteMatches(doc, 'onetwo', false)).toEqual([]);
    expect(findNoteMatches(doc, '', false)).toEqual([]);
    expect(findNoteMatches(doc, 'three', false)).toEqual([]);
  });
});
