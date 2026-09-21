import type { TopApiItem } from './types';

/** 两个榜单独立取 Top 5，缺失的系列表示未入榜，不能补零。 */
export function buildTopApiData(active: TopApiItem[], failed: TopApiItem[]) {
  const names = new Map<string, string>();
  for (const item of [...active, ...failed]) {
    names.set(item.optApiId, item.taskName?.trim() || item.optApiId || '未命名接口');
  }
  return [
    { items: active, type: '调用次数' },
    { items: failed, type: '失败调用次数' },
  ].flatMap(({ items, type }) =>
    [...items]
      .sort((a, b) => b.callSum - a.callSum)
      .map((item, index) => ({
        apiId: item.optApiId,
        name: names.get(item.optApiId)!,
        type,
        rank: index + 1,
        value: item.callSum,
      })),
  );
}
