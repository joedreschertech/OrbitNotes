import { describe, expect, it } from 'vitest'
import {
  createFolder, createNote, deleteFolder, exportNoteFilename,
  moveFolder, normalizeVault, serializeVault, updateNote,
  deleteNote, extractText, safeLink, sanitizeDocument, type Vault,
} from './vault'

const empty = (): Vault => ({ version: 1, folders: [], notes: [], activeNoteId: null })
const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }] }

describe('immutable vault organization', () => {
  it('creates a nested folder and note without altering the previous vault', () => {
    const initial = empty()
    const root = createFolder(initial, 'Research', null, 'research')
    const nested = createFolder(root, 'Physics', 'research', 'physics')
    const result = createNote(nested, 'Energy', 'physics', 'energy', 100)
    expect(initial.folders).toEqual([])
    expect(root.folders).toHaveLength(1)
    expect(nested.notes).toEqual([])
    expect(result.notes[0]).toMatchObject({ id: 'energy', title: 'Energy', folderId: 'physics', createdAt: 100, updatedAt: 100 })
    expect(result.activeNoteId).toBe('energy')
  })

  it('rejects empty names, missing destinations, and duplicate identifiers', () => {
    const root = createFolder(empty(), 'Root', null, 'root')
    expect(() => createFolder(root, '  ')).toThrow()
    expect(() => createFolder(root, 'Child', 'missing')).toThrow()
    expect(() => createFolder(root, 'Duplicate', null, 'root')).toThrow()
    expect(() => createNote(root, '  ')).toThrow()
    expect(() => createNote(root, 'Note', 'missing')).toThrow()
  })

  it('moves a folder but prevents self-parenting and descendant cycles', () => {
    const root = createFolder(empty(), 'Root', null, 'root')
    const child = createFolder(root, 'Child', 'root', 'child')
    const moved = moveFolder(child, 'child', null)
    expect(child.folders.find(f => f.id === 'child')?.parentId).toBe('root')
    expect(moved.folders.find(f => f.id === 'child')?.parentId).toBeNull()
    expect(() => moveFolder(child, 'root', 'root')).toThrow()
    expect(() => moveFolder(child, 'root', 'child')).toThrow()
    expect(() => moveFolder(child, 'child', 'missing')).toThrow()
    expect(() => moveFolder(child, 'missing', null)).toThrow()
  })

  it('deletes a complete folder subtree and preserves unrelated notes', () => {
    let vault = createFolder(empty(), 'Root', null, 'root')
    vault = createFolder(vault, 'Child', 'root', 'child')
    vault = createNote(vault, 'Inside', 'child', 'inside', 1)
    vault = createNote(vault, 'Outside', null, 'outside', 2)
    vault = { ...vault, activeNoteId: 'inside' }
    const result = deleteFolder(vault, 'root')
    expect(vault.folders).toHaveLength(2)
    expect(vault.notes).toHaveLength(2)
    expect(result.folders).toEqual([])
    expect(result.notes.map(n => n.id)).toEqual(['outside'])
    expect(result.activeNoteId).not.toBe('inside')
  })

  it('updates rich content and timestamps without mutating the note', () => {
    const initial = createNote(empty(), 'Draft', null, 'draft', 10)
    const result = updateNote(initial, 'draft', { title: 'Final', content: doc }, 20)
    expect(initial.notes[0].title).toBe('Draft')
    expect(initial.notes[0].updatedAt).toBe(10)
    expect(result.notes[0]).toMatchObject({ title: 'Final', content: doc, createdAt: 10, updatedAt: 20 })
    expect(() => updateNote(initial, 'draft', { title: '' }, 20)).toThrow()
    expect(() => updateNote(initial, 'missing', { title: 'Other' }, 20)).toThrow()
  })
})

describe('reload and export boundaries', () => {
  it('round trips a serialized vault including editor content', () => {
    const initial = createNote(empty(), 'Equations', null, 'equations', 10)
    const vault = updateNote(initial, 'equations', { content: doc }, 20)
    expect(normalizeVault(JSON.parse(serializeVault(vault)))).toEqual(vault)
  })

  it('turns malformed storage into an empty usable vault', () => {
    for (const value of [null, undefined, 'bad', [], 42, { version: 1, folders: null, notes: 'bad' }]) {
      expect(normalizeVault(value)).toEqual(empty())
    }
  })

  it('filters malformed records and clears a stale active note', () => {
    const valid = createNote(empty(), 'Kept', null, 'kept', 1)
    const result = normalizeVault({
      ...valid,
      folders: [{ id: '', name: 'Invalid', parentId: null }],
      notes: [...valid.notes, { id: 'bad', title: 9, content: null }],
      activeNoteId: 'missing',
    })
    expect(result.folders).toEqual([])
    expect(result.notes).toHaveLength(1)
    expect(result.notes[0].id).toBe('kept')
    expect(result.activeNoteId === null || result.activeNoteId === 'kept').toBe(true)
  })

  it('sanitizes exported filenames so note titles cannot create paths', () => {
    for (const title of ['../../private', 'folder\\note', '/absolute/file', 'a\u0000b', '']) {
      const filename = exportNoteFilename(title)
      expect(filename).toMatch(/\.json$/)
      expect(filename).not.toMatch(/[\\/\u0000]/)
      expect(filename.startsWith('.')).toBe(false)
      expect(filename.length).toBeGreaterThan(5)
    }
    expect(exportNoteFilename('Physics notes')).toBe('Physics notes.json')
  })
})

