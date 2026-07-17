export const ISSUES_ACTIVITY_ITEM_ID = 'issues.activity';
export const ISSUES_PRIMARY_PANEL_ID = 'issues';
export const ISSUES_LIST_VIEW_ID = 'issues.list';
export const ISSUES_STATS_VIEW_ID = 'issues.stats';
export const ISSUES_DETAIL_VIEW_ID = 'issues.detail';
export const ISSUES_COMPOSE_VIEW_ID = 'issues.compose';
export const ISSUES_SAVE_COMMAND_ID = 'issues.saveActive';

export type IssueViewId =
  | typeof ISSUES_LIST_VIEW_ID
  | typeof ISSUES_STATS_VIEW_ID
  | typeof ISSUES_DETAIL_VIEW_ID
  | typeof ISSUES_COMPOSE_VIEW_ID;
