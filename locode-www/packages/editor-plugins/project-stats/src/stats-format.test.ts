import { describe, expect, it } from 'vitest';
import { formatBytes, formatCount, formatPercent, formatTrendBucket } from './stats-format';

describe('stats-format', () => {
  it('formats counts with zh-CN grouping', () => {
    expect(formatCount(undefined)).toBe('0');
    expect(formatCount(0)).toBe('0');
    expect(formatCount(1204)).toBe('1,204');
    expect(formatCount(Number.NaN)).toBe('0');
  });

  it('formats bytes in 1024 steps', () => {
    expect(formatBytes(undefined)).toBe('0 B');
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(1024 * 1024 * 3.2)).toBe('3.2 MB');
    expect(formatBytes(1024 ** 4)).toBe('1 TB');
  });

  it('shortens trend bucket labels', () => {
    expect(formatTrendBucket('2026-09-18')).toBe('09-18');
    expect(formatTrendBucket('2026-09-18 10:00:00')).toBe('09-18');
    expect(formatTrendBucket('10:0')).toBe('10:0');
  });

  it('formats percent with a zero-denominator guard', () => {
    expect(formatPercent(96, 128)).toBe('75%');
    expect(formatPercent(1, 3)).toBe('33.3%');
    expect(formatPercent(128, 128)).toBe('100%');
    expect(formatPercent(0, 0)).toBeUndefined();
  });
});
