import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Input, Modal } from 'antd';
import { assertWorkspaceWritable } from '@shenbi/editor-core';
import {
  getPluginCommandAccess,
  getPluginStorageAccess,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { FolderTree, Pencil, Plus, Trash2 } from 'lucide-react';
import { ALL_DATABASE_GROUP_ID, normalizeDatabaseDocument } from '../document';
import { serializeDesignDocument } from '../design-document-save';
import { useDatabaseErStore } from '../store';
import type { DatabaseERDocument } from '../types';
import '../styles/er.css';

export interface DatabaseGroupPanelProps {
  context: SidebarTabRenderContext;
}

type GroupAction =
  | { type: 'create' }
  | { type: 'rename' | 'delete'; groupId: string; groupName: string };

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

  const document = useDatabaseErStore((state) =>
    hasFileId ? state.documentsByFileId[fileId] : undefined,
  );
  const selectedGroup = useDatabaseErStore((state) =>
    hasFileId
      ? (state.selectedGroupByFileId[fileId] ?? ALL_DATABASE_GROUP_ID)
      : ALL_DATABASE_GROUP_ID,
  );
  const setDocument = useDatabaseErStore((state) => state.setDocument);
  const setSelectedGroup = useDatabaseErStore((state) => state.setSelectedGroup);
  const setActiveDatabaseId = useDatabaseErStore((state) => state.setActiveDatabaseId);
  const [groupAction, setGroupAction] = useState<GroupAction | null>(null);
  const [groupName, setGroupName] = useState('');
  const [submitError, setSubmitError] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const currentFileRef = useRef(fileId);
  currentFileRef.current = fileId;
  const canUpdateDocument = Boolean(commandAccess?.canExecute());

  useEffect(() => {
    currentFileRef.current = fileId;
    setGroupAction(null);
    setSubmitError(undefined);
    return () => {
      currentFileRef.current = '';
    };
  }, [fileId]);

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
    void storageAccess.filesystem
      .readFile(fileId)
      .then((content) => {
        if (canceled || useDatabaseErStore.getState().documentsByFileId[fileId]) {
          return;
        }
        setDocument(fileId, normalizeDatabaseDocument(content));
      })
      .catch(() => undefined);

    return () => {
      canceled = true;
    };
  }, [document, fileId, hasFileId, setDocument, storageAccess]);

  const updateDocument = async (source: DatabaseERDocument, nextDocument: DatabaseERDocument) => {
    if (!hasFileId || !commandAccess?.canExecute()) {
      throw new Error('当前环境无法保存分组');
    }
    if (nextDocument.protectionScope) {
      assertWorkspaceWritable(nextDocument.protectionScope, fileId);
    }
    const result = (await commandAccess.execute('tab.syncState', {
      fileId,
      schema:
        nextDocument.docId || nextDocument.tableDesignSource
          ? serializeDesignDocument(nextDocument)
          : (nextDocument as unknown as Record<string, unknown>),
      isDirty: true,
    })) as { synced?: boolean } | undefined;
    if (result?.synced === false) {
      throw new Error('设计文件已关闭，无法保存分组');
    }
    if (currentFileRef.current !== fileId) return false;
    if (useDatabaseErStore.getState().documentsByFileId[fileId] !== source) {
      throw new Error('文件内容已更新，请确认后重试分组修改');
    }
    setDocument(fileId, nextDocument);
    return true;
  };

  const openGroupAction = (action: GroupAction) => {
    if (savingRef.current) {
      return;
    }
    setGroupName(action.type === 'create' ? '新分组' : action.groupName);
    setSubmitError(undefined);
    setGroupAction(action);
  };

  const handleSubmitGroup = async () => {
    const source = useDatabaseErStore.getState().documentsByFileId[fileId];
    const nextName = groupName.trim();
    if (!source || !groupAction || savingRef.current) {
      return;
    }
    if (groupAction.type !== 'delete' && !nextName) {
      setSubmitError('请输入分组名称');
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    setSubmitError(undefined);
    try {
      const createdGroupId =
        groupAction.type === 'create' ? `group-${crypto.randomUUID()}` : undefined;
      const nextDocument =
        groupAction.type === 'create'
          ? {
              ...source,
              groups: [
                ...source.groups,
                {
                  id: createdGroupId!,
                  name: nextName,
                  order:
                    source.groups.length === 0
                      ? 10
                      : Math.max(...source.groups.map((group) => group.order)) + 10,
                },
              ],
            }
          : groupAction.type === 'rename'
            ? {
                ...source,
                groups: source.groups.map((group) =>
                  group.id === groupAction.groupId ? { ...group, name: nextName } : group,
                ),
              }
            : {
                ...source,
                groups: source.groups.filter((group) => group.id !== groupAction.groupId),
                nodes: source.nodes.map((node) =>
                  node.data.groupIds?.includes(groupAction.groupId)
                    ? {
                        ...node,
                        data: {
                          ...node.data,
                          groupIds: node.data.groupIds.filter((id) => id !== groupAction.groupId),
                        },
                      }
                    : node,
                ),
              };
      if (await updateDocument(source, nextDocument)) {
        if (createdGroupId) setSelectedGroup(fileId, createdGroupId);
        setGroupAction(null);
      }
    } catch (error) {
      if (currentFileRef.current === fileId) {
        setSubmitError(error instanceof Error ? error.message : '分组保存失败，请重试');
      }
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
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
            className="database-group-panel__icon-button"
            title="新增分组"
            disabled={!canUpdateDocument || isSaving}
            onClick={() => {
              openGroupAction({ type: 'create' });
            }}
          >
            <Plus size={12} />
          </button>
        </div>

        <div className="database-group-panel__group-list">
          <button
            type="button"
            className={`database-group-panel__group-item ${selectedGroup === ALL_DATABASE_GROUP_ID ? 'database-group-panel__group-item--active' : ''}`}
            title="显示设计文件中的所有表和连线（包含其他分组及未分组的表）"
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
              <div className="database-group-panel__group-actions">
                <button
                  type="button"
                  className="database-group-panel__group-action"
                  title="重命名分组"
                  aria-label={`重命名分组「${group.name}」`}
                  disabled={!canUpdateDocument || isSaving}
                  onClick={() => {
                    openGroupAction({ type: 'rename', groupId: group.id, groupName: group.name });
                  }}
                >
                  <Pencil size={12} />
                </button>
                <button
                  type="button"
                  className="database-group-panel__group-action"
                  title="删除分组"
                  aria-label={`删除分组「${group.name}」`}
                  disabled={!canUpdateDocument || isSaving}
                  onClick={() => {
                    openGroupAction({ type: 'delete', groupId: group.id, groupName: group.name });
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      <Modal
        title={
          groupAction?.type === 'create'
            ? '新增分组'
            : groupAction?.type === 'rename'
              ? '重命名分组'
              : '删除分组'
        }
        open={Boolean(groupAction)}
        okText={groupAction?.type === 'delete' ? '删除' : '确定'}
        cancelText="取消"
        confirmLoading={isSaving}
        closable={!isSaving}
        maskClosable={!isSaving}
        okButtonProps={{
          danger: groupAction?.type === 'delete',
          disabled: isSaving || (groupAction?.type !== 'delete' && !groupName.trim()),
        }}
        cancelButtonProps={{ disabled: isSaving }}
        onCancel={() => {
          if (!savingRef.current) setGroupAction(null);
        }}
        onOk={() => {
          void handleSubmitGroup();
        }}
      >
        {groupAction?.type === 'delete' ? (
          <p>删除分组「{groupAction.groupName}」仅移除该分组的成员归属，保留表、连线和其他分组。</p>
        ) : (
          <Input
            aria-label="分组名称"
            value={groupName}
            disabled={isSaving}
            autoFocus
            onChange={(event) => {
              setGroupName(event.target.value);
              setSubmitError(undefined);
            }}
            onPressEnter={() => {
              void handleSubmitGroup();
            }}
          />
        )}
        {submitError ? <Alert type="error" message={submitError} role="alert" /> : null}
      </Modal>
    </div>
  );
}
