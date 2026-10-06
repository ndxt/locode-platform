import { i18n } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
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

const ISSUE_TYPE_NAMES: Record<string, string> = {
  B: 'Bug',
  get F() {
    return i18n.t('issues.feature', { ns: 'pluginProjectStats' });
  },
  get T() {
    return i18n.t('issues.task', { ns: 'pluginProjectStats' });
  },
};
const ISSUE_PRIORITY_NAMES: Record<string, string> = {
  get H() {
    return i18n.t('priority.high', { ns: 'pluginProjectStats' });
  },
  get M() {
    return i18n.t('priority.medium', { ns: 'pluginProjectStats' });
  },
  get L() {
    return i18n.t('priority.low', { ns: 'pluginProjectStats' });
  },
  get C() {
    return i18n.t('priority.normal', { ns: 'pluginProjectStats' });
  },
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
  useCurrentLocale();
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
  useCurrentLocale();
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
  useCurrentLocale();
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
  useCurrentLocale();
  return (
    <div
      className="project-stats__chart-skeleton"
      role="status"
      aria-label={i18n.t('charts.loading', { ns: 'pluginProjectStats' })}
    >
      <Skeleton
        active
        title={false}
        paragraph={{ rows: 5, width: ['92%', '76%', '86%', '64%', '80%'] }}
      />
    </div>
  );
}

function DraftBadge({ count }: { count: number | undefined }) {
  useCurrentLocale();
  if (!count || count <= 0) return null;
  return (
    <span className="project-stats__draft-badge">
      {i18n.t('tests.draft', { ns: 'pluginProjectStats' })} {formatCount(count)}
    </span>
  );
}

