import React, { useMemo } from 'react';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { Database, Pencil, Plus, Trash2 } from 'lucide-react';
import { createEmptyDatabaseDocument } from '../document';
import { useDatabaseErStore } from '../store';
import '../styles/er.css';

export interface DatabaseSidebarPanelProps {
  context: SidebarTabRenderContext;
}

interface DatabaseOption {
  label: string;
  rawValue: string;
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
  const setActiveDatabaseId = useDatabaseErStore((state) => state.setActiveDatabaseId);
  const removeDocument = useDatabaseErStore((state) => state.removeDocument);

  const databaseOptions = (storageAccess?.filesystem?.queryFileOptions?.('db') ?? [])
    .filter((item): item is { label: string; rawValue: string } => (
      typeof item?.label === 'string' && typeof item?.rawValue === 'string'
    ))
    .map((item) => ({
      label: item.label,
      rawValue: item.rawValue,
    }));

  const openDatabase = async (fileId: string) => {
    setActiveDatabaseId(fileId);
    await commandAccess?.execute('tab.open', { fileId });
  };

  const handleCreateDatabase = async () => {
    const nextName = window.prompt('请输入数据库名称', '未命名数据库')?.trim();
    if (!nextName) {
      return;
    }

    const result = await commandAccess?.execute('fs.createFile', {
      name: nextName,
      fileType: 'db',
      content: createEmptyDatabaseDocument(nextName),
    }) as { id?: string } | undefined;

    if (!result?.id) {
      feedbackAccess?.notifications?.error?.('创建数据库失败。');
      return;
    }

    await openDatabase(result.id);
    feedbackAccess?.notifications?.success?.(`已创建数据库「${nextName}」。`);
  };

  const handleRenameDatabase = async (fileId: string, currentName: string) => {
    const nextName = window.prompt('请输入新的数据库名称', currentName)?.trim();
    if (!nextName || nextName === currentName) {
      return;
    }
    await commandAccess?.execute('fs.rename', { nodeId: fileId, newName: nextName });
    feedbackAccess?.notifications?.success?.(`已重命名为「${nextName}」。`);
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
        <Database size={14} />
        <span>Database</span>
      </div>

      <div className="database-sidebar__toolbar">
        <button
          type="button"
          className="database-sidebar__primary-button"
          onClick={() => {
            void handleCreateDatabase();
          }}
        >
          <Plus size={14} />
          新建数据库
        </button>
      </div>

      <div className="database-sidebar__section-title">数据库列表</div>
      <div className="database-sidebar__resource-list">
        {databaseOptions.length === 0 ? (
          <div className="database-sidebar__empty">暂无数据库，点击上方按钮创建。</div>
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
                <Database size={14} />
                <span>{database.label}</span>
              </button>
              <div className="database-sidebar__resource-actions">
                <button
                  type="button"
                  className="database-sidebar__icon-button"
                  title="重命名数据库"
                  onClick={() => {
                    void handleRenameDatabase(database.rawValue, database.label);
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
