import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as antd from 'antd';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { Database, Pencil, Plus, Trash2 } from 'lucide-react';
import { compareDatabaseSchemas } from '../compare';
import {
  createEmptyDatabaseDocument,
  normalizeDatabaseDocument,
  parseDatabaseType,
} from '../document';
import {
  createMockDatabaseResources,
  isMockDatabaseDocument,
  rehydrateMockDatabaseDocument,
} from '../mock-data';
import { mapBackendDatabaseTypeToDatabaseType } from '../resource-adapters';
import { useDatabaseErStore } from '../store';
import type {
  BackendDatabaseType,
  DatabaseERDocument,
  DatabaseResourceCreateInput,
  DatabaseResourceDraftOpenResult,
  DatabaseResourceListItem,
  DatabaseResourceListResult,
  DatabaseType,
} from '../types';
import '../styles/er.css';

export interface DatabaseSidebarPanelProps {
  context: SidebarTabRenderContext;
}

interface DatabaseOption {
  label: string;
  rawValue: string;
  type: DatabaseType;
}

type SidebarMode = 'probing' | 'local' | 'locode';

const DATABASE_TYPE_META: Record<
  DatabaseType,
  {
    badge: string;
    label: string;
  }
> = {
  generic: { badge: 'DB', label: '通用数据库' },
  mysql: { badge: 'MY', label: 'MySQL' },
  oracle: { badge: 'OR', label: 'Oracle' },
  postgresql: { badge: 'PG', label: 'PostgreSQL' },
  sqlserver: { badge: 'MS', label: 'SQL Server' },
};

const BACKEND_DATABASE_OPTIONS: Array<{ value: BackendDatabaseType; label: string }> = [
  { value: 'mysql', label: 'MySQL' },
  { value: 'postgresql', label: 'PostgreSQL' },
  { value: 'oracle', label: 'Oracle' },
  { value: 'sqlserver', label: 'SQL Server' },
  { value: 'dm', label: '达梦 DM' },
  { value: 'kingbase', label: '人大金仓 Kingbase' },
  { value: 'clickhouse', label: 'ClickHouse' },
  { value: 'h2', label: 'H2' },
  { value: 'sqlite', label: 'SQLite' },
  { value: 'db2', label: 'DB2' },
  { value: 'access', label: 'Access' },
  { value: 'gbase', label: 'GBase' },
  { value: 'shentong', label: '神通数据库' },
];

function isCommandNotFoundError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('Command not found');
}

function promptForDatabaseType(
  currentType: DatabaseType,
  feedbackAccess?: ReturnType<typeof getPluginFeedbackAccess>,
): DatabaseType | undefined {
  const nextInput = window.prompt(
    '请输入数据库类型（mysql / oracle / postgresql / sqlserver / generic）',
    currentType,
  )?.trim();

  if (!nextInput) {
    return undefined;
  }

  const nextType = parseDatabaseType(nextInput);
  if (!nextType) {
    feedbackAccess?.notifications?.warning?.(
      '数据库类型仅支持 mysql / oracle / postgresql / sqlserver / generic。',
    );
    return undefined;
  }

  return nextType;
}

function DatabaseTypeIcon({ type }: { type: DatabaseType }) {
  const meta = DATABASE_TYPE_META[type];
  return (
    <span
      className={`database-sidebar__database-icon database-sidebar__database-icon--${type}`}
      title={meta.label}
      aria-label={meta.label}
    >
      <span>{meta.badge}</span>
    </span>
  );
}

