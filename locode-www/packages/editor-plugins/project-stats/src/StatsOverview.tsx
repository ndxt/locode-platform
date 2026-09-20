import React, { Suspense, useEffect, useRef } from 'react';
import { Alert, Button, Card, Segmented, Skeleton, Spin, Statistic } from 'antd';
import {
  Activity,
  ChartColumn,
  ChartNoAxesCombined,
  ChartPie,
  ClipboardList,
  File,
  Flag,
  LayoutDashboard,
  RefreshCw,
  TrendingUp,
  TriangleAlert,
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
}: {
  type: keyof typeof artifactTypes;
  children: React.ReactNode;
}) {
  const Icon = type === 'file' ? File : getFileIcon(artifactTypes[type]);
  const color = type === 'file' ? '#eab308' : getFileColor(artifactTypes[type]);
  return (
    <Card
      className="project-stats__kpi-card project-stats__kpi-card--artifact"
      style={{ '--artifact-color': color } as React.CSSProperties}
      hoverable
    >
      <div className="project-stats__kpi-content">{children}</div>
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

function ChartTitle({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <span className="project-stats__chart-title">
      <Icon size={16} aria-hidden="true" />
      <span>{children}</span>
    </span>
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
          <Card className="project-stats__kpi-skeleton">
            <Skeleton active paragraph={{ rows: 1 }} />
          </Card>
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
            <ArtifactCard type="api">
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
            <ArtifactCard type="page">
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
            <ArtifactCard type="flow">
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
            <ArtifactCard type="file">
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
        <h2 className="project-stats__section-title">API 运行</h2>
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
              title={<ChartTitle icon={TrendingUp}>调用趋势</ChartTitle>}
              className="project-stats__chart-card project-stats__chart-card--wide"
            >
              <div className="project-stats__chart-note">
                纵轴为成功 / 失败数据处理条数，非调用次数
              </div>
              {snapshot.loading.runtime ? (
                <Spin className="project-stats__chart-spin" />
              ) : snapshot.trend.length === 0 ? (
                <div className="project-stats__empty-hint">所选时间范围内暂无调用</div>
              ) : (
                <Suspense fallback={<Spin className="project-stats__chart-spin" />}>
                  <LazyApiTrendChart trend={snapshot.trend} />
                </Suspense>
              )}
            </Card>
            <Card
              title={<ChartTitle icon={ChartColumn}>调用汇总</ChartTitle>}
              className="project-stats__chart-card"
            >
              <div className="project-stats__summary-grid">
                <Statistic title="今日" value={formatCount(summary?.todaySum ?? 0)} />
                <Statistic title="昨日" value={formatCount(summary?.yesterdaySum ?? 0)} />
                <Statistic title="近 7 天" value={formatCount(summary?.weekSum ?? 0)} />
                <Statistic title="近 30 天" value={formatCount(summary?.monthSum ?? 0)} />
              </div>
            </Card>
            <Card
              title={
                <ChartTitle
                  icon={Activity}
                >{`Top 活跃接口（${API_STAT_TYPE_OPTIONS.find((o) => o.value === snapshot.statType)?.label}）`}</ChartTitle>
              }
              className="project-stats__chart-card"
            >
              {snapshot.loading.runtime ? (
                <Spin className="project-stats__chart-spin" />
              ) : snapshot.topActive.length === 0 ? (
                <div className="project-stats__empty-hint">暂无调用数据</div>
              ) : (
                <Suspense fallback={<Spin className="project-stats__chart-spin" />}>
                  <LazyTopApiBarChart items={snapshot.topActive} />
                </Suspense>
              )}
            </Card>
            <Card
              title={
                <ChartTitle
                  icon={TriangleAlert}
                >{`Top 失败接口（${API_STAT_TYPE_OPTIONS.find((o) => o.value === snapshot.statType)?.label}）`}</ChartTitle>
              }
              className="project-stats__chart-card"
            >
              {snapshot.loading.runtime ? (
                <Spin className="project-stats__chart-spin" />
              ) : snapshot.topFailed.length === 0 ? (
                <div className="project-stats__empty-hint">所选时间范围内暂无失败</div>
              ) : (
                <Suspense fallback={<Spin className="project-stats__chart-spin" />}>
                  <LazyTopApiBarChart items={snapshot.topFailed} failed />
                </Suspense>
              )}
            </Card>
          </div>
        )}
      </section>

      <section className="project-stats__section">
        <h2 className="project-stats__section-title">开发任务</h2>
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
              title={<ChartTitle icon={ClipboardList}>任务状态</ChartTitle>}
              className="project-stats__chart-card project-stats__chart-card--wide"
            >
              <div className="project-stats__task-status-list">
                <Statistic title="全部" value={formatCount(issues.totals.totalCount)} />
                <Statistic
                  title="开放"
                  value={formatCount(issues.totals.openCount)}
                  valueStyle={{ color: '#1f7a4d' }}
                />
                <Statistic title="已关闭" value={formatCount(issues.totals.closedCount)} />
                <Statistic title="未分配" value={formatCount(issues.totals.unassignedCount)} />
                <Statistic title="我的" value={formatCount(issues.totals.mineCount)} />
              </div>
            </Card>
            <Card
              title={
                <ChartTitle icon={ChartNoAxesCombined}>新建 / 关闭趋势（近 30 天）</ChartTitle>
              }
              className="project-stats__chart-card project-stats__chart-card--wide"
            >
              <Suspense fallback={<Spin className="project-stats__chart-spin" />}>
                <LazyIssueTrendChart stats={issues} />
              </Suspense>
            </Card>
            <Card
              title={<ChartTitle icon={ChartPie}>类型分布</ChartTitle>}
              className="project-stats__chart-card"
            >
              {issues.byType.length === 0 ? (
                <div className="project-stats__empty-hint">暂无任务</div>
              ) : (
                <Suspense fallback={<Spin className="project-stats__chart-spin" />}>
                  <LazyIssueDistributionChart data={issues.byType} nameMap={ISSUE_TYPE_NAMES} />
                </Suspense>
              )}
            </Card>
            <Card
              title={<ChartTitle icon={Flag}>优先级分布</ChartTitle>}
              className="project-stats__chart-card"
            >
              {issues.byPriority.length === 0 ? (
                <div className="project-stats__empty-hint">暂无任务</div>
              ) : (
                <Suspense fallback={<Spin className="project-stats__chart-spin" />}>
                  <LazyIssueDistributionChart
                    data={issues.byPriority}
                    nameMap={ISSUE_PRIORITY_NAMES}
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