describe('safe imported content', () => {
  it('preserves rich nesting and supported attributes, removing unsafe markup', () => {
    const source = { type: 'doc', content: [
      { type: 'heading', attrs: { level: 2, textAlign: 'center', onclick: 'evil' }, content: [
        { type: 'text', text: 'Title', marks: [{ type: 'bold' }, { type: 'unknown' }, null,
          { type: 'link', attrs: { href: 'javascript:alert(1)' } },
          { type: 'link', attrs: { href: 'https://example.com', target: '_blank' } }] },
      ] },
      { type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph' }] },
      { type: 'equation', attrs: { latex: '\\frac{1}{2}' } },
      { type: 'tableCell', attrs: { colspan: 2, rowspan: 1, start: 3, language: 'js' } },
      { type: 'script', content: [{ type: 'text', text: 'evil' }] },
      { type: 'text', text: '' }, { type: 'text', text: 3 }, null,
    ] }
    const result = sanitizeDocument(source) as { content: { attrs?: object; content?: { marks?: object[] }[] }[] }
    expect(result.content).toHaveLength(4)
    expect(result.content[0].attrs).toEqual({ level: 2, textAlign: 'center' })
    expect(result.content[0].content?.[0].marks).toEqual([{ type: 'bold' }, { type: 'link', attrs: { href: 'https://example.com' } }])
    expect(extractText(result)).toBe('Title \\frac{1}{2}')
    expect(source).toMatchObject({ content: [expect.objectContaining({ attrs: expect.objectContaining({ onclick: 'evil' }) }), ...source.content.slice(1)] })
  })

  it('rejects dangerous links, invalid attrs, and non-doc roots', () => {
    for (const href of [null, 'javascript:evil', 'data:text/html,evil', '//evil']) expect(safeLink(href)).toBe(false)
    for (const href of ['HTTPS://example.com', 'mailto:joe@example.com', 'joenote:123']) expect(safeLink(href)).toBe(true)
    for (const value of [null, { type: 'paragraph' }, { type: 3 }, { type: 'doc', content: [] }]) {
      expect(sanitizeDocument(value)).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
    }
    expect(sanitizeDocument({ type: 'doc', content: [{ type: 'heading', attrs: {
      level: 7, textAlign: 'diagonal', checked: 'yes', colspan: 0, rowspan: 1.5, start: 1001,
      language: 'x'.repeat(51), latex: 'x'.repeat(10001), href: 'javascript:evil', unknown: true,
    } }] })).toEqual({ type: 'doc', content: [{ type: 'heading' }] })
    expect(extractText(null)).toBe('')
    expect(extractText({ text: 5, type: 'equation', attrs: { latex: 5 } })).toBe('')
  })

  it('bounds deeply nested imported documents', () => {
    const deep = Array.from({ length: 40 }).reduce<object>((node) => ({ type: 'blockquote', content: [node] }), { type: 'text', text: 'too deep' })
    expect(extractText(sanitizeDocument({ type: 'doc', content: [deep] }))).toBe('')
  })

  it('repairs cyclic, orphaned, duplicate and corrupt imported records', () => {
    const note = createNote(empty(), 'Kept', null, 'kept', 1).notes[0]
    const result = normalizeVault({ version: 1, activeNoteId: 'kept', folders: [
      { id: 'a', name: 'A', parentId: 'b' }, { id: 'b', name: 'B', parentId: 'a' },
      { id: 'orphan', name: 'Orphan', parentId: 'missing' },
      { id: 'root', name: ' Root ', parentId: null }, { id: 'child', name: 'Child', parentId: 'root' },
      { id: 'root', name: 'Duplicate', parentId: null }, null,
    ], notes: [note, note, { ...note, id: 'root' }, { ...note, id: 'nan', createdAt: NaN },
      { ...note, id: 'inf', updatedAt: Infinity }, { ...note, id: 'no-content', content: null },
      { ...note, id: 'star', folderId: 'missing', starred: true }, { ...note, id: '', title: 'Bad' }] })
    expect(result.folders.map(f => f.id)).toEqual(['root', 'child'])
    expect(result.notes.map(n => n.id)).toEqual(['kept', 'star'])
    expect(result.notes[1]).toMatchObject({ folderId: null, starred: true })
    expect(result.activeNoteId).toBe('kept')
    expect(normalizeVault({ ...result, version: 2 })).toEqual(empty())
  })
})

describe('note deletion and movement', () => {
  it('retains other notes and selects a fallback when removing the active one', () => {
    const vault = createNote(createNote(empty(), 'One', null, 'one', 1), 'Two', null, 'two', 2)
    expect(deleteNote(vault, 'one').activeNoteId).toBe('two')
    const remaining = deleteNote(vault, 'two')
    expect(remaining.activeNoteId).toBe('one')
    expect(deleteNote(remaining, 'one').activeNoteId).toBeNull()
    expect(vault.notes).toHaveLength(2)
    expect(() => deleteFolder(vault, 'missing')).toThrow()
  })

  it('moves notes into valid folders and supports starred state', () => {
    const vault = createFolder(createNote(empty(), 'Note', null, 'note', 1), 'Folder', null, 'folder')
    const updated = updateNote(vault, 'note', { folderId: 'folder', starred: true })
    expect(updated.notes[0]).toMatchObject({ folderId: 'folder', starred: true })
    expect(vault.notes[0].folderId).toBeNull()
    expect(() => updateNote(vault, 'note', { folderId: 'missing' })).toThrow()
    expect(() => createNote(vault, 'Duplicate', null, 'note')).toThrow()
    expect(() => createFolder(vault, 'Invalid', null, '')).toThrow()
    expect(() => createFolder(vault, 'x'.repeat(201))).toThrow()
    expect(deleteFolder(updated, 'folder').activeNoteId).toBeNull()
  })
})

describe('inline fractions and local images',()=>{
 it('preserves safe text and highlight colors while stripping unsafe CSS values',()=>{
  const text=(marks:object[])=>({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Colorful notes',marks}]}]});
  const result=sanitizeDocument(text([{type:'textColor',attrs:{color:'#aabbcc'}},{type:'highlight',attrs:{color:'#ffe080'}},{type:'bold'}]));
  expect(JSON.stringify(result)).toContain('"type":"textColor","attrs":{"color":"#aabbcc"}');
  expect(JSON.stringify(result)).toContain('"color":"#ffe080"');
  const unsafe=sanitizeDocument(text([{type:'textColor',attrs:{color:'url(https://bad.example)'}},{type:'highlight',attrs:{color:'red;position:fixed'}}]));
  expect(JSON.stringify(unsafe)).not.toContain('url(');expect(JSON.stringify(unsafe)).not.toContain('position:');
 });
 it('preserves safe image wrapping and floating positions only',()=>{
  for(const layout of ['inline','square','topBottom','behind','front']){
   const result=sanitizeDocument({type:'doc',content:[{type:'image',attrs:{src:'data:image/png;base64,aGVsbG8=',layout,offsetX:-100,offsetY:220}}]});
   expect(JSON.stringify(result)).toContain(`"layout":"${layout}"`);
   expect(JSON.stringify(result)).toContain('"offsetX":-100');
  }
  const result=sanitizeDocument({type:'doc',content:[{type:'image',attrs:{src:'data:image/png;base64,aGVsbG8=',layout:'invalid',offsetX:Infinity,offsetY:1201}}]});
  expect(JSON.stringify(result)).not.toContain('layout');
  expect(JSON.stringify(result)).not.toContain('offset');
 });
 it('preserves inline display mode and safe image data across a vault reload',()=>{
  const initial=createNote(empty(),'Inline',null,'inline',1);
  const content={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'A fraction '},{type:'equation',attrs:{latex:'\\frac{1}{2}',display:false}},{type:'text',text:' fits here.',marks:[{type:'superscript'}]}]},{type:'image',attrs:{src:'data:image/png;base64,aGVsbG8=',alt:'Diagram',width:640}}]};
  const result=normalizeVault(JSON.parse(serializeVault(updateNote(initial,'inline',{content},2))));
  expect(JSON.stringify(result.notes[0].content)).toContain('"display":false');
  expect(JSON.stringify(result.notes[0].content)).toContain('"superscript"');
  expect(JSON.stringify(result.notes[0].content)).toContain('data:image/png;base64,aGVsbG8=');
  const aligned=normalizeVault({...result,notes:result.notes.map(note=>({...note,content:{type:'doc',content:[{type:'image',attrs:{src:'data:image/png;base64,aGVsbG8=',width:440,align:'right'}}]}}))});
  expect(JSON.stringify(aligned.notes[0].content)).toContain('"align":"right"');
 });
 it('rejects executable, remote, oversized image sources and unsafe dimensions',()=>{
  for(const src of ['javascript:alert(1)','data:image/svg+xml;base64,aGVsbG8=','https://example.com/private.png','data:image/png;base64,'+'A'.repeat(2800001)]){
   const doc=sanitizeDocument({type:'doc',content:[{type:'image',attrs:{src,width:99999,alt:'Image'}}]});
   expect(JSON.stringify(doc)).not.toContain('"src"');expect(JSON.stringify(doc)).not.toContain('99999');
  }
 });
});

it('preserves validated table column sizes across reload',()=>{
 const cell={type:'tableCell',attrs:{colspan:1,rowspan:1,colwidth:[180]},content:[{type:'paragraph',content:[{type:'text',text:'Sized column'}]}]};
 const content={type:'doc',content:[{type:'table',content:[{type:'tableRow',content:[cell]}]}]};
 expect(JSON.stringify(sanitizeDocument(content))).toContain('"colwidth":[180]');
 expect(JSON.stringify(sanitizeDocument({type:'doc',content:[{type:'paragraph',attrs:{colwidth:['evil']}}]}))).not.toContain('colwidth');
});
