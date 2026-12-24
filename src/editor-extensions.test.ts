import { describe, expect, it } from 'vitest';
import { arrowReplacement, wikiTarget, safeLink } from './editor-extensions';

describe('writing shortcuts', () => {
  it('converts only a complete arrow sequence', () => {
    expect(arrowReplacement('<->')).toBe('↔');
    expect(arrowReplacement('->')).toBe('→');
    expect(arrowReplacement('<-')).toBe('←');
    expect(arrowReplacement('=>')).toBe('⇒');
    expect(arrowReplacement('random')).toBeNull();
  });
  it('keeps wiki titles intact and encoded', () => {
    expect(wikiTarget('Project & ideas')).toBe('joenote:Project%20%26%20ideas');
    expect(wikiTarget('  ')).toBeNull();
  });
  it('rejects executable URLs', () => {
    expect(safeLink('javascript:alert(1)')).toBeNull();
    expect(safeLink('https://example.com')).toBe('https://example.com/');
    expect(safeLink('joenote:My%20note')).toBe('joenote:My%20note');
  });
});
