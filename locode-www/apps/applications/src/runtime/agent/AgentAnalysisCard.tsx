import { useCurrentLocale } from '@shenbi/i18n';
import { Component, lazy, Suspense, type ReactNode } from 'react';
import { Alert, Table } from 'antd';
import { useTranslation } from '@shenbi/i18n';
import type { AgentAnalysisView } from '@shenbi/schema';

function getChartRows(view: AgentAnalysisView): AgentAnalysisView['rows'] {
  return view.rows.filter(
    (row) =>
      row[view.chart.category] !== null &&
      row[view.chart.category] !== undefined &&
      typeof row[view.chart.value] === 'number',
  );
}

const Chart = lazy(async () => {
  const { Column, Bar, Line } = await import('@ant-design/charts');
  return {
    default: ({ view }: { view: AgentAnalysisView }) => {
      const Renderer = view.chart.kind === 'line' ? Line : view.chart.kind === 'bar' ? Bar : Column;
      return (
        <Renderer
          data={getChartRows(view)}
          xField={view.chart.category}
          yField={view.chart.value}
          height={240}
          animation={false}
        />
      );
    },
  };
});

class ChartFallback extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** The model selects only field mappings; this component receives server-derived query values. */
export function AgentAnalysisCard({ view }: { view: AgentAnalysisView }) {
  useCurrentLocale();
  const { t } = useTranslation('agentChat');
  const chartRows = getChartRows(view);
  return (
    <section aria-label={t('analysis.title')} style={{ maxWidth: '100%', minWidth: 280 }}>
      <h4>{view.source.title}</h4>
      {view.availability ? (
        <Alert type="warning" title={t(`analysis.${view.availability}`)} />
      ) : (
        <>
          <div>
            {t('analysis.snapshot')}: {new Date(view.source.queriedAt).toLocaleString()}
          </div>
          {view.source.description && (
            <details>
              <summary>{t('analysis.source')}</summary>
              <p style={{ whiteSpace: 'pre-wrap' }}>{view.source.description}</p>
              <code>{view.source.optApiId}</code>
            </details>
          )}
          <details>
            <summary>{t('analysis.conditions')}</summary>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {JSON.stringify(view.source.query, null, 2)}
            </pre>
          </details>
          <details>
            <summary>{t('analysis.context')}</summary>
            <dl>
              {view.context.map((item) => (
                <div key={item.field}>
                  <dt>{item.label}</dt>
                  <dd>{item.value === null ? '—' : String(item.value)}</dd>
                </div>
              ))}
            </dl>
            <p>{t('analysis.metadata')}</p>
          </details>
          {view.context.some((item) => item.field === 'truncated' && item.value === true) && (
            <Alert type="warning" title={t('analysis.sourceTruncated')} />
          )}
          {view.displayTruncated && (
            <Alert type="warning" title={t('analysis.truncated', { count: view.returnedRows })} />
          )}
          {view.chart.kind !== 'table' &&
            (chartRows.length > 0 ? (
              <ChartFallback
                key={view.id}
                fallback={<Alert type="info" title={t('analysis.chartFallback')} />}
              >
                <Suspense fallback={<div role="status">{t('analysis.loading')}</div>}>
                  <Chart view={view} />
                </Suspense>
              </ChartFallback>
            ) : (
              <Alert
                type="info"
                title={t(view.rows.length === 0 ? 'analysis.chartEmpty' : 'analysis.chartNoValues')}
              />
            ))}
          <Table
            size="small"
            dataSource={view.rows.map((values, index) => ({ key: index, values }))}
            rowKey="key"
            pagination={false}
            scroll={{ x: true, y: 360 }}
            locale={{ emptyText: t('analysis.empty') }}
            columns={view.columns.map((column) => ({
              key: column.field,
              dataIndex: ['values', column.field],
              title: <span title={column.description}>{column.label}</span>,
              render: (value) => (value === null || value === undefined ? '—' : String(value)),
            }))}
          />
        </>
      )}
    </section>
  );
}
