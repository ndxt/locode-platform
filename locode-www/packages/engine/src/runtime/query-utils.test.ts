import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';
import { normalizeQueryFilters } from './query-utils';

describe('normalizeQueryFilters', () => {
  const options: Parameters<typeof normalizeQueryFilters>[1] = {
    ranges: { dates: ['start', 'end'] },
  };
  it('formats a form range once without mutating its Dayjs values', () => {
    const input = { dates: [dayjs('2026-01-01'), dayjs('2026-01-31')], name: '甲' };
    expect(normalizeQueryFilters(input, options)).toEqual({
      start: '2026-01-01',
      end: '2026-01-31',
      name: '甲',
    });
    expect(input.dates[0]!.format('YYYY')).toBe('2026');
  });
  it('clears both endpoints and accepts event tuple values', () => {
    expect(normalizeQueryFilters([{ dates: null, start: 'old', end: 'old' }], options)).toEqual({
      start: undefined,
      end: undefined,
    });
  });
  it('preserves raw legacy date strings and absent range endpoints', () => {
    expect(normalizeQueryFilters({ start: '2026-01-01,2026-02-01' }, options)).toEqual({
      start: '2026-01-01,2026-02-01',
    });
    expect(
      normalizeQueryFilters({ start: dayjs('2026-01-01') }, { dateFields: ['start'] }),
    ).toEqual({ start: '2026-01-01' });
    expect(normalizeQueryFilters(null)).toEqual({});
  });
});
