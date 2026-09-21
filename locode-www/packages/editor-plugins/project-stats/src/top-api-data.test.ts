import { describe, expect, it } from 'vitest';
import { buildTopApiData } from './top-api-data';

describe('combined API rankings', () => {
  it('aligns shared APIs and preserves independent ranks without inventing missing values', () => {
    const data = buildTopApiData(
      [
        { optApiId: 'a', taskName: '同名接口', callSum: 20 },
        { optApiId: 'b', taskName: '同名接口', callSum: 40 },
      ],
      [
        { optApiId: 'c', taskName: '失败榜独有', callSum: 9 },
        { optApiId: 'a', taskName: '同名接口', callSum: 2 },
      ],
    );
    expect(data.map(({ apiId, type, rank, value }) => ({ apiId, type, rank, value }))).toEqual([
      { apiId: 'b', type: '调用次数', rank: 1, value: 40 },
      { apiId: 'a', type: '调用次数', rank: 2, value: 20 },
      { apiId: 'c', type: '失败调用次数', rank: 1, value: 9 },
      { apiId: 'a', type: '失败调用次数', rank: 2, value: 2 },
    ]);
  });

  it('supports empty or single-series rankings', () => {
    expect(buildTopApiData([], [])).toEqual([]);
    expect(buildTopApiData([], [{ optApiId: 'failed-only', callSum: 1 }])).toEqual([
      { apiId: 'failed-only', name: 'failed-only', type: '失败调用次数', rank: 1, value: 1 },
    ]);
  });
});
