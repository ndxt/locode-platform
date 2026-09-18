export const PROJECT_STATS_ACTIVITY_ITEM_ID = 'project-stats.activity';
export const PROJECT_STATS_PRIMARY_PANEL_ID = 'project-stats';
export const PROJECT_STATS_OVERVIEW_VIEW_ID = 'project-stats.overview';

/** 趋势统计时间范围，对应后端 /dde/log/stats 的 statType 参数。 */
export type ApiStatType = 'day' | 'week' | 'month';

export const API_STAT_TYPE_OPTIONS: Array<{ value: ApiStatType; label: string }> = [
  { value: 'day', label: '今日' },
  { value: 'week', label: '近 7 天' },
  { value: 'month', label: '近 30 天' },
];
