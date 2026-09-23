import React, { Suspense, useEffect, useRef } from 'react';
import { Alert, Button, Card, Segmented, Skeleton, Statistic } from 'antd';
import {
  Activity,
  ChartNoAxesCombined,
  ChartPie,
  File,
  FolderCode,
  LayoutDashboard,
  RefreshCw,
  Server,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { getFileColor, getFileIcon } from '@shenbi/editor-plugin-files';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { API_STAT_TYPE_OPTIONS, type ApiStatType } from './constants';
import { useProjectStatsStore, type ProjectStatsStore } from './stats-store';
import { formatBytes, formatCount, formatPercent } from './stats-format';
import type { ProjectStatsSnapshot } from './types';

const LazyApiTrendChart = React.lazy(() =>
  import('./StatsCharts').then((m) => ({ default: m.ApiTrendChart })),
);
const LazyTopApiBarChart = React.lazy(() =>
  import('./StatsCharts').then((m) => ({ default: m.TopApiBarChart })),
);
const LazyIssueTrendChart = React.lazy(() =>
  import('./StatsCharts').then((m) => ({ default: m.IssueTrendChart })),
);
const LazyIssueDistributionChart = React.lazy(() =>
  import('./StatsCharts').then((m) => ({ default: m.IssueDistributionChart })),
);

const ISSUE_TYPE_NAMES: Record<string, string> = { B: 'Bug', F: '功能', T: '任务' };
const ISSUE_PRIORITY_NAMES: Record<string, string> = {
  H: '高',
  M: '中',
  L: '低',
  C: '常规',
};

export interface StatsOverviewProps {
  context: PluginContext;
  store: ProjectStatsStore;
}

const artifactTypes = { api: 'api', page: 'page', flow: 'flow', file: undefined } as const;

function ArtifactCard({
  type,
  children,
  loading = false,
}: {
  type: keyof typeof artifactTypes;
  children?: React.ReactNode;
  loading?: boolean;
}) {
  const Icon = type === 'file' ? File : getFileIcon(artifactTypes[type]);
  const color = type === 'file' ? '#eab308' : getFileColor(artifactTypes[type]);
  return (
    <Card
      className="project-stats__kpi-card project-stats__kpi-card--artifact"
      style={{ '--artifact-color': color } as React.CSSProperties}
      hoverable
    >
      <div className="project-stats__kpi-content" aria-busy={loading}>
        {loading ? (
          <Skeleton
            active
            title={{ width: '35%' }}
            paragraph={{ rows: 2, width: ['55%', '40%'] }}
          />
        ) : (
          children
        )}
      </div>
      <Icon
        className="project-stats__kpi-watermark"
        size={80}
        strokeWidth={1.4}
        aria-hidden="true"
      />
    </Card>
  );
}

function ArtifactTitle({ children }: { children: React.ReactNode }) {
  return <span className="project-stats__kpi-title">{children}</span>;
}

function ChartTitle({
  icon: Icon,
  children,
  description,
}: {
  icon: LucideIcon;
  children: React.ReactNode;
  description: string;
}) {
  return (
    <div className="project-stats__chart-heading">
      <Icon size={16} aria-hidden="true" style={{ marginTop: 5 }} />
      <div className="project-stats__chart-heading-text">
        <div className="project-stats__chart-title">{children}</div>
        <div className="project-stats__chart-note">{description}</div>
      </div>
    </div>
  );
}

function ChartSkeleton() {
  return (
    <div className="project-stats__chart-skeleton" role="status" aria-label="图表加载中">
      <Skeleton
        active
        title={false}
        paragraph={{ rows: 5, width: ['92%', '76%', '86%', '64%', '80%'] }}
      />
    </div>
  );
}

function DraftBadge({ count }: { count: number | undefined }) {
  if (!count || count <= 0) return null;
  return <span className="project-stats__draft-badge">草稿 {formatCount(count)}</span>;
}

function TestCaseSegmentBar({ snapshot }: { snapshot: ProjectStatsSnapshot }) {
  const tests = snapshot.tests;
  const segments = [
    { label: '通过', value: tests?.passed ?? 0, className: 'is-passed' },
    { label: '失败', value: tests?.failed ?? 0, className: 'is-failed' },
    { label: '跳过', value: tests?.skipped ?? 0, className: 'is-skipped' },
    { label: '未跑', value: tests?.notRun ?? 0, className: 'is-not-run' },
  ];
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  if (!tests || total <= 0) {
    return <div className="project-stats__empty-hint">暂无测试用例数据</div>;
  }
  return (
    <div className="project-stats__segment">
      <div
        className="project-stats__segment-track"
        role="img"
        aria-label={segments.map((s) => `${s.label} ${s.value}`).join('，')}
      >
        {segments.map((segment) =>
          segment.value > 0 ? (
            <div
              key={segment.label}
              className={`project-stats__segment-fill ${segment.className}`}
              style={{ width: `${(segment.value / total) * 100}%` }}
              title={`${segment.label} ${segment.value}`}
            />
          ) : null,
        )}
      </div>
      <div className="project-stats__segment-legend">
        {segments.map((segment) => (
          <span key={segment.label} className="project-stats__segment-item">
            <span className={`project-stats__segment-dot ${segment.className}`} />
            {segment.label} {formatCount(segment.value)}
          </span>
        ))}
      </div>
    </div>
  );
}

export function StatsOverview({ context, store }: StatsOverviewProps): React.ReactElement {
  const snapshot = useProjectStatsStore(store);
  // PluginContext 引用随布局状态变化，加载 effect 不得依赖 context（latest-ref 模式）。
  const contextRef = useRef(context);
  contextRef.current = context;

  useEffect(() => {
    void store.load(contextRef.current);
  }, [store]);

  const handleStatTypeChange = (value: ApiStatType) => {
    void store.loadRuntime(contextRef.current, value);
  };

  const handleRefresh = () => {
    void store.load(contextRef.current, { force: true });
  };

  const summary = snapshot.summary;
  const issues = snapshot.issues;
  // Top 接口的后端窗口与趋势不同：day 为滚动 24 小时，month 为前一月同日零点至今。
  const topRangeLabel = {
    day: '近 24 小时',
    week: '7 天前零点至今',
    month: '上月同日零点至今',
  }[snapshot.statType];

  return (
    <main className="project-stats">
      <header className="project-stats__header">
        <div>
          <h1>
            <LayoutDashboard size={20} className="project-stats__title-icon" />
            项目统计
          </h1>
          <p>
            工件规模、API 运行与开发任务概览
            {snapshot.updatedAt ? ` · 更新于 ${snapshot.updatedAt}` : ''}
          </p>
        </div>
        <div className="project-stats__header-actions">
          <Segmented
            size="small"
            value={snapshot.statType}
            onChange={(value) => handleStatTypeChange(value as ApiStatType)}
            options={API_STAT_TYPE_OPTIONS}
          />
          <Button size="small" icon={<RefreshCw size={14} />} onClick={handleRefresh}>
            刷新
          </Button>
        </div>
      </header>

      <section className="project-stats__kpi-row">
        {snapshot.loading.basics && !summary ? (
          <>
            {(['api', 'page', 'flow', 'file'] as const).map((type) => (
              <ArtifactCard key={type} type={type} loading />
            ))}
            <Card className="project-stats__kpi-card project-stats__kpi-card--wide">
              <Skeleton active paragraph={{ rows: 1 }} />
            </Card>
          </>
        ) : snapshot.errors.basics ? (
          <Card className="project-stats__kpi-error">
            <Alert
              type="warning"
              showIcon
              message="工件统计不可用"
              description={snapshot.errors.basics}
            />
          </Card>
        ) : (
          <>
            <ArtifactCard type="api" loading={snapshot.loading.basics}>
              <Statistic
                title={
                  <ArtifactTitle>
                    接口 <DraftBadge count={snapshot.drafts.apiDrafts} />
                  </ArtifactTitle>
                }
                value={formatCount(summary?.apiCount)}
                suffix="个"
              />
            </ArtifactCard>
            <ArtifactCard type="page" loading={snapshot.loading.basics}>
              <Statistic
                title={
                  <ArtifactTitle>
                    页面 <DraftBadge count={snapshot.drafts.pageDrafts} />
                  </ArtifactTitle>
                }
                value={formatCount(summary?.pageCount)}
                suffix="个"
              />
            </ArtifactCard>
            <ArtifactCard type="flow" loading={snapshot.loading.basics}>
              <Statistic
                title={
                  <ArtifactTitle>
                    流程 <DraftBadge count={snapshot.drafts.flowDrafts} />
                  </ArtifactTitle>
                }
                value={formatCount(summary?.flowCount)}
                suffix="个"
              />
              <div className="project-stats__kpi-footnote">
                模块 {formatCount(summary?.moduleCount)} 个
              </div>
            </ArtifactCard>
            <ArtifactCard type="file" loading={snapshot.loading.basics}>
              <Statistic
                title={<ArtifactTitle>文件</ArtifactTitle>}
                value={formatCount(snapshot.files?.fileCount)}
                suffix="个"
              />
              <div className="project-stats__kpi-footnote">
                总大小 {formatBytes(snapshot.files?.totalSize)}
              </div>
            </ArtifactCard>
            <Card className="project-stats__kpi-card project-stats__kpi-card--wide" hoverable>
              <div className="project-stats__kpi-with-bar">
                <Statistic
                  title={
                    <span>
                      测试用例{' '}
                      <span className="project-stats__draft-badge">
                        通过{' '}
                        {formatPercent(snapshot.tests?.passed ?? 0, snapshot.tests?.total ?? 0) ??
                          '—'}
                      </span>
                    </span>
                  }
                  value={formatCount(snapshot.tests?.total)}
                  suffix="条"
                />
                <TestCaseSegmentBar snapshot={snapshot} />
              </div>
            </Card>
          </>
        )}
      </section>

      <section className="project-stats__section">
        <div className="project-stats__section-heading">
          <h2 className="project-stats__section-title">
            <Server size={20} aria-hidden="true" />
            API 运行
          </h2>
          <dl className="project-stats__runtime-summary" aria-label="调用汇总">
            {[
              { label: '今日', value: summary?.todaySum, tone: 'today' },
              { label: '昨日', value: summary?.yesterdaySum, tone: 'yesterday' },
              { label: '近 7 天', value: summary?.weekSum, tone: 'week' },
              { label: '近 30 天', value: summary?.monthSum, tone: 'month' },
            ].map(({ label, value, tone }) => (
              <div key={tone} className={`project-stats__runtime-metric is-${tone}`}>
                <dt>{label}</dt>
                <dd>
                  <strong>{formatCount(value)}</strong>
                  <span>次</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {snapshot.errors.runtime ? (
          <Alert
            type="warning"
            showIcon
            message="调用统计不可用（可能未配置 Elasticsearch）"
            description={snapshot.errors.runtime}
          />
        ) : (
          <div className="project-stats__grid project-stats__grid--runtime">
            <Card
              title={
                <ChartTitle
                  icon={TrendingUp}
                  description="纵轴为成功 / 失败数据处理条数，非调用次数"
                >
                  调用趋势
                </ChartTitle>
              }
              className="project-stats__chart-card"
            >
              {snapshot.loading.runtime ? (
                <ChartSkeleton />
              ) : snapshot.trend.length === 0 ? (
                <div className="project-stats__empty-hint">所选时间范围内暂无调用</div>
              ) : (
                <Suspense fallback={<ChartSkeleton />}>
                  <div className="project-stats__trend-fill">
                    <LazyApiTrendChart trend={snapshot.trend} />
                  </div>
                </Suspense>
              )}
            </Card>
            <Card
              title={
                <ChartTitle
                  icon={Activity}
                  description="调用次数与失败调用次数分别取前 5 名；调用次数包含失败，缺少条形表示未入该榜，并非 0 次。"
                >{`接口活跃/失败调用排行（${topRangeLabel}）`}</ChartTitle>
              }
              className="project-stats__chart-card"
            >
              {snapshot.loading.runtime ? (
                <ChartSkeleton />
              ) : snapshot.topActive.length === 0 && snapshot.topFailed.length === 0 ? (
                <div className="project-stats__empty-hint">所选时间范围内暂无调用数据</div>
              ) : (
                <Suspense fallback={<ChartSkeleton />}>
                  <LazyTopApiBarChart active={snapshot.topActive} failed={snapshot.topFailed} />
                </Suspense>
              )}
            </Card>
          </div>
        )}
      </section>

      <section className="project-stats__section">
        <div className="project-stats__section-heading">
          <h2 className="project-stats__section-title">
            <FolderCode size={20} aria-hidden="true" />
            开发任务
          </h2>
          <dl className="project-stats__runtime-summary" aria-label="任务状态">
            {[
              { label: '全部', value: issues?.totals.totalCount, tone: 'today' },
              { label: '开放', value: issues?.totals.openCount, tone: 'week' },
              { label: '已关闭', value: issues?.totals.closedCount, tone: 'yesterday' },
              { label: '未分配', value: issues?.totals.unassignedCount, tone: 'unassigned' },
              { label: '我的', value: issues?.totals.mineCount, tone: 'month' },
            ].map(({ label, value, tone }) => (
              <div key={tone} className={`project-stats__runtime-metric is-${tone}`}>
                <dt>{label}</dt>
                <dd>
                  <strong>{formatCount(snapshot.errors.issues ? undefined : value)}</strong>
                  <span>条</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {snapshot.errors.issues ? (
          <Alert
            type="warning"
            showIcon
            message="开发任务统计不可用"
            description={snapshot.errors.issues}
          />
        ) : snapshot.loading.issues || !issues ? (
          <Card>
            <Skeleton active />
          </Card>
        ) : (
          <div className="project-stats__grid project-stats__grid--issues">
            <Card
              title={
                <ChartTitle
                  icon={ChartNoAxesCombined}
                  description="按日展示近 30 天新建与关闭的任务数，观察任务新增与完成情况。"
                >
                  新建/关闭趋势（近 30 天）
                </ChartTitle>
              }
              className="project-stats__chart-card"
            >
              <Suspense fallback={<ChartSkeleton />}>
                <div className="project-stats__trend-fill project-stats__trend-fill--issues">
                  <LazyIssueTrendChart stats={issues} />
                </div>
              </Suspense>
            </Card>
            <Card
              title={
                <ChartTitle
                  icon={ChartPie}
                  description="按类型与优先级分别统计任务数量；同一任务参与两个维度统计，数量不叠加。"
                >
                  类型/优先级分布
                </ChartTitle>
              }
              className="project-stats__chart-card"
            >
              {issues.byType.length === 0 && issues.byPriority.length === 0 ? (
                <div className="project-stats__empty-hint">暂无任务</div>
              ) : (
                <Suspense fallback={<ChartSkeleton />}>
                  <LazyIssueDistributionChart
                    groups={[
                      { type: '类型', data: issues.byType, nameMap: ISSUE_TYPE_NAMES },
                      { type: '优先级', data: issues.byPriority, nameMap: ISSUE_PRIORITY_NAMES },
                    ]}
                  />
                </Suspense>
              )}
            </Card>
          </div>
        )}
      </section>
    </main>
  );
}
