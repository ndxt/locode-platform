import React, { useEffect, useMemo } from 'react';
import {
  getPluginCommandAccess,
  getPluginStorageAccess,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { FolderTree, Pencil, Plus, Table, Trash2 } from 'lucide-react';
import { ALL_DATABASE_GROUP_ID, normalizeDatabaseDocument } from '../document';
import { useDatabaseErStore } from '../store';
import type { DatabaseERDocument, TableNode as TypedTableNode, TableNodeData } from '../types';
import '../styles/er.css';

export interface DatabaseGroupPanelProps {
  context: SidebarTabRenderContext;
}

export function DatabaseGroupPanel({ context }: DatabaseGroupPanelProps) {
  const pluginContext = context.environment.pluginContext;
  const fileId = context.file?.id ?? '';
  const hasFileId = fileId.length > 0;
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const storageAccess = useMemo(
    () => (pluginContext ? getPluginStorageAccess(pluginContext) : undefined),
    [pluginContext],
  );

  const document = useDatabaseErStore((state) => (
    hasFileId ? state.documentsByFileId[fileId] : undefined
  ));
  const selectedGroup = useDatabaseErStore((state) => (
    hasFileId ? (state.selectedGroupByFileId[fileId] ?? ALL_DATABASE_GROUP_ID) : ALL_DATABASE_GROUP_ID
  ));
  const setDocument = useDatabaseErStore((state) => state.setDocument);
  const setSelectedGroup = useDatabaseErStore((state) => state.setSelectedGroup);
  const setActiveDatabaseId = useDatabaseErStore((state) => state.setActiveDatabaseId);

  useEffect(() => {
    if (!hasFileId) {
      return;
    }
    setActiveDatabaseId(fileId);
  }, [fileId, hasFileId, setActiveDatabaseId]);

  useEffect(() => {
    if (!hasFileId || document || !storageAccess?.filesystem?.readFile) {
      return;
    }

    let canceled = false;
    void storageAccess.filesystem.readFile(fileId).then((content) => {
      if (canceled || useDatabaseErStore.getState().documentsByFileId[fileId]) {
        return;
      }
      setDocument(fileId, normalizeDatabaseDocument(content));
    }).catch(() => undefined);

    return () => {
      canceled = true;
    };
  }, [document, fileId, hasFileId, setDocument, storageAccess]);

  const applyGroupAssignment = (node: TypedTableNode, groupId: string | undefined): TypedTableNode => {
    const nextData: TableNodeData = groupId
      ? { ...node.data, groupId }
      : (() => {
          const { groupId: _groupId, ...rest } = node.data;
          return rest;
        })();
    return {
      ...node,
      data: nextData,
    };
  };

  const updateDocument = async (nextDocument: DatabaseERDocument) => {
    if (!hasFileId) {
      return;
    }
    setDocument(fileId, nextDocument);
    await commandAccess?.execute('tab.syncState', {
      fileId,
      schema: nextDocument as unknown as Record<string, unknown>,
      isDirty: true,
    });
  };

  const handleCreateGroup = async () => {
    if (!document) {
      return;
    }
    const nextName = window.prompt('请输入分组名称', '新分组')?.trim();
    if (!nextName) {
      return;
    }
    const nextOrder = document.groups.length === 0
      ? 10
      : Math.max(...document.groups.map((group) => group.order)) + 10;
    await updateDocument({
      ...document,
      groups: [...document.groups, {
        id: `group-${Date.now()}`,
        name: nextName,
        order: nextOrder,
      }],
    });
  };

  const handleRenameGroup = async (groupId: string, currentName: string) => {
    if (!document) {
      return;
    }
    const nextName = window.prompt('请输入新的分组名称', currentName)?.trim();
    if (!nextName || nextName === currentName) {
      return;
    }
    await updateDocument({
      ...document,
      groups: document.groups.map((group) => (
        group.id === groupId ? { ...group, name: nextName } : group
      )),
    });
  };

  const handleDeleteGroup = async (groupId: string, groupName: string) => {
    if (!document || !hasFileId) {
      return;
    }
    if (!window.confirm(`确认删除分组「${groupName}」吗？`)) {
      return;
    }
    await updateDocument({
      ...document,
      groups: document.groups.filter((group) => group.id !== groupId),
      nodes: document.nodes.map((node) => (
        node.data.groupId === groupId ? applyGroupAssignment(node, undefined) : node
      )),
    });
    setSelectedGroup(fileId, ALL_DATABASE_GROUP_ID);
  };

  const handleAssignTableGroup = async (tableId: string, nextGroupId: string) => {
    if (!document) {
      return;
    }
    await updateDocument({
      ...document,
      nodes: document.nodes.map((node) => (
        node.id === tableId
          ? applyGroupAssignment(
              node,
              nextGroupId === ALL_DATABASE_GROUP_ID ? undefined : nextGroupId,
            )
          : node
      )),
    });
  };

  if (!hasFileId) {
    return <div className="database-group-panel__empty">当前没有激活的数据库文件。</div>;
  }

  if (!document) {
    return <div className="database-group-panel__empty">正在加载数据库分组...</div>;
  }

  return (
    <div className="database-group-panel">
      <div className="database-group-panel__section">
        <div className="database-group-panel__section-header">
          <div className="database-group-panel__section-title">
            <FolderTree size={14} />
            <span>逻辑分组</span>
          </div>
          <button
            type="button"
            className="database-sidebar__icon-button"
            title="新增分组"
            onClick={() => {
              void handleCreateGroup();
            }}
          >
            <Plus size={12} />
          </button>
        </div>

        <div className="database-group-panel__group-list">
          <button
            type="button"
            className={`database-group-panel__group-item ${selectedGroup === ALL_DATABASE_GROUP_ID ? 'database-group-panel__group-item--active' : ''}`}
            onClick={() => {
              setSelectedGroup(fileId, ALL_DATABASE_GROUP_ID);
            }}
          >
            <span>全部</span>
          </button>
          {document.groups.map((group) => (
            <div
              key={group.id}
              className={`database-group-panel__group-item ${selectedGroup === group.id ? 'database-group-panel__group-item--active' : ''}`}
            >
              <button
                type="button"
                className="database-group-panel__group-main"
                onClick={() => {
                  setSelectedGroup(fileId, group.id);
                }}
              >
                <span>{group.name}</span>
              </button>
              <div className="database-sidebar__resource-actions">
                <button
                  type="button"
                  className="database-sidebar__icon-button"
                  title="重命名分组"
                  onClick={() => {
                    void handleRenameGroup(group.id, group.name);
                  }}
                >
                  <Pencil size={12} />
                </button>
                <button
                  type="button"
                  className="database-sidebar__icon-button"
                  title="删除分组"
                  onClick={() => {
                    void handleDeleteGroup(group.id, group.name);
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="database-group-panel__section">
        <div className="database-group-panel__section-header">
          <div className="database-group-panel__section-title">
            <Table size={14} />
            <span>表分组归属</span>
          </div>
        </div>

        {document.nodes.length === 0 ? (
          <div className="database-group-panel__empty">当前数据库还没有表。</div>
        ) : (
          <div className="database-group-panel__table-list">
            {document.nodes.map((node) => (
              <label key={node.id} className="database-group-panel__table-row">
                <span>{node.data.tableName}</span>
                <select
                  value={node.data.groupId ?? ALL_DATABASE_GROUP_ID}
                  onChange={(event) => {
                    void handleAssignTableGroup(node.id, event.target.value);
                  }}
                >
                  <option value={ALL_DATABASE_GROUP_ID}>未分组</option>
                  {document.groups.map((group) => (
                    <option key={group.id} value={group.id}>{group.name}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
