import { Button, Popconfirm, Table, Tooltip, type TableColumnsType } from 'antd';
import { Database, HardDrive, Link2Off, RefreshCw } from 'lucide-react';
import { useMemo } from 'react';
import type { AdminApplicationResourceRow } from '../types';
import '../styles/admin-view.css';

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  return record?.[key] == null ? '' : String(record[key]);
}

const SERVICE_TYPE_LABELS: Record<string, string> = {
  D: '数据库',
  M: 'MongoDB',
  R: 'Redis',
  E: 'Elasticsearch',
  K: 'Kafka',
  B: 'RabbitMQ',
  H: 'HTTP',
  A: '全部',
};

export function normalizeApplicationResource(
  value: unknown,
  index: number,
): AdminApplicationResourceRow | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const serviceId = pickString(record, 'serviceId').trim();
  const catalogCode = pickString(record, 'catalogCode').trim();
  const resourceId = (pickString(record, 'resourceId') || serviceId || catalogCode).trim();
  if (!resourceId) return undefined;
  return {
    id: resourceId || `resource-${index}`,
    applicationId: pickString(record, 'applicationId').trim(),
    resourceId,
    serviceId,
    serviceName: pickString(record, 'serviceName'),
    serviceUrl: pickString(record, 'serviceUrl'),
    serviceType: pickString(record, 'serviceType'),
    catalogCode,
    catalogName: pickString(record, 'catalogName'),
    catalogDesc: pickString(record, 'catalogDesc'),
    allotTime: pickString(record, 'allotTime'),
    allotUser: pickString(record, 'allotUser'),
    raw: { ...record },
  };
}

export function isApplicationLocalFileDatabase(
  row: AdminApplicationResourceRow,
  applicationId = row.applicationId,
): boolean {
  const serviceUrl = (row.serviceUrl || pickString(row.raw, 'serviceUrl')).trim().toLowerCase();
  return row.serviceId === `${applicationId}:H2` || serviceUrl.startsWith('jdbc:h2:file:');
}

interface ApplicationResourcesSectionProps {
  applicationId: string;
  rows: AdminApplicationResourceRow[];
  loading: boolean;
  saving: boolean;
  creating: boolean;
  ready?: boolean;
  title?: string;
  createLabel?: string;
  onCreate: () => Promise<void>;
  onRemove?: (row: AdminApplicationResourceRow) => Promise<void>;
  onReference?: () => void;
  onRefresh?: () => void;
}

/** 系统应用详情与项目配置共用资源表格；宿主负责请求及 workspace 同步。 */
export function ApplicationResourcesSection({
  applicationId,
  rows,
  loading,
  saving,
  creating,
  ready = true,
  title = '资源配置',
  createLabel = '创建应用本地数据库',
  onCreate,
  onRemove,
  onReference,
  onRefresh,
}: ApplicationResourcesSectionProps) {
  const busy = loading || saving || creating;
  const hasLocalDatabase = rows.some((row) => isApplicationLocalFileDatabase(row, applicationId));
  const serviceTableColumns = useMemo<TableColumnsType<AdminApplicationResourceRow>>(
    () => [
      {
        title: '名称',
        dataIndex: 'serviceName',
        key: 'serviceName',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: 'URL',
        dataIndex: 'serviceUrl',
        key: 'serviceUrl',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: '资源类型',
        dataIndex: 'serviceType',
        key: 'serviceType',
        ellipsis: true,
        render: (value: string) => SERVICE_TYPE_LABELS[value] || value || '-',
      },
      {
        title: '关联时间',
        dataIndex: 'allotTime',
        key: 'allotTime',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: '分配人',
        dataIndex: 'allotUser',
        key: 'allotUser',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: '操作',
        key: 'actions',
        width: 50,
        className: 'admin-table__actions-cell',
        render: (_, row) => {
          if (!onRemove || isApplicationLocalFileDatabase(row, applicationId)) return null;
          return (
            <span className="admin-table__actions">
              <Tooltip title="解除关联">
                <span
                  onClick={(event) => {
                    event.stopPropagation();
                  }}
                >
                  <Popconfirm
                    title={`解除资源关联（${row.serviceName || row.serviceId || row.resourceId || '-'}）？`}
                    description="解除关联将同时删除该数据库的项目 ER 设计文档。"
                    okText="解除"
                    cancelText="取消"
                    onConfirm={(event) => {
                      event?.stopPropagation();
                      void onRemove(row);
                    }}
                  >
                    <Button
                      size="small"
                      danger
                      aria-label="解除资源关联"
                      className="admin-icon-button admin-icon-button--danger"
                    >
                      <Link2Off size={14} />
                    </Button>
                  </Popconfirm>
                </span>
              </Tooltip>
            </span>
          );
        },
      },
    ],
    [applicationId, onRemove],
  );

  return (
    <div className="app-resource-section">
      <div className="app-resource-section__header">
        <span>{title}</span>
        <div className="app-resource-section__actions">
          {ready && !hasLocalDatabase && (
            <Tooltip title={createLabel}>
              <Popconfirm
                title={`确认${createLabel}？`}
                description="将创建并关联本地文件数据库，同时添加表设计文档。"
                disabled={busy}
                okText="确认创建"
                cancelText="取消"
                onConfirm={onCreate}
              >
                <Button
                  size="small"
                  aria-label={createLabel}
                  className="admin-icon-button"
                  disabled={busy}
                  loading={creating}
                  icon={<Database size={14} />}
                />
              </Popconfirm>
            </Tooltip>
          )}
          {onReference && (
            <Tooltip title="引入资源">
              <Button
                size="small"
                aria-label="引入资源"
                className="admin-icon-button"
                disabled={busy}
                onClick={onReference}
                icon={<HardDrive size={14} />}
              />
            </Tooltip>
          )}
          {onRefresh && (
            <Tooltip title="刷新项目资源">
              <Button
                size="small"
                aria-label="刷新项目资源"
                disabled={busy}
                onClick={onRefresh}
                icon={<RefreshCw size={14} />}
              />
            </Tooltip>
          )}
        </div>
      </div>
      <Table
        className="admin-table--compact"
        size="small"
        rowKey="id"
        columns={serviceTableColumns}
        dataSource={rows}
        loading={loading}
        pagination={false}
        tableLayout="fixed"
        scroll={{ y: '100%' }}
        locale={{ emptyText: loading ? '正在加载...' : '当前项目还没有关联资源。' }}
      />
    </div>
  );
}
