import { erText, useErLocale, erMessage, useErMessageState, ErDisplayError } from '../i18n';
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
import { workingDesignContent } from '../design-document-save';
import { rememberDatabaseDocumentEcho, useDatabaseErStore } from '../store';
import type { DatabaseERDocument } from '../types';
import '../styles/er.css';

export interface DatabaseGroupPanelProps {
  context: SidebarTabRenderContext;
}

type GroupAction =
  | { type: 'create' }
  | { type: 'rename' | 'delete'; groupId: string; groupName: string };

export function DatabaseGroupPanel({ context }: DatabaseGroupPanelProps) {
  useErLocale();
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
  const [submitError, setSubmitError] = useErMessageState();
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
      throw new ErDisplayError(erMessage('ui.savingGroupsIsUnavailableInThisEnvironment'));
    }
    if (nextDocument.protectionScope) {
      assertWorkspaceWritable(nextDocument.protectionScope, fileId);
    }
    const schema = workingDesignContent(nextDocument);
    const rollbackEcho = rememberDatabaseDocumentEcho(fileId, schema, workingDesignContent(source));
    try {
      const result = (await commandAccess.execute('tab.syncState', {
        fileId,
        schema,
        isDirty: true,
      })) as { synced?: boolean } | undefined;
      if (result?.synced === false) {
        throw new ErDisplayError(erMessage('ui.theDesignFileIsClosedTheGroupCannotBeSaved'));
      }
    } catch (error) {
      rollbackEcho();
      throw error;
    }
    if (currentFileRef.current !== fileId) return false;
    if (useDatabaseErStore.getState().documentsByFileId[fileId] !== source) {
      throw new ErDisplayError(
        erMessage('ui.theFileContentChangedVerifyItBeforeRetryingGroupChanges'),
      );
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
      setSubmitError(erMessage('ui.enterAGroupName'));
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
        setSubmitError(
          error instanceof ErDisplayError
            ? error.displayMessage
            : error instanceof Error
              ? error.message
              : erMessage('ui.failedToSaveTheGroupPleaseRetry'),
        );
      }
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  if (!hasFileId) {
    return <div className="database-group-panel__empty">{erText('ui.noDatabaseFileIsActive')}</div>;
  }

  if (!document) {
    return <div className="database-group-panel__empty">{erText('ui.loadingDatabaseGroups')}</div>;
  }

  return (
    <div className="database-group-panel">
      <div className="database-group-panel__section">
        <div className="database-group-panel__section-header">
          <div className="database-group-panel__section-title">
            <FolderTree size={14} />
            <span>{erText('ui.logicalGroups')}</span>
          </div>
          <button
            type="button"
            className="database-group-panel__icon-button"
            title={erText('ui.addGroup')}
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
            title={erText('ui.showAllTablesAndConnectionsInTheDesignFileIncludingOtherGroups')}
            onClick={() => {
              setSelectedGroup(fileId, ALL_DATABASE_GROUP_ID);
            }}
          >
            <span>{erText('ui.allTables')}</span>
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
                  title={erText('ui.renameGroup')}
                  aria-label={erText('ui.renameGroup2', { value1: group.name })}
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
                  title={erText('ui.deleteGroup')}
                  aria-label={erText('ui.deleteGroup2', { value1: group.name })}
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
            ? erText('ui.addGroup')
            : groupAction?.type === 'rename'
              ? erText('ui.renameGroup')
              : erText('ui.deleteGroup')
        }
        open={Boolean(groupAction)}
        okText={groupAction?.type === 'delete' ? erText('ui.delete') : erText('ui.confirm2')}
        cancelText={erText('ui.cancel')}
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
          <p>
            {erText('ui.deleteGroup3')}
            {groupAction.groupName}
            {erText('ui.onlyGroupMembershipIsRemovedTablesConnectionsAndOtherGroupsArePreserved')}
          </p>
        ) : (
          <Input
            aria-label={erText('ui.groupName')}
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