export function DatabaseSidebarPanel({ context }: DatabaseSidebarPanelProps) {
  const pluginContext = context.environment.pluginContext;
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const storageAccess = useMemo(
    () => (pluginContext ? getPluginStorageAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const feedbackAccess = useMemo(
    () => (pluginContext ? getPluginFeedbackAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const [createForm] = antd.Form.useForm<DatabaseResourceCreateInput>();

  const activeDatabaseId = useDatabaseErStore((state) => state.activeDatabaseId);
  const documentsByFileId = useDatabaseErStore((state) => state.documentsByFileId);
  const setActiveDatabaseId = useDatabaseErStore((state) => state.setActiveDatabaseId);
  const setDocument = useDatabaseErStore((state) => state.setDocument);
  const removeDocument = useDatabaseErStore((state) => state.removeDocument);
  const setCompareResult = useDatabaseErStore((state) => state.setCompareResult);
  const clearCompareResult = useDatabaseErStore((state) => state.clearCompareResult);
  const setFocusedCompareTable = useDatabaseErStore((state) => state.setFocusedCompareTable);

  const queriedFileEntries = (storageAccess?.filesystem?.queryFileOptions?.('db') ?? [])
    .filter(
      (item): item is { label: string; rawValue: string } =>
        typeof item?.label === 'string' && typeof item?.rawValue === 'string',
    )
    .map((item) => ({
      label: item.label,
      rawValue: item.rawValue,
    }));
  const fileEntriesKey = queriedFileEntries
    .map((item) => `${item.rawValue}:${item.label}`)
    .join('|');
  const fileEntries = useMemo(() => queriedFileEntries, [fileEntriesKey]);

  const [sidebarMode, setSidebarMode] = useState<SidebarMode>('probing');
  const [databaseOptions, setDatabaseOptions] = useState<DatabaseOption[]>([]);
  const [isBootstrappingMockDatabases, setIsBootstrappingMockDatabases] = useState(false);
  const [locodeResources, setLocodeResources] = useState<DatabaseResourceListResult>({
    resources: [],
    canCreate: false,
  });
  const [isLoadingLocodeResources, setIsLoadingLocodeResources] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreatingResource, setIsCreatingResource] = useState(false);

  const applyResourceOpenResult = useCallback(
    (result: DatabaseResourceDraftOpenResult) => {
      setDocument(result.fileId, result.document);
      setActiveDatabaseId(result.fileId);
      setFocusedCompareTable(result.fileId, undefined);

      if (result.remoteSnapshot) {
        setCompareResult(
          result.fileId,
          compareDatabaseSchemas(result.document, result.remoteSnapshot),
        );
      } else {
        clearCompareResult(result.fileId);
      }

      setLocodeResources((previous) => ({
        ...previous,
        resources: previous.resources.some(
          (resource) => resource.serviceId === result.resource.serviceId,
        )
          ? previous.resources.map((resource) =>
              resource.serviceId === result.resource.serviceId
                ? {
                    ...resource,
                    ...result.resource,
                    draftFileId: result.fileId,
                  }
                : resource,
            )
          : [
              {
                ...result.resource,
                draftFileId: result.fileId,
              },
              ...previous.resources,
            ],
      }));

      if (result.scanError) {
        feedbackAccess?.notifications?.warning?.(
          `物理表读取失败，可稍后重试：${result.scanError}`,
        );
      }
    },
    [
      clearCompareResult,
      feedbackAccess,
      setActiveDatabaseId,
      setCompareResult,
      setDocument,
      setFocusedCompareTable,
    ],
  );

  const loadLocodeResources = useCallback(async () => {
    if (!commandAccess) {
      setSidebarMode('local');
      return false;
    }

    setIsLoadingLocodeResources(true);
    try {
      const result = (await commandAccess.execute(
        'locode.database.listResources',
      )) as DatabaseResourceListResult | undefined;
      if (!result || !Array.isArray(result.resources)) {
        setSidebarMode('local');
        return false;
      }
      setLocodeResources(result);
      setSidebarMode('locode');
      return true;
    } catch (error) {
      if (isCommandNotFoundError(error)) {
        setSidebarMode('local');
        return false;
      }
      setLocodeResources({
        resources: [],
        canCreate: false,
        disabledReason:
          error instanceof Error && error.message
            ? error.message
            : '数据库资源加载失败',
      });
      setSidebarMode('locode');
      feedbackAccess?.notifications?.warning?.(
        error instanceof Error && error.message
          ? `数据库资源加载失败：${error.message}`
          : '数据库资源加载失败',
      );
      return true;
    } finally {
      setIsLoadingLocodeResources(false);
    }
  }, [commandAccess, feedbackAccess]);

  useEffect(() => {
    void loadLocodeResources();
  }, [loadLocodeResources]);

  useEffect(() => {
    if (sidebarMode !== 'locode') {
      return;
    }
    void loadLocodeResources();
  }, [loadLocodeResources, sidebarMode, storageAccess?.filesystem]);

  useEffect(() => {
    if (sidebarMode !== 'local') {
      return;
    }

    let canceled = false;

    const loadDatabaseOptions = async () => {
      const nextOptions = await Promise.all(
        fileEntries.map(async (item) => {
          const cachedDocument = documentsByFileId[item.rawValue];
          if (cachedDocument) {
            return {
              label: cachedDocument.name,
              rawValue: item.rawValue,
              type: cachedDocument.databaseType ?? 'generic',
            };
          }

          const content = await storageAccess?.filesystem
            ?.readFile?.(item.rawValue)
            .catch(() => undefined);
          const document = content
            ? normalizeDatabaseDocument(content, item.label)
            : undefined;
          let effectiveDocument = document;

          if (document && isMockDatabaseDocument(document)) {
            const hydratedDocument = rehydrateMockDatabaseDocument(document);
            if (JSON.stringify(hydratedDocument) !== JSON.stringify(document)) {
              await storageAccess?.filesystem?.writeFile?.(
                item.rawValue,
                hydratedDocument as unknown as Record<string, unknown>,
              );
            }
            if (hydratedDocument.name !== item.label) {
              await commandAccess?.execute('fs.rename', {
                nodeId: item.rawValue,
                newName: hydratedDocument.name,
              });
            }
            setDocument(item.rawValue, hydratedDocument);
            effectiveDocument = hydratedDocument;
          }

          return {
            label: effectiveDocument?.name ?? item.label,
            rawValue: item.rawValue,
            type: effectiveDocument?.databaseType ?? 'generic',
          };
        }),
      );

      if (!canceled) {
        setDatabaseOptions(nextOptions);
      }
    };

    void loadDatabaseOptions();

    return () => {
      canceled = true;
    };
  }, [
    commandAccess,
    documentsByFileId,
    fileEntries,
    setDocument,
    sidebarMode,
    storageAccess,
  ]);

  useEffect(() => {
    if (sidebarMode !== 'local') {
      return;
    }

    let canceled = false;

    const bootstrapMockDatabases = async () => {
      if (
        isBootstrappingMockDatabases ||
        fileEntries.length > 0 ||
        databaseOptions.length > 0 ||
        !commandAccess
      ) {
        return;
      }

      setIsBootstrappingMockDatabases(true);
      const mockResources = createMockDatabaseResources();
      const nextOptions: DatabaseOption[] = [];

      for (const resource of mockResources) {
        const result = (await commandAccess.execute('fs.createFile', {
          name: resource.name,
          fileType: 'db',
          content: resource.content,
        })) as { id?: string } | undefined;

        if (!result?.id) {
          continue;
        }

        setDocument(result.id, resource.content);
        nextOptions.push({
          label: resource.name,
          rawValue: result.id,
          type: resource.type,
        });
      }

      if (!canceled && nextOptions.length > 0) {
        setDatabaseOptions(nextOptions);
        feedbackAccess?.notifications?.success?.('已加载预置数据库数据。');
      }

      if (!canceled) {
        setIsBootstrappingMockDatabases(false);
      }
    };

    void bootstrapMockDatabases();

    return () => {
      canceled = true;
    };
  }, [
    commandAccess,
    databaseOptions.length,
    feedbackAccess,
    fileEntries.length,
    isBootstrappingMockDatabases,
    setDocument,
    sidebarMode,
  ]);

  const openLocalDatabase = useCallback(
    async (fileId: string) => {
      setActiveDatabaseId(fileId);
      await commandAccess?.execute('tab.open', { fileId });
    },
    [commandAccess, setActiveDatabaseId],
  );

  const openLocodeResource = useCallback(
    async (resource: DatabaseResourceListItem) => {
      if (!commandAccess) {
        return;
      }

      try {
        const result = (await commandAccess.execute('locode.database.openResourceDraft', {
          resource,
          openTab: true,
        })) as DatabaseResourceDraftOpenResult | undefined;

        if (!result) {
          feedbackAccess?.notifications?.warning?.('未找到数据库资源对应的内部草稿。');
          return;
        }

        applyResourceOpenResult(result);
      } catch (error) {
        feedbackAccess?.notifications?.error?.(
          error instanceof Error && error.message
            ? error.message
            : '数据库资源打开失败。',
        );
      }
    },
    [applyResourceOpenResult, commandAccess, feedbackAccess],
  );

  const handleCreateLocalDatabase = async () => {
    const nextName = window.prompt('请输入数据库名称', '未命名数据库')?.trim();
    if (!nextName) {
      return;
    }

    const nextType = promptForDatabaseType('mysql', feedbackAccess);
    if (!nextType) {
      return;
    }

    const nextDocument = createEmptyDatabaseDocument(nextName, nextType);
    const result = (await commandAccess?.execute('fs.createFile', {
      name: nextName,
      fileType: 'db',
      content: nextDocument,
    })) as { id?: string } | undefined;

    if (!result?.id) {
      feedbackAccess?.notifications?.error?.('创建数据库失败。');
      return;
    }

    setDocument(result.id, nextDocument);
    await openLocalDatabase(result.id);
    feedbackAccess?.notifications?.success?.(`已创建数据库「${nextName}」。`);
  };

  const handleCreateLocodeResource = async () => {
    if (!commandAccess) {
      return;
    }

    try {
      const values = await createForm.validateFields();
      setIsCreatingResource(true);
      const result = (await commandAccess.execute(
        'locode.database.createAndBindResource',
        values,
      )) as DatabaseResourceDraftOpenResult | undefined;

      if (!result) {
        feedbackAccess?.notifications?.error?.('数据库资源创建失败。');
        return;
      }

      applyResourceOpenResult(result);
      setIsCreateModalOpen(false);
      createForm.resetFields();
      feedbackAccess?.notifications?.success?.(`已创建并绑定数据库资源「${result.resource.serviceName}」。`);
      void loadLocodeResources();
    } catch (error) {
      if (!(error instanceof Error)) {
        return;
      }
      feedbackAccess?.notifications?.error?.(error.message || '数据库资源创建失败。');
    } finally {
      setIsCreatingResource(false);
    }
  };

  const handleEditDatabase = async (
    fileId: string,
    currentName: string,
    currentType: DatabaseType,
  ) => {
    const nextName = window.prompt('请输入新的数据库名称', currentName)?.trim();
    if (!nextName) {
      return;
    }

    const nextType = promptForDatabaseType(currentType, feedbackAccess);
    if (!nextType) {
      return;
    }

    if (nextName === currentName && nextType === currentType) {
      return;
    }

    const cachedDocument = documentsByFileId[fileId];
    const persistedContent = cachedDocument
      ? undefined
      : await storageAccess?.filesystem?.readFile?.(fileId).catch(() => undefined);
    const baseDocument: DatabaseERDocument =
      cachedDocument ??
      (persistedContent
        ? normalizeDatabaseDocument(persistedContent, currentName)
        : createEmptyDatabaseDocument(currentName, currentType));
    const nextDocument: DatabaseERDocument = {
      ...baseDocument,
      name: nextName,
      databaseType: nextType,
    };

    if (nextName !== currentName) {
      await commandAccess?.execute('fs.rename', { nodeId: fileId, newName: nextName });
    }
    await storageAccess?.filesystem?.writeFile?.(
      fileId,
      nextDocument as unknown as Record<string, unknown>,
    );
    setDocument(fileId, nextDocument);
    feedbackAccess?.notifications?.success?.(`已更新数据库「${nextName}」。`);
  };

  const handleDeleteDatabase = async (fileId: string, name: string) => {
    if (!window.confirm(`确认删除数据库「${name}」吗？`)) {
      return;
    }
    await commandAccess?.execute('fs.deleteNode', { nodeId: fileId });
    removeDocument(fileId);
    feedbackAccess?.notifications?.success?.(`已删除数据库「${name}」。`);
  };

  const renderEmptyState = () => {
    if (sidebarMode === 'probing') {
      return <div className="database-sidebar__empty">正在加载数据库资源...</div>;
    }

    if (sidebarMode === 'locode') {
      return (
        <div className="database-sidebar__empty">
          <div>
            {isLoadingLocodeResources ? '正在加载数据库资源...' : '当前应用还没有数据库资源'}
          </div>
          {locodeResources.disabledReason ? (
            <div style={{ marginTop: 6, fontSize: 12, color: 'var(--color-text-muted)' }}>
              {locodeResources.disabledReason}
            </div>
          ) : null}
        </div>
      );
    }

    return (
      <div className="database-sidebar__empty">
        {isBootstrappingMockDatabases
          ? '正在加载预置数据库数据...'
          : '暂无数据库，点击标题右侧加号创建。'}
      </div>
    );
  };

  const locodeResourceItems = locodeResources.resources;

  return (
    <>
      <div className="database-sidebar">
        <div className="database-sidebar__header">
          <div className="database-sidebar__header-title">
            <Database size={14} />
            <span>Database</span>
          </div>
          <button
            type="button"
            className="database-sidebar__header-action"
            title={sidebarMode === 'locode' ? '创建并绑定数据库资源' : '新建数据库'}
            disabled={sidebarMode === 'probing' || (sidebarMode === 'locode' && !locodeResources.canCreate)}
            onClick={() => {
              if (sidebarMode === 'locode') {
                createForm.setFieldsValue({
                  dbtype: 'mysql',
                });
                setIsCreateModalOpen(true);
                return;
              }
              void handleCreateLocalDatabase();
            }}
          >
            <Plus size={14} />
          </button>
        </div>

        <div className="database-sidebar__resource-list">
          {sidebarMode === 'locode'
            ? locodeResourceItems.length === 0
              ? renderEmptyState()
              : locodeResourceItems.map((resource) => {
                  const databaseType = mapBackendDatabaseTypeToDatabaseType(resource.dbtype);
                  const isActive = resource.draftFileId === activeDatabaseId;
                  return (
                    <div
                      key={resource.serviceId}
                      className={`database-sidebar__resource-item ${isActive ? 'database-sidebar__resource-item--active' : ''}`}
                    >
                      <button
                        type="button"
                        className="database-sidebar__resource-main"
                        onClick={() => {
                          void openLocodeResource(resource);
                        }}
                      >
                        <DatabaseTypeIcon type={databaseType} />
                        <span>{resource.serviceName}</span>
                      </button>
                    </div>
                  );
                })
            : databaseOptions.length === 0
              ? renderEmptyState()
              : databaseOptions.map((database) => {
                  const isActive = activeDatabaseId === database.rawValue;
                  return (
                    <div
                      key={database.rawValue}
                      className={`database-sidebar__resource-item ${isActive ? 'database-sidebar__resource-item--active' : ''}`}
                    >
                      <button
                        type="button"
                        className="database-sidebar__resource-main"
                        onClick={() => {
                          void openLocalDatabase(database.rawValue);
                        }}
                      >
                        <DatabaseTypeIcon type={database.type} />
                        <span>{database.label}</span>
                      </button>
                      <div className="database-sidebar__resource-actions">
                        <button
                          type="button"
                          className="database-sidebar__icon-button"
                          title="编辑数据库"
                          onClick={() => {
                            void handleEditDatabase(
                              database.rawValue,
                              database.label,
                              database.type,
                            );
                          }}
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          className="database-sidebar__icon-button"
                          title="删除数据库"
                          onClick={() => {
                            void handleDeleteDatabase(database.rawValue, database.label);
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
        </div>
      </div>

      <antd.Modal
        open={isCreateModalOpen}
        title="创建并绑定数据库资源"
        okText="创建并绑定"
        cancelText="取消"
        confirmLoading={isCreatingResource}
        onOk={() => {
          void handleCreateLocodeResource();
        }}
        onCancel={() => {
          setIsCreateModalOpen(false);
          createForm.resetFields();
        }}
      >
        <antd.Form
          form={createForm}
          layout="vertical"
          initialValues={{ dbtype: 'mysql' as BackendDatabaseType }}
        >
          <antd.Form.Item label="资源名称" name="serviceName" rules={[{ required: true, message: '请输入资源名称' }]}>
            <antd.Input placeholder="例如：本地 PostgreSQL" />
          </antd.Form.Item>
          <antd.Form.Item label="数据库类型" name="dbtype" rules={[{ required: true, message: '请选择数据库类型' }]}>
            <antd.Select
              options={BACKEND_DATABASE_OPTIONS.map((item) => ({
                value: item.value,
                label: item.label,
              }))}
            />
          </antd.Form.Item>
          <antd.Form.Item label="连接串" name="serviceUrl" rules={[{ required: true, message: '请输入连接串' }]}>
            <antd.Input placeholder="jdbc:postgresql://127.0.0.1:5432/demo" />
          </antd.Form.Item>
          <antd.Form.Item label="用户名" name="username" rules={[{ required: true, message: '请输入用户名' }]}>
            <antd.Input />
          </antd.Form.Item>
          <antd.Form.Item label="密码" name="password" rules={[{ required: true, message: '请输入密码' }]}>
            <antd.Input.Password />
          </antd.Form.Item>
          <antd.Form.Item label="资源编码" name="serviceId">
            <antd.Input placeholder="不填则由后台生成" />
          </antd.Form.Item>
          <antd.Form.Item label="资源描述" name="serviceDesc">
            <antd.Input.TextArea rows={3} placeholder="可选" />
          </antd.Form.Item>
        </antd.Form>
      </antd.Modal>
    </>
  );
}
