import { i18n } from './i18n';
import type { TopApiItem } from './types';

/** 两个榜单独立取 Top 5，缺失的系列表示未入榜，不能补零。 */
export function buildTopApiData(active: TopApiItem[], failed: TopApiItem[]) {
  const names = new Map<string, string>();
  for (const item of [...active, ...failed]) {
    names.set(
      item.optApiId,
      item.taskName?.trim() || item.optApiId || i18n.t('api.unnamed', { ns: 'pluginProjectStats' }),
    );
  }
  return [
    { items: active, type: i18n.t('api.calls', { ns: 'pluginProjectStats' }) },
    { items: failed, type: i18n.t('api.failedCalls', { ns: 'pluginProjectStats' }) },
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
