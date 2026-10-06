import { adminText, useAdminLocale } from '../i18n';
import { Button, Popconfirm, Table, Tooltip, type TableColumnsType } from 'antd';
import { Database, HardDrive, Link2Off, RefreshCw } from 'lucide-react';
import { useMemo } from 'react';
import type { AdminApplicationResourceRow } from '../types';
import '../styles/admin-view.css';

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  return record?.[key] == null ? '' : String(record[key]);
}

const SERVICE_TYPE_LABELS: Record<string, string> = {
  get D() {
    return adminText('database2');
  },
  M: 'MongoDB',
  R: 'Redis',
  E: 'Elasticsearch',
  K: 'Kafka',
  B: 'RabbitMQ',
  H: 'HTTP',
  get A() {
    return adminText('all');
  },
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
  title = adminText('resourceConfiguration'),
  createLabel = adminText('createApplicationLocalDatabase'),
  onCreate,
  onRemove,
  onReference,
  onRefresh,
}: ApplicationResourcesSectionProps) {
  const locale = useAdminLocale();
  const busy = loading || saving || creating;
  const hasLocalDatabase = rows.some((row) => isApplicationLocalFileDatabase(row, applicationId));
  const serviceTableColumns = useMemo<TableColumnsType<AdminApplicationResourceRow>>(
    () => [
      {
        title: adminText('name'),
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
        title: adminText('resourceType'),
        dataIndex: 'serviceType',
        key: 'serviceType',
        ellipsis: true,
        render: (value: string) => SERVICE_TYPE_LABELS[value] || value || '-',
      },
      {
        title: adminText('associatedAt'),
        dataIndex: 'allotTime',
        key: 'allotTime',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: adminText('assignedBy'),
        dataIndex: 'allotUser',
        key: 'allotUser',
        ellipsis: true,
        render: (value: string) => value || '-',
      },
      {
        title: adminText('operations'),
        key: 'actions',
        width: 84,
        className: 'admin-table__actions-cell',
        render: (_, row) => {
          if (!onRemove || isApplicationLocalFileDatabase(row, applicationId)) return null;
          return (
            <span className="admin-table__actions">
              <Tooltip title={adminText('removeAssociation')}>
                <span
                  onClick={(event) => {
                    event.stopPropagation();
                  }}
                >
                  <Popconfirm
                    title={adminText('removeResourceAssociationConfirm', {
                      name: row.serviceName || row.serviceId || row.resourceId || '-',
                    })}
                    description={adminText(
                      'removingThisAssociationAlsoDeletesTheProjectErDesignDocumentForThisDatabase',
                    )}
                    okText={adminText('remove')}
                    cancelText={adminText('cancel')}
                    onConfirm={(event) => {
                      event?.stopPropagation();
                      void onRemove(row);
                    }}
                  >
                    <Button
                      size="small"
                      danger
                      aria-label={adminText('removeResourceAssociation')}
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
    [locale, applicationId, onRemove],
  );

  return (
    <div className="app-resource-section">
      <div className="app-resource-section__header">
        <span>{title}</span>
        <div className="app-resource-section__actions">
          {ready && !hasLocalDatabase && (
            <Tooltip title={createLabel}>
              <Popconfirm
                title={adminText('confirmAction', { action: createLabel })}
                description={adminText(
                  'createAndAssociateALocalFileDatabaseAndAddATableDesignDocument',
                )}
                disabled={busy}
                okText={adminText('confirmCreation')}
                cancelText={adminText('cancel')}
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
            <Tooltip title={adminText('associateResource')}>
              <Button
                size="small"
                aria-label={adminText('associateResource')}
                className="admin-icon-button"
                disabled={busy}
                onClick={onReference}
                icon={<HardDrive size={14} />}
              />
            </Tooltip>
          )}
          {onRefresh && (
            <Tooltip title={adminText('refreshProjectResources')}>
              <Button
                size="small"
                aria-label={adminText('refreshProjectResources')}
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
        locale={{
          emptyText: loading
            ? adminText('loading')
            : adminText('thisProjectHasNoAssociatedResources'),
        }}
      />
    </div>
  );
}