function TestCaseSegmentBar({ snapshot }: { snapshot: ProjectStatsSnapshot }) {
  useCurrentLocale();
  const tests = snapshot.tests;
  const segments = [
    {
      label: i18n.t('tests.passed', { ns: 'pluginProjectStats' }),
      value: tests?.passed ?? 0,
      className: 'is-passed',
    },
    {
      label: i18n.t('status.failed', { ns: 'pluginProjectStats' }),
      value: tests?.failed ?? 0,
      className: 'is-failed',
    },
    {
      label: i18n.t('tests.skipped', { ns: 'pluginProjectStats' }),
      value: tests?.skipped ?? 0,
      className: 'is-skipped',
    },
    {
      label: i18n.t('tests.notRun', { ns: 'pluginProjectStats' }),
      value: tests?.notRun ?? 0,
      className: 'is-not-run',
    },
  ];
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  if (!tests || total <= 0) {
    return (
      <div className="project-stats__empty-hint">
        {i18n.t('empty.tests', { ns: 'pluginProjectStats' })}
      </div>
    );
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
  useCurrentLocale();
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
    day: i18n.t('range.last24Hours', { ns: 'pluginProjectStats' }),
    week: i18n.t('range.weekDescription', { ns: 'pluginProjectStats' }),
    month: i18n.t('range.monthDescription', { ns: 'pluginProjectStats' }),
  }[snapshot.statType];

  return (
    <main className="project-stats">
      <header className="project-stats__header">
        <div>
          <h1>
            <LayoutDashboard size={20} className="project-stats__title-icon" />
            {i18n.t('title', { ns: 'pluginProjectStats' })}
          </h1>
          <p>
            {i18n.t('description', { ns: 'pluginProjectStats' })}
            {snapshot.updatedAt
              ? i18n.t('updatedAt', { ns: 'pluginProjectStats', time: snapshot.updatedAt })
              : ''}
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
            {i18n.t('refresh', { ns: 'common' })}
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
              message={i18n.t('errors.artifactsUnavailable', { ns: 'pluginProjectStats' })}
              description={snapshot.errors.basics}
            />
          </Card>
        ) : (
          <>
            <ArtifactCard type="api" loading={snapshot.loading.basics}>
              <Statistic
                title={
                  <ArtifactTitle>
                    {i18n.t('artifacts.api', { ns: 'pluginProjectStats' })}
                    <DraftBadge count={snapshot.drafts.apiDrafts} />
                  </ArtifactTitle>
                }
                value={formatCount(summary?.apiCount)}
                suffix={i18n.t('units.artifacts', { ns: 'pluginProjectStats' })}
              />
            </ArtifactCard>
            <ArtifactCard type="page" loading={snapshot.loading.basics}>
              <Statistic
                title={
                  <ArtifactTitle>
                    {i18n.t('artifacts.page', { ns: 'pluginProjectStats' })}
                    <DraftBadge count={snapshot.drafts.pageDrafts} />
                  </ArtifactTitle>
                }
                value={formatCount(summary?.pageCount)}
                suffix={i18n.t('units.artifacts', { ns: 'pluginProjectStats' })}
              />
            </ArtifactCard>
            <ArtifactCard type="flow" loading={snapshot.loading.basics}>
              <Statistic
                title={
                  <ArtifactTitle>
                    {i18n.t('artifacts.flow', { ns: 'pluginProjectStats' })}
                    <DraftBadge count={snapshot.drafts.flowDrafts} />
                  </ArtifactTitle>
                }
                value={formatCount(summary?.flowCount)}
                suffix={i18n.t('units.artifacts', { ns: 'pluginProjectStats' })}
              />
              <div className="project-stats__kpi-footnote">
                {i18n.t('moduleCount', {
                  ns: 'pluginProjectStats',
                  formattedCount: formatCount(summary?.moduleCount),
                })}
              </div>
            </ArtifactCard>
            <ArtifactCard type="file" loading={snapshot.loading.basics}>
              <Statistic
                title={
                  <ArtifactTitle>
                    {i18n.t('artifacts.file', { ns: 'pluginProjectStats' })}
                  </ArtifactTitle>
                }
                value={formatCount(snapshot.files?.fileCount)}
                suffix={i18n.t('units.artifacts', { ns: 'pluginProjectStats' })}
              />
              <div className="project-stats__kpi-footnote">
                {i18n.t('artifacts.totalSize', { ns: 'pluginProjectStats' })}
                {formatBytes(snapshot.files?.totalSize)}
              </div>
            </ArtifactCard>
            <Card className="project-stats__kpi-card project-stats__kpi-card--wide" hoverable>
              <div className="project-stats__kpi-with-bar">
                <Statistic
                  title={
                    <span>
                      {i18n.t('artifacts.tests', { ns: 'pluginProjectStats' })}{' '}
                      <span className="project-stats__draft-badge">
                        {i18n.t('tests.passed', { ns: 'pluginProjectStats' })}{' '}
                        {formatPercent(snapshot.tests?.passed ?? 0, snapshot.tests?.total ?? 0) ??
                          '—'}
                      </span>
                    </span>
                  }
                  value={formatCount(snapshot.tests?.total)}
                  suffix={i18n.t('units.records', { ns: 'pluginProjectStats' })}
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
            {i18n.t('api.runtime', { ns: 'pluginProjectStats' })}
          </h2>
          <dl
            className="project-stats__runtime-summary"
            aria-label={i18n.t('api.callSummary', { ns: 'pluginProjectStats' })}
          >
            {[
              {
                label: i18n.t('range.today', { ns: 'pluginProjectStats' }),
                value: summary?.todaySum,
                tone: 'today',
              },
              {
                label: i18n.t('range.yesterday', { ns: 'pluginProjectStats' }),
                value: summary?.yesterdaySum,
                tone: 'yesterday',
              },
              {
                label: i18n.t('range.last7Days', { ns: 'pluginProjectStats' }),
                value: summary?.weekSum,
                tone: 'week',
              },
              {
                label: i18n.t('range.last30Days', { ns: 'pluginProjectStats' }),
                value: summary?.monthSum,
                tone: 'month',
              },
            ].map(({ label, value, tone }) => (
              <div key={tone} className={`project-stats__runtime-metric is-${tone}`}>
                <dt>{label}</dt>
                <dd>
                  <strong>{formatCount(value)}</strong>
                  <span>{i18n.t('units.calls', { ns: 'pluginProjectStats' })}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {snapshot.errors.runtime ? (
          <Alert
            type="warning"
            showIcon
            message={i18n.t('errors.callsUnavailable', { ns: 'pluginProjectStats' })}
            description={snapshot.errors.runtime}
          />
        ) : (
          <div className="project-stats__grid project-stats__grid--runtime">
            <Card
              title={
                <ChartTitle
                  icon={TrendingUp}
                  description={i18n.t('api.trendDescription', { ns: 'pluginProjectStats' })}
                >
                  {i18n.t('api.trend', { ns: 'pluginProjectStats' })}
                </ChartTitle>
              }
              className="project-stats__chart-card"
            >
              {snapshot.loading.runtime ? (
                <ChartSkeleton />
              ) : snapshot.trend.length === 0 ? (
                <div className="project-stats__empty-hint">
                  {i18n.t('empty.calls', { ns: 'pluginProjectStats' })}
                </div>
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
                  description={i18n.t('api.rankingDescription', { ns: 'pluginProjectStats' })}
                >
                  {i18n.t('api.ranking', { ns: 'pluginProjectStats', range: topRangeLabel })}
                </ChartTitle>
              }
              className="project-stats__chart-card"
            >
              {snapshot.loading.runtime ? (
                <ChartSkeleton />
              ) : snapshot.topActive.length === 0 && snapshot.topFailed.length === 0 ? (
                <div className="project-stats__empty-hint">
                  {i18n.t('empty.callData', { ns: 'pluginProjectStats' })}
                </div>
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
            {i18n.t('issues.developmentTasks', { ns: 'pluginProjectStats' })}
          </h2>
          <dl
            className="project-stats__runtime-summary"
            aria-label={i18n.t('issues.status', { ns: 'pluginProjectStats' })}
          >
            {[
              {
                label: i18n.t('issues.all', { ns: 'pluginProjectStats' }),
                value: issues?.totals.totalCount,
                tone: 'today',
              },
              {
                label: i18n.t('issues.open', { ns: 'pluginProjectStats' }),
                value: issues?.totals.openCount,
                tone: 'week',
              },
              {
                label: i18n.t('issues.closedStatus', { ns: 'pluginProjectStats' }),
                value: issues?.totals.closedCount,
                tone: 'yesterday',
              },
              {
                label: i18n.t('issues.unassigned', { ns: 'pluginProjectStats' }),
                value: issues?.totals.unassignedCount,
                tone: 'unassigned',
              },
              {
                label: i18n.t('issues.mine', { ns: 'pluginProjectStats' }),
                value: issues?.totals.mineCount,
                tone: 'month',
              },
            ].map(({ label, value, tone }) => (
              <div key={tone} className={`project-stats__runtime-metric is-${tone}`}>
                <dt>{label}</dt>
                <dd>
                  <strong>{formatCount(snapshot.errors.issues ? undefined : value)}</strong>
                  <span>{i18n.t('units.records', { ns: 'pluginProjectStats' })}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {snapshot.errors.issues ? (
          <Alert
            type="warning"
            showIcon
            message={i18n.t('errors.issuesUnavailable', { ns: 'pluginProjectStats' })}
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
                  description={i18n.t('issues.trendDescription', { ns: 'pluginProjectStats' })}
                >
                  {i18n.t('issues.trend', { ns: 'pluginProjectStats' })}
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
                  description={i18n.t('issues.distributionDescription', {
                    ns: 'pluginProjectStats',
                  })}
                >
                  {i18n.t('issues.distribution', { ns: 'pluginProjectStats' })}
                </ChartTitle>
              }
              className="project-stats__chart-card"
            >
              {issues.byType.length === 0 && issues.byPriority.length === 0 ? (
                <div className="project-stats__empty-hint">
                  {i18n.t('empty.issues', { ns: 'pluginProjectStats' })}
                </div>
              ) : (
                <Suspense fallback={<ChartSkeleton />}>
                  <LazyIssueDistributionChart
                    groups={[
                      {
                        type: i18n.t('issues.type', { ns: 'pluginProjectStats' }),
                        data: issues.byType,
                        nameMap: ISSUE_TYPE_NAMES,
                      },
                      {
                        type: i18n.t('issues.priority', { ns: 'pluginProjectStats' }),
                        data: issues.byPriority,
                        nameMap: ISSUE_PRIORITY_NAMES,
                      },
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
