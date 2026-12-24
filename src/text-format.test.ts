import { describe, expect, it } from 'vitest';
import { normalizeFontSize, normalizeIndent, standaloneMultiplication } from './text-format';

describe('text formatting boundaries', () => {
  it('accepts integer sizes within safe persisted limits', () => {
    expect(normalizeFontSize('24px')).toBe('24px');
    expect(normalizeFontSize(12)).toBe('12px');
    expect(normalizeFontSize('10px')).toBe('10px');
    expect(normalizeFontSize('72px')).toBe('72px');
    for (const value of ['9px', '73px', '16.5px', '100%', '12px;color:red', null]) expect(normalizeFontSize(value)).toBeNull();
  });
  it('bounds list indentation', () => {
    expect(normalizeIndent(0)).toBe(0);
    expect(normalizeIndent(6)).toBe(6);
    for (const value of [-1, 7, 1.2, '2', null]) expect(normalizeIndent(value)).toBe(0);
  });
  it('turns only a whitespace-delimited lowercase x into multiplication', () => {
    expect(standaloneMultiplication('x ')).toBe('× ');
    expect(standaloneMultiplication('2 x ')).toBe('2 × ');
    expect(standaloneMultiplication('a\tx ')).toBe('a\t× ');
    for (const value of ['box ', '2x ', 'X ', 'x', 'x-ray ', '(x ']) expect(standaloneMultiplication(value)).toBeNull();
  });
});
