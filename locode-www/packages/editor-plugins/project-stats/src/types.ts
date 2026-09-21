import type { ApiStatType } from './constants';

/** GET /dde/log/stats/app-summary：工件计数（MySQL）+ 调用汇总（ES doc_count）。 */
export interface AppSummary {
  apiCount?: number;
  pageCount?: number;
  flowCount?: number;
  moduleCount?: number;
  todaySum?: number;
  yesterdaySum?: number;
  weekSum?: number;
  monthSum?: number;
}

/** 三个 draft/query 接口的 pageDesc.totalRows（草稿口径计数）。 */
export interface DraftCounts {
  apiDrafts: number | undefined;
  pageDrafts: number | undefined;
  flowDrafts: number | undefined;
}

/** 测试用例统计（应用文档 docType=testStats，按目标聚合后的汇总）。 */
export interface TestStatsSummary {
  total: number;
  enabled: number;
  passed: number;
  failed: number;
  skipped: number;
  notRun: number;
  byFileType: Array<{
    fileType: string;
    label: string;
    total: number;
    passed: number;
    failed: number;
  }>;
}

/** GET /file/info/stat/application/{applicationId}。 */
export interface FileStat {
  fileCount?: number;
  totalSize?: number;
}

export interface IssueTotals {
  totalCount: number;
  openCount: number;
  closedCount: number;
  unassignedCount: number;
  mineCount: number;
}

export interface IssueStatItem {
  key: string;
  value: number;
  name?: string;
}

/** GET /pm/issues/stats。 */
export interface IssueStats {
  totals: IssueTotals;
  trend: Array<{ date: string; created: number; closed: number }>;
  byType: IssueStatItem[];
  byPriority: IssueStatItem[];
}

/** GET /dde/log/stats/app：时间桶 × 成功/失败数据处理条数。 */
export interface ApiTrendPoint {
  runBeginTime: string;
  successPieces: number;
  errorPieces: number;
}

/** GET /dde/log/stats/top-active|top-failed；callSum 为日志数，失败榜仅计 errorPieces > 0 的日志。 */
export interface TopApiItem {
  optApiId: string;
  callSum: number;
  taskName?: string;
}

/** 统计页数据组：各组独立加载与失败。 */
export type StatsGroup = 'basics' | 'issues' | 'runtime';

export interface ProjectStatsSnapshot {
  applicationId: string | undefined;
  summary: AppSummary | undefined;
  drafts: DraftCounts;
  tests: TestStatsSummary | undefined;
  files: FileStat | undefined;
  issues: IssueStats | undefined;
  trend: ApiTrendPoint[];
  topActive: TopApiItem[];
  topFailed: TopApiItem[];
  statType: ApiStatType;
  loading: Record<StatsGroup, boolean>;
  errors: Partial<Record<StatsGroup, string>>;
  updatedAt: string | undefined;
}
