export const TEXT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40] as const;

export function normalizeFontSize(value: unknown): string | null {
  const candidate = typeof value === 'number' ? `${value}px` : value;
  if (typeof candidate !== 'string' || !/^\d{2}px$/.test(candidate)) return null;
  const size = Number(candidate.slice(0, -2));
  return size >= 10 && size <= 72 ? `${size}px` : null;
}

export function normalizeIndent(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6 ? value : 0;
}

export function standaloneMultiplication(value: string): string | null {
  return /(^|\s)x $/.test(value) ? value.slice(0, -2) + '× ' : null;
}
