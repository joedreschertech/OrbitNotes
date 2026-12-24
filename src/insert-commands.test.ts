import { describe, expect, it } from 'vitest';
import { INSERT_COMMANDS, resolveSlashCommand, resolveImmediateFraction, runInsert } from './insert-commands';

describe('insert command vocabulary', () => {
  it('resolves complete commands and fraction gestures at a word boundary', () => {
    expect(resolveSlashCommand('Notes / ')).toBeNull();
    expect(resolveSlashCommand('/ ')).toBeNull();
    expect(resolveSlashCommand('space / space ')).toBeNull();
    expect(resolveSlashCommand('Notes /frack ')).toEqual({ id: 'fraction', length: 7 });
    expect(resolveSlashCommand('Ratio 12/ ')).toEqual({ id: 'fraction', length: 4, numerator: '12' });
    expect(resolveSlashCommand('Notes /frac ')).toEqual({ id: 'fraction', length: 6 });
    expect(resolveSlashCommand('/fraction ')).toEqual({ id: 'fraction', length: 10 });
    expect(resolveSlashCommand('/table ')).toEqual({ id: 'table', length: 7 });
    expect(resolveSlashCommand('/sheet ')).toEqual({ id: 'sheet', length: 7 });
    expect(resolveSlashCommand('/chart ')).toEqual({ id: 'chart', length: 7 });
    expect(resolveSlashCommand('/graph ')).toEqual({ id: 'chart', length: 7 });
    expect(resolveSlashCommand('/todo ')).toEqual({ id: 'taskList', length: 6 });
  });
  it('does not turn URLs, partial or unknown commands into inserts', () => {
    for (const text of ['https://example.com/ ', '/tab ', '/unknown ', '/frac', 'path/frac ']) {
      expect(resolveSlashCommand(text)).toBeNull();
    }
  });
  it('keeps menu IDs unique with useful descriptions', () => {
    expect(new Set(INSERT_COMMANDS.map(item => item.id)).size).toBe(INSERT_COMMANDS.length);
    expect(INSERT_COMMANDS.every(item => item.label && item.description && item.group)).toBe(true);
  });
  it('uses dialog hooks without making an editor transaction', () => {
    const invoked: string[] = [];
    expect(runInsert({} as never, 'link', { link: () => invoked.push('link') })).toBe(true);
    expect(runInsert({} as never, 'sheet', { sheet: () => invoked.push('sheet') })).toBe(true);
    expect(invoked).toEqual(['link','sheet']);
    expect(runInsert({} as never, 'unknown')).toBe(false);
  });
});

import { safeImageSource } from './editor-extensions';
describe('offline image safety', () => {
  it('accepts only supported base64 raster images', () => {
    expect(safeImageSource('data:image/png;base64,aGVsbG8=')).toBe('data:image/png;base64,aGVsbG8=');
    expect(safeImageSource('data:image/svg+xml;base64,aGVsbG8=')).toBeNull();
    expect(safeImageSource('https://example.com/tracking.png')).toBeNull();
    expect(safeImageSource('javascript:alert(1)')).toBeNull();
    expect(safeImageSource('data:image/png;base64,invalid<>')).toBeNull();
    expect(safeImageSource(`data:image/png;base64,${'a'.repeat(2_800_001)}`)).toBeNull();
  });
});

 describe('immediate fraction numerator', () => {
  it('captures the preceding number or word without waiting for Space', () => {
    expect(resolveImmediateFraction('Ratio 12')).toEqual({ length: 2, numerator: '12' });
    expect(resolveImmediateFraction('3.14')).toEqual({ length: 4, numerator: '3.14' });
    expect(resolveImmediateFraction('Notes velocity')).toEqual({ length: 8, numerator: 'velocity' });
    expect(resolveImmediateFraction('x2')).toEqual({ length: 2, numerator: 'x2' });
  });
  it('leaves empty slash commands, paths and URLs as ordinary typing', () => {
    for (const text of ['', 'Notes ', '/frac', 'https:', 'https://example.com', 'example.com', 'folder/file']) {
      expect(resolveImmediateFraction(text)).toBeNull();
    }
  });
});
