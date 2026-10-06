import { permissionText, usePermissionLocale } from '../../i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Tooltip, Button, Empty, Popconfirm, Space, Table, message as antdMessage } from 'antd';
import { Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { PermissionDataScopeRecord } from '../../types';
import { deleteDataScope, listDataScopesByModule } from './data-scope-backend';
import { refreshDataScopeOptions } from '../permission-state';
import { DataScopeEditForm } from './DataScopeEditForm';

function getErrorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : permissionText('operationFailed');
}

/** 业务模块详情内的数据范围定义，保持原有表格和编辑弹窗操作。 */
export function ModuleDataScopePanel({
  context,
  moduleId,
}: {
  context: PluginContext;
  moduleId: string;
}) {
  const locale = usePermissionLocale();
  const [scopes, setScopes] = useState<PermissionDataScopeRecord[]>([]);
  const [scopesLoading, setScopesLoading] = useState(false);
  const [editing, setEditing] = useState<PermissionDataScopeRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const requestVersion = useRef(0);
  const reloadScopes = useCallback(async () => {
    const version = ++requestVersion.current;
    if (!moduleId) {
      setScopes([]);
      return;
    }
    setScopesLoading(true);
    try {
      const rows = await listDataScopesByModule(context, moduleId);
      if (version === requestVersion.current) setScopes(rows);
    } catch (error) {
      if (version === requestVersion.current) antdMessage.error(getErrorMessage(error));
    } finally {
      if (version === requestVersion.current) setScopesLoading(false);
    }
  }, [context, moduleId]);

  useEffect(() => {
    setScopes([]);
    setFormOpen(false);
    void reloadScopes();
    return () => {
      requestVersion.current += 1;
    };
  }, [reloadScopes]);

  const syncSharedDataScopeOptions = async () => {
    try {
      await refreshDataScopeOptions(context, true);
    } catch (error) {
      antdMessage.error(permissionText('scopeRefreshFailed', { reason: getErrorMessage(error) }));
    }
  };
  const handleDelete = async (record: PermissionDataScopeRecord) => {
    try {
      await deleteDataScope(context, record.optScopeCode);
      antdMessage.success(permissionText('dataScopeDeleted'));
      await reloadScopes();
      await syncSharedDataScopeOptions();
    } catch (error) {
      antdMessage.error(getErrorMessage(error));
    }
  };
  const columns = [
    {
      get title() {
        return permissionText('scopeName');
      },
      dataIndex: 'scopeName',
      key: 'scopeName',
      width: 120,
      ellipsis: true,
    },
    {
      get title() {
        return permissionText('filterExpression');
      },
      dataIndex: 'filterCondition',
      key: 'filterCondition',
      ellipsis: true,
      render: (_: unknown, record: PermissionDataScopeRecord) => (
        <code className="permission-datascope__condition" title={record.filterCondition}>
          {record.filterCondition}
        </code>
      ),
    },
    {
      get title() {
        return permissionText('description');
      },
      dataIndex: 'scopeMemo',
      key: 'scopeMemo',
      width: 140,
      ellipsis: true,
    },
    {
      get title() {
        return permissionText('actions');
      },
      key: 'actions',
      width: 80,
      render: (_: unknown, record: PermissionDataScopeRecord) => (
        <Space size="small">
          <Tooltip title={permissionText('editDataScope')}>
            <Button
              size="small"
              className="permission-action--primary"
              icon={<Pencil size={14} />}
              aria-label={permissionText('editDataScope')}
              onClick={(event) => {
                event.stopPropagation();
                setEditing(record);
                setFormOpen(true);
              }}
            />
          </Tooltip>
          <Popconfirm
            title={permissionText('deleteDataScope')}
            description={permissionText('deleteScopeConfirm', { name: record.scopeName })}
            okText={permissionText('common.delete')}
            okButtonProps={{ danger: true }}
            cancelText={permissionText('common.cancel')}
            onConfirm={() => void handleDelete(record)}
          >
            <Button
              size="small"
              className="permission-action--danger"
              icon={<Trash2 size={14} />}
              aria-label={permissionText('deleteDataScope')}
              onClick={(event) => event.stopPropagation()}
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div className="permission-datascope__main">
      <div className="permission-datascope__toolbar">
        <div className="permission-datascope__toolbar-title">{permissionText('dataScope')}</div>
        <Space size="small">
          <Tooltip title={permissionText('refreshDataScopes')}>
            <Button
              size="small"
              icon={<RotateCcw size={14} />}
              aria-label={permissionText('refreshDataScopes')}
              disabled={scopesLoading || !moduleId}
              onClick={() => void reloadScopes()}
            />
          </Tooltip>
          <Tooltip title={permissionText('newDataScope')}>
            <Button
              size="small"
              className="permission-action--primary"
              icon={<Plus size={14} />}
              aria-label={permissionText('newDataScope')}
              disabled={!moduleId}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            />
          </Tooltip>
        </Space>
      </div>
      <div className="permission-datascope__table">
        {!moduleId ? (
          <Empty description={permissionText('selectABusinessModuleOnTheLeftFirst')} />
        ) : (
          <Table<PermissionDataScopeRecord>
            className="permission-table--fill"
            size="small"
            rowKey="optScopeCode"
            loading={scopesLoading}
            columns={columns}
            dataSource={scopes}
            pagination={false}
            locale={{ emptyText: permissionText('thisModuleHasNoDataScopeDefinitions') }}
          />
        )}
      </div>
      <DataScopeEditForm
        context={context}
        open={formOpen}
        editing={editing}
        moduleId={moduleId}
        onCancel={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false);
          void reloadScopes();
          void syncSharedDataScopeOptions();
        }}
      />
    </div>
  );
}
