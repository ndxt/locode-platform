import React, { useEffect, useMemo, useState } from 'react';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { Database, Pencil, Plus, Trash2 } from 'lucide-react';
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
import { useDatabaseErStore } from '../store';
import type { DatabaseERDocument, DatabaseType } from '../types';
import '../styles/er.css';

export interface DatabaseSidebarPanelProps {
  context: SidebarTabRenderContext;
}

interface DatabaseOption {
  label: string;
  rawValue: string;
  type: DatabaseType;
}

const DATABASE_TYPE_META: Record<DatabaseType, {
  badge: string;
  label: string;
}> = {
  generic: { badge: 'DB', label: '通用数据库' },
  mysql: { badge: 'MY', label: 'MySQL' },
  oracle: { badge: 'OR', label: 'Oracle' },
  postgresql: { badge: 'PG', label: 'PostgreSQL' },
  sqlserver: { badge: 'MS', label: 'SQL Server' },
};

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
    feedbackAccess?.notifications?.warning?.('数据库类型仅支持 mysql / oracle / postgresql / sqlserver / generic。');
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

  const activeDatabaseId = useDatabaseErStore((state) => state.activeDatabaseId);
  const documentsByFileId = useDatabaseErStore((state) => state.documentsByFileId);
  const setActiveDatabaseId = useDatabaseErStore((state) => state.setActiveDatabaseId);
  const setDocument = useDatabaseErStore((state) => state.setDocument);
  const removeDocument = useDatabaseErStore((state) => state.removeDocument);

  const queriedFileEntries = (storageAccess?.filesystem?.queryFileOptions?.('db') ?? [])
    .filter((item): item is { label: string; rawValue: string } => (
      typeof item?.label === 'string' && typeof item?.rawValue === 'string'
    ))
    .map((item) => ({
      label: item.label,
      rawValue: item.rawValue,
    }));
  const fileEntriesKey = queriedFileEntries.map((item) => `${item.rawValue}:${item.label}`).join('|');
  const fileEntries = useMemo(() => queriedFileEntries, [fileEntriesKey]);
  const [databaseOptions, setDatabaseOptions] = useState<DatabaseOption[]>([]);
  const [isBootstrappingMockDatabases, setIsBootstrappingMockDatabases] = useState(false);

  useEffect(() => {
    let canceled = false;

    const loadDatabaseOptions = async () => {
      const nextOptions = await Promise.all(fileEntries.map(async (item) => {
        const cachedDocument = documentsByFileId[item.rawValue];
        if (cachedDocument) {
          return {
            label: cachedDocument.name,
            rawValue: item.rawValue,
            type: cachedDocument.databaseType ?? 'generic',
          };
        }

        const content = await storageAccess?.filesystem?.readFile?.(item.rawValue).catch(() => undefined);
        const document = content ? normalizeDatabaseDocument(content, item.label) : undefined;
        let effectiveDocument = document;

        if (document && isMockDatabaseDocument(document)) {
          const hydratedDocument = rehydrateMockDatabaseDocument(document);
          if (JSON.stringify(hydratedDocument) !== JSON.stringify(document)) {
            await storageAccess?.filesystem?.writeFile?.(item.rawValue, hydratedDocument as unknown as Record<string, unknown>);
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
      }));

      if (!canceled) {
        setDatabaseOptions(nextOptions);
      }
    };

    void loadDatabaseOptions();

    return () => {
      canceled = true;
    };
  }, [commandAccess, documentsByFileId, fileEntries, fileEntriesKey, setDocument, storageAccess]);

  useEffect(() => {
    let canceled = false;

    const bootstrapMockDatabases = async () => {
      if (
        isBootstrappingMockDatabases
        || fileEntries.length > 0
        || databaseOptions.length > 0
        || !commandAccess
      ) {
        return;
      }

      setIsBootstrappingMockDatabases(true);
      const mockResources = createMockDatabaseResources();
      const nextOptions: DatabaseOption[] = [];

      for (const resource of mockResources) {
        const result = await commandAccess.execute('fs.createFile', {
          name: resource.name,
          fileType: 'db',
          content: resource.content,
        }) as { id?: string } | undefined;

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
    feedbackAccess,
    databaseOptions.length,
    fileEntries.length,
    isBootstrappingMockDatabases,
    setDocument,
  ]);

  const openDatabase = async (fileId: string) => {
    setActiveDatabaseId(fileId);
    await commandAccess?.execute('tab.open', { fileId });
  };

  const handleCreateDatabase = async () => {
    const nextName = window.prompt('请输入数据库名称', '未命名数据库')?.trim();
    if (!nextName) {
      return;
    }

    const nextType = promptForDatabaseType('mysql', feedbackAccess);
    if (!nextType) {
      return;
    }

    const nextDocument = createEmptyDatabaseDocument(nextName, nextType);
    const result = await commandAccess?.execute('fs.createFile', {
      name: nextName,
      fileType: 'db',
      content: nextDocument,
    }) as { id?: string } | undefined;

    if (!result?.id) {
      feedbackAccess?.notifications?.error?.('创建数据库失败。');
      return;
    }

    setDocument(result.id, nextDocument);
    await openDatabase(result.id);
    feedbackAccess?.notifications?.success?.(`已创建数据库「${nextName}」。`);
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
    const baseDocument: DatabaseERDocument = cachedDocument
      ?? (persistedContent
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
    await storageAccess?.filesystem?.writeFile?.(fileId, nextDocument as unknown as Record<string, unknown>);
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

  return (
    <div className="database-sidebar">
      <div className="database-sidebar__header">
        <div className="database-sidebar__header-title">
          <Database size={14} />
          <span>Database</span>
        </div>
        <button
          type="button"
          className="database-sidebar__header-action"
          title="新建数据库"
          onClick={() => {
            void handleCreateDatabase();
          }}
        >
          <Plus size={14} />
        </button>
      </div>

      <div className="database-sidebar__resource-list">
        {databaseOptions.length === 0 ? (
          <div className="database-sidebar__empty">
            {isBootstrappingMockDatabases
              ? '正在加载预置数据库数据...'
              : '暂无数据库，点击标题右侧加号创建。'}
          </div>
        ) : databaseOptions.map((database) => {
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
                  void openDatabase(database.rawValue);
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
                    void handleEditDatabase(database.rawValue, database.label, database.type);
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
  );
}
