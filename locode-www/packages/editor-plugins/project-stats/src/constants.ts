import { i18n } from './i18n';
export const PROJECT_STATS_OVERVIEW_VIEW_ID = 'project-stats.overview';

/** 趋势统计时间范围，对应后端 /dde/log/stats 的 statType 参数。 */
export type ApiStatType = 'day' | 'week' | 'month';

export const API_STAT_TYPE_OPTIONS: Array<{ value: ApiStatType; label: string }> = [
  {
    value: 'day',
    get label() {
      return i18n.t('range.today', { ns: 'pluginProjectStats' });
    },
  },
  {
    value: 'week',
    get label() {
      return i18n.t('range.last7Days', { ns: 'pluginProjectStats' });
    },
  },
  {
    value: 'month',
    get label() {
      return i18n.t('range.last30Days', { ns: 'pluginProjectStats' });
    },
  },
];
