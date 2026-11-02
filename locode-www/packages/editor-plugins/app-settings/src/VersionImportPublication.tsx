import { Alert, Button, Space, Table, Tag } from 'antd';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import { VersionImportDetails } from './VersionImportDetails';
import { versionRecord, versionRows, versionString, type VersionRecord } from './version-commands';

const text = (key: string, params?: Record<string, unknown>) =>
  i18n.t(`importPublication.${key}`, { ns: 'pluginAppSettings', ...params });
export function VersionImportPublication({
  value,
  busy,
  onRetry,
}: {
  value: unknown;
  busy: boolean;
  onRetry: () => void;
}) {
  useCurrentLocale();
  const publication = versionRecord(value ?? {});
  const results = versionRows(publication.results ?? []);
  if (!results.length) return null;
  const needsRetry = results.filter((row) =>
    ['FAILED', 'PENDING'].includes(versionString(row.status)),
  );
  const columns = [
    {
      title: text('object'),
      render: (_: unknown, row: VersionRecord) => (
        <div style={{ overflowWrap: 'anywhere' }}>
          <div>
            {`${i18n.t(`kinds.${String(row.kind)}`, { ns: 'pluginAppSettings' })} · ${versionString(row.name) || versionString(row.targetId)}`}
          </div>
          {Boolean(row.name) && <code>{versionString(row.targetId)}</code>}
        </div>
      ),
      width: 260,
    },
    {
      title: text('result'),
      render: (_: unknown, row: VersionRecord) => (
        <Tag
          color={
            row.status === 'FAILED' ? 'error' : row.status === 'SUCCEEDED' ? 'success' : 'default'
          }
        >
          {text(`states.${String(row.status)}`)}
        </Tag>
      ),
      width: 130,
    },
    {
      title: text('reason'),
      render: (_: unknown, row: VersionRecord) => (
        <span style={{ overflowWrap: 'anywhere' }}>{versionString(row.message)}</span>
      ),
    },
  ];
  const table = (rows: VersionRecord[]) => (
    <Table
      size="small"
      tableLayout="fixed"
      scroll={{ x: 650 }}
      rowKey={(row) => `${row.kind}:${row.targetId}`}
      dataSource={rows}
      columns={columns}
      pagination={{ defaultPageSize: 8, showSizeChanger: true }}
    />
  );
  return (
    <section aria-label={text('title')}>
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Alert
          showIcon
          type={needsRetry.length ? 'warning' : 'success'}
          title={text('summary', {
            succeeded: results.filter((row) => row.status === 'SUCCEEDED').length,
            failed: needsRetry.length,
            skipped: results.filter((row) => row.status === 'SKIPPED').length,
          })}
        />
        {needsRetry.length > 0 && (
          <>
            <p>{text('retryHelp')}</p>
            <Button disabled={busy} loading={busy} onClick={onRetry}>
              {text('retry', { count: needsRetry.length })}
            </Button>
            {table(needsRetry)}
          </>
        )}
        <VersionImportDetails title={text('allResults', { count: results.length })}>
          {table(results)}
        </VersionImportDetails>
      </Space>
    </section>
  );
}
