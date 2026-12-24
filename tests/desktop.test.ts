import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, truncateSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { validateVault, loadVault, saveVault, validateDownload, safeExternalUrl, MAX_BYTES } = require('../desktop/storage.cjs');
it('preload accepts every supported native Insert action',()=>{
 const source=readFileSync(new URL('../desktop/preload.cjs',import.meta.url),'utf8');
 const whitelist=source.match(/const insertActions = new Set\(\[([^\]]+)\]/)?.[1]??'';
 const actions=[...whitelist.matchAll(/'([^']+)'/g)].map(match=>match[1]);
 expect(actions.sort()).toEqual([...require('../desktop/insert-actions.cjs').actionIds].sort());
});
const empty = { version: 1, folders: [], notes: [], activeNoteId: null };
const directories: string[] = [];
const temp = () => { const dir = mkdtempSync(join(tmpdir(), 'joenotes-')); directories.push(dir); return dir; };
afterEach(() => directories.forEach(dir => rmSync(dir, { recursive: true, force: true })));
describe('native vault boundaries', () => {
  it('accepts a bounded vault without altering it', () => { expect(validateVault(JSON.stringify(empty))).toEqual(empty); });
  it.each(['null','{}','{"version":2,"folders":[],"notes":[]}','x'])('rejects invalid payload %s', payload => { expect(() => validateVault(payload)).toThrow(); });
  it('rejects oversized arrays, bytes, and malformed records', () => {
    expect(() => validateVault(JSON.stringify({ ...empty, folders: Array(2001).fill({}) }))).toThrow();
    expect(() => validateVault(' '.repeat(10 * 1024 * 1024 + 1))).toThrow();
    expect(() => validateVault(JSON.stringify({ ...empty, notes: [{ id: 'a' }] }))).toThrow();
  });
  it('accepts populated notes and rejects duplicate identifiers', () => {
    const populated = { ...empty, folders: [{ id: 'f', name: 'School', parentId: null }], notes: [{ id: 'n', title: 'Algebra', folderId: 'f', content: { type: 'doc', content: [{type:'paragraph'}] }, createdAt: 1, updatedAt: 2, starred: true }], activeNoteId: 'n' };
    expect(validateVault(JSON.stringify(populated))).toEqual(populated);
    expect(() => validateVault(JSON.stringify({ ...populated, notes: [...populated.notes, populated.notes[0]] }))).toThrow();
    expect(() => validateVault(JSON.stringify({ ...populated, folders: [...populated.folders, populated.folders[0]] }))).toThrow();
  });
  it('rejects orphaned folders, cycles and malformed documents without modifying disk', () => {
    const dir = temp();
    const note = { id: 'n', title: 'Note', folderId: null, content: { type: 'doc', content: [{type:'paragraph'}] }, createdAt: 1, updatedAt: 2 };
    const invalid = [
      { ...empty, folders: [{id:'a',name:'A',parentId:'missing'}] },
      { ...empty, folders: [{id:'a',name:'A',parentId:'a'}] },
      { ...empty, notes: [{...note, folderId:'missing'}] },
      { ...empty, activeNoteId:'missing' },
      { ...empty, notes: [{...note, content:{type:'doc',content:[{type:'text',text:'lost'}]}}] },
      { ...empty, notes: [{...note, content:{type:'doc',content:[{type:'bulletList',content:[{type:'paragraph'}]}]}}] },
    ];
    for (const vault of invalid) {
      const source = JSON.stringify(vault); writeFileSync(join(dir,'vault.json'),source);
      expect(loadVault(dir).error).toBeTruthy();
      expect(() => saveVault(dir,source)).toThrow();
      expect(readFileSync(join(dir,'vault.json'),'utf8')).toBe(source);
    }
  });
  it('persists inline equations and safe embedded raster images', () => {
    const content = { type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'equation', attrs: { latex: '\\frac{1}{2}', display: false } }] },
      { type: 'image', attrs: { src: 'data:image/png;base64,aGVsbG8=', width: 640, align: 'center', layout:'behind',offsetX:40,offsetY:-30, alt: 'Diagram' } },
      { type: 'image', attrs: { src: 'data:image/png;base64,aGVsbG8=', width: null, alt: '', title: '' } },
    ] };
    const vault = { ...empty, notes: [{ id: 'n', title: 'Note', folderId: null, content, createdAt: 1, updatedAt: 2 }] };
    const dir = temp(); saveVault(dir, JSON.stringify(vault));
    expect(loadVault(dir).vault).toEqual(vault);
  });
  it('rejects unsafe text color and highlight CSS at the native save boundary',()=>{
    for(const type of ['textColor','highlight']){
      const make=(color:string)=>JSON.stringify({...empty,notes:[{id:'n',title:'Colors',folderId:null,createdAt:1,updatedAt:2,content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'notes',marks:[{type,attrs:{color}}]}]}]}}]});
      expect(()=>validateVault(make('#aabbcc'))).not.toThrow();
      expect(()=>validateVault(make('red;position:fixed'))).toThrow();
    }
  });
  it.each([
    { src: 'javascript:alert(1)' }, { src: 'https://example.com/image.png' },
    { src: 'file:///tmp/image.png' }, { src: 'data:image/svg+xml;base64,aGVsbG8=' },
    { src: 'data:image/png;base64,?' }, { src: 'data:image/png;base64,' + 'a'.repeat(2800001) },
    { src: 'data:image/png;base64,aGVsbG8=', width: 20 },
    { src: 'data:image/png;base64,aGVsbG8=', align: 'invalid' },
    { src: 'data:image/png;base64,aGVsbG8=', layout:'invalid' },
    { src: 'data:image/png;base64,aGVsbG8=', offsetX:1201 },
    { src: 'data:image/png;base64,aGVsbG8=', offsetY:1.5 },
    { src: 'data:image/png;base64,aGVsbG8=', alt: 'a'.repeat(501) },
  ])('rejects unsupported embedded image attributes', attrs => {
    const content = { type: 'doc', content: [{ type: 'image', attrs }] };
    const vault = { ...empty, notes: [{ id: 'n', title: 'Note', folderId: null, content, createdAt: 1, updatedAt: 2 }] };
    expect(() => validateVault(JSON.stringify(vault))).toThrow();
  });
  it('rejects a nonboolean equation display mode', () => {
    const content = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'equation', attrs: { latex: 'x', display: 'false' } }] }] };
    expect(() => validateVault(JSON.stringify({ ...empty, notes: [{ id: 'n', title: 'Note', folderId: null, content, createdAt: 1, updatedAt: 2 }] }))).toThrow();
  });
  it('rejects invalid write without replacing valid notes', () => {
    const dir = temp(); saveVault(dir, JSON.stringify(empty));
    expect(() => saveVault(dir, '{}')).toThrow();
    expect(loadVault(dir).vault).toEqual(empty);
  });
  it('rejects oversized saved files and export payloads', () => {
    const dir = temp(); writeFileSync(join(dir, 'vault.json'), ''); truncateSync(join(dir, 'vault.json'),MAX_BYTES+1);
    expect(loadVault(dir).error).toMatch(/limit/);
    expect(() => validateDownload('notes.md', ' '.repeat(10 * 1024 * 1024 + 1))).toThrow();
  });
  it('saves atomically and loads after a restart', () => {
    const dir = temp(); saveVault(dir, JSON.stringify(empty));
    expect(loadVault(dir)).toEqual({ vault: empty, error: null });
    expect(JSON.parse(readFileSync(join(dir, 'vault.json'), 'utf8'))).toEqual(empty);
  });
  it('reports a corrupted vault without replacing it', () => {
    const dir = temp(); writeFileSync(join(dir, 'vault.json'), 'broken');
    expect(loadVault(dir).error).toMatch(/read/i);
    expect(readFileSync(join(dir, 'vault.json'), 'utf8')).toBe('broken');
  });
  it('starts clean when no vault exists', () => { expect(loadVault(temp())).toEqual({ vault: null, error: null }); });
  it('rejects unsafe downloads and external links', () => {
    expect(validateDownload('notes.md', '# hello')).toEqual({ filename: 'notes.md', text: '# hello', extension: 'md' });
    for (const filename of ['../notes.md','notes.html','/tmp/a.json']) expect(() => validateDownload(filename, 'hello')).toThrow();
    expect(safeExternalUrl('https://example.com')).toBe(true);
    expect(safeExternalUrl('mailto:joe@example.com')).toBe(true);
    for (const url of ['file:///etc/passwd','javascript:alert(1)','httpsx://example.com']) expect(safeExternalUrl(url)).toBe(false);
  });
});
