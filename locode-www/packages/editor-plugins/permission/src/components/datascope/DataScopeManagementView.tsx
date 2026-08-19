import { useCallback, useEffect, useMemo, useState } from 'react';
import { Tooltip, Button, Empty, Input, Popconfirm, Space, Spin, Table, Tree, message as antdMessage } from 'antd';
import type { DataNode } from 'antd/es/tree';
import { Database, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import type { PermissionDataScopeRecord } from '../../types';
import {
  deleteDataScope,
  listApplicationModules,
  listDataScopesByModule,
  type DataScopeModuleNode,
} from './data-scope-backend';
import { refreshDataScopeOptions } from '../permission-state';
import { DataScopeEditForm } from './DataScopeEditForm';

interface DataScopeManagementViewProps {
  context: PluginContext;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '操作失败。';
}

/** 模块平铺列表 → antd 树节点（找不到父节点的按根处理） */
function buildModuleTreeNodes(modules: DataScopeModuleNode[]): DataNode[] {
  const nodeById = new Map<string, DataNode & { children: DataNode[] }>();
  for (const module of modules) {
    nodeById.set(module.moduleId, {
      key: module.moduleId,
      title: module.moduleName,
      children: [],
    });
  }
  const roots: DataNode[] = [];
  for (const module of modules) {
    const node = nodeById.get(module.moduleId);
    if (!node) {
      continue;
    }
    const parent = module.parentId ? nodeById.get(module.parentId) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function filterModuleTreeNodes(nodes: DataNode[], keyword: string): DataNode[] {
  const lowered = keyword.trim().toLowerCase();
  if (!lowered) {
    return nodes;
  }
  const result: DataNode[] = [];
  for (const node of nodes) {
    const children = filterModuleTreeNodes(node.children ?? [], keyword);
    const title = String(node.title).toLowerCase();
    if (title.includes(lowered) || children.length > 0) {
      result.push({ ...node, children });
    }
  }
  return result;
}

/**
 * 数据范围定义管理视图：左侧应用模块树，右侧选中模块的数据范围列表（增删改）。
 * 数据范围是模块维度资源（区别于角色授权），保存时后端校验过滤表达式。
 */
export function DataScopeManagementView({ context }: DataScopeManagementViewProps) {
  const applicationId = context.backend?.applicationId?.trim() || undefined;
  const backendReady = Boolean(context.backend?.request && applicationId);

  const [modules, setModules] = useState<DataScopeModuleNode[]>([]);
  const [modulesLoading, setModulesLoading] = useState(false);
  const [moduleKeyword, setModuleKeyword] = useState('');
  const [selectedModuleId, setSelectedModuleId] = useState('');
  const [scopes, setScopes] = useState<PermissionDataScopeRecord[]>([]);
  const [scopesLoading, setScopesLoading] = useState(false);
  const [editing, setEditing] = useState<PermissionDataScopeRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const reloadModules = useCallback(async () => {
    if (!backendReady || !applicationId) {
      return;
    }
    setModulesLoading(true);
    try {
      setModules(await listApplicationModules(context, applicationId));
    } catch (error) {
      antdMessage.error(getErrorMessage(error));
    } finally {
      setModulesLoading(false);
    }
  }, [backendReady, applicationId, context]);

  const reloadScopes = useCallback(async () => {
    if (!backendReady || !selectedModuleId) {
      setScopes([]);
      return;
    }
    setScopesLoading(true);
    try {
      setScopes(await listDataScopesByModule(context, selectedModuleId));
    } catch (error) {
      antdMessage.error(getErrorMessage(error));
    } finally {
      setScopesLoading(false);
    }
  }, [backendReady, selectedModuleId, context]);

  useEffect(() => {
    void reloadModules();
  }, [reloadModules]);

  useEffect(() => {
    void reloadScopes();
  }, [reloadScopes]);

  /**
   * 强制刷新共享 store 里的应用级数据范围选项，让角色管理等授权界面
   * 立即看到本页增删改后的最新定义；刷新失败不影响本页操作结果。
   */
  const syncSharedDataScopeOptions = useCallback(async () => {
    try {
      await refreshDataScopeOptions(context, true);
    } catch (error) {
      antdMessage.error(`数据范围已变更，但授权选项刷新失败：${getErrorMessage(error)}`);
    }
  }, [context]);

  // 预热共享数据范围选项，避免角色管理界面展示陈旧缓存
  useEffect(() => {
    if (backendReady) {
      void refreshDataScopeOptions(context).catch(() => undefined);
    }
  }, [backendReady, context]);

  const selectedModule = useMemo(
    () => modules.find((module) => module.moduleId === selectedModuleId),
    [modules, selectedModuleId],
  );

  const moduleTreeNodes = useMemo(
    () => filterModuleTreeNodes(buildModuleTreeNodes(modules), moduleKeyword),
    [modules, moduleKeyword],
  );

  const handleDelete = async (record: PermissionDataScopeRecord) => {
    try {
      await deleteDataScope(context, record.optScopeCode);
      antdMessage.success('数据范围已删除。');
      await reloadScopes();
      await syncSharedDataScopeOptions();
    } catch (error) {
      antdMessage.error(getErrorMessage(error));
    }
  };

  const columns = useMemo(
    () => [
      {
        title: '范围名称',
        dataIndex: 'scopeName',
        key: 'scopeName',
        width: 200,
        ellipsis: true,
      },
      {
        title: '过滤表达式',
        dataIndex: 'filterCondition',
        key: 'filterCondition',
        ellipsis: true,
        render: (_: unknown, record: PermissionDataScopeRecord) => (
          <code className="permission-datascope__condition">{record.filterCondition}</code>
        ),
      },
      {
        title: '说明',
        dataIndex: 'scopeMemo',
        key: 'scopeMemo',
        width: 200,
        ellipsis: true,
      },
      {
        title: '操作',
        key: 'actions',
        width: 80,
        render: (_: unknown, record: PermissionDataScopeRecord) => (
          <Space size="small">
            <Tooltip title="修改数据范围">
              <Button
                size="small"
                className="permission-action--primary"
                icon={<Pencil size={14} />}
                aria-label="修改数据范围"
                onClick={(event) => {
                  event.stopPropagation();
                  setEditing(record);
                  setFormOpen(true);
                }}
              />
            </Tooltip>
            <Popconfirm
              title="删除数据范围"
              description={`确定删除"${record.scopeName}"？已授权该范围的接口将失去此过滤。`}
              okText="删除"
              okButtonProps={{ danger: true }}
              cancelText="取消"
              onConfirm={() => void handleDelete(record)}
            >
              <Button
                size="small"
                className="permission-action--danger"
                icon={<Trash2 size={14} />}
                aria-label="删除数据范围"
                onClick={(event) => event.stopPropagation()}
              />
            </Popconfirm>
          </Space>
        ),
      },
    ],
    // handleDelete 闭包依赖 context/reloadScopes，随渲染重建即可
    [context, reloadScopes],
  );

  if (!backendReady) {
    return (
      <div className="permission-datascope__empty">
        <Empty description="当前环境不支持后台接口请求或未打开应用上下文。" />
      </div>
    );
  }

  return (
    <section className="permission-page permission-datascope-page">
      <ResizableSplitPane
        defaultLeftWidth={350}
        minLeftWidth={300}
        left={
          <div className="permission-datascope__sidebar">
            <div className="permission-datascope__sidebar-head">
              <span className="permission-datascope__sidebar-title">
                <Database size={15} />
                业务模块
              </span>
              <Button
                type="text"
                size="small"
                icon={<RotateCcw size={14} />}
                onClick={() => void reloadModules()}
                aria-label="刷新模块"
              />
            </div>
            <Input
              allowClear
              size="small"
              prefix={<Search size={13} />}
              placeholder="搜索模块"
              value={moduleKeyword}
              onChange={(event) => setModuleKeyword(event.target.value)}
            />
            <div className="permission-datascope__module-tree">
              {modulesLoading ? (
                <Spin size="small" />
              ) : moduleTreeNodes.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无模块" />
              ) : (
                <Tree
                  blockNode
                  selectedKeys={selectedModuleId ? [selectedModuleId] : []}
                  treeData={moduleTreeNodes}
                  onSelect={(keys) => {
                    const key = keys[0];
                    setSelectedModuleId(typeof key === 'string' ? key : '');
                  }}
                />
              )}
            </div>
          </div>
        }
        right={
          <div className="permission-datascope__main">
            <div className="permission-datascope__toolbar">
              <div className="permission-datascope__toolbar-title">
                {selectedModule ? `${selectedModule.moduleName} 的数据范围` : '数据范围定义'}
              </div>
              <Tooltip title="新建数据范围">
                <Button
                  size="small"
                  className="permission-action--primary"
                  icon={<Plus size={14} />}
                  disabled={!selectedModuleId}
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                />
              </Tooltip>
            </div>

            <div className="permission-datascope__table">
              {!selectedModuleId ? (
                <Empty description="请先在左侧选择业务模块。" />
              ) : (
                <Table<PermissionDataScopeRecord>
                  className="permission-table--fill"
                  size="small"
                  rowKey="optScopeCode"
                  loading={scopesLoading}
                  columns={columns}
                  dataSource={scopes}
                  pagination={false}
                  locale={{ emptyText: '当前模块还没有数据范围定义' }}
                />
              )}
            </div>
          </div>
        }
      />

      <DataScopeEditForm
        context={context}
        open={formOpen}
        editing={editing}
        moduleId={selectedModuleId}
        onCancel={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false);
          void reloadScopes();
          void syncSharedDataScopeOptions();
        }}
      />
    </section>
  );
}
