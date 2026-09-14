import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import {
  applyResourceDraftResultToStore,
  refreshLocodeResourceDraftAfterResourceUpdate,
} from '../apply-resource-draft-result';
import { DatabaseResourceCreateModal } from '../panels/DatabaseResourceCreateModal';
import { useDatabaseErStore } from '../store';
import type {
  DatabaseResourceCreateInput,
  DatabaseResourceDetail,
  DatabaseResourceDraftOpenResult,
  DatabaseResourceSummary,
} from '../types';

export const OPEN_RESOURCE_EDITOR_COMMAND_ID = 'locode.database.openResourceEditor';

export interface OpenDatabaseResourceEditorPayload {
  mode: 'create' | 'edit';
  resourceId?: string;
  initialName?: string;
}

export interface DatabaseResourceEditorResult {
  saved: boolean;
  resource?: DatabaseResourceSummary;
}

interface PendingResourceEditorRequest {
  payload: OpenDatabaseResourceEditorPayload;
  context: PluginContext;
  resolve: (result: DatabaseResourceEditorResult) => void;
}

type ResourceEditorState =
  | { mode: 'create'; initialName?: string }
  | { mode: 'edit'; resourceId: string; detail: DatabaseResourceDetail };

let pendingRequest: PendingResourceEditorRequest | null = null;
const listeners = new Set<() => void>();
let mountedHostCount = 0;

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function normalizePayload(payload: unknown): OpenDatabaseResourceEditorPayload | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }
  const candidate = payload as Record<string, unknown>;
  const mode = candidate.mode;
  if (mode !== 'create' && mode !== 'edit') {
    return null;
  }
  return {
    mode,
    ...(typeof candidate.resourceId === 'string' ? { resourceId: candidate.resourceId } : {}),
    ...(typeof candidate.initialName === 'string' ? { initialName: candidate.initialName } : {}),
  };
}

/**
 * Entry point behind the `locode.database.openResourceEditor` plugin command.
 * Queues a modal request for the mounted {@link DatabaseResourceEditorHost}
 * and resolves when the modal closes (submitted or cancelled).
 */
export function requestDatabaseResourceEditor(
  context: PluginContext,
  payload: unknown,
): Promise<DatabaseResourceEditorResult> {
  const normalized = normalizePayload(payload);
  if (!normalized) {
    return Promise.resolve({ saved: false });
  }
  if (mountedHostCount === 0) {
    // No host component is mounted (e.g. the plugin panel was never
    // rendered), so there is nowhere to show the modal. Resolve instead of
    // hanging the caller forever.
    return Promise.resolve({ saved: false });
  }
  // Only one editor session at a time: a new request supersedes the
  // previous one, which is resolved as cancelled.
  pendingRequest?.resolve({ saved: false });
  return new Promise<DatabaseResourceEditorResult>((resolve) => {
    pendingRequest = { payload: normalized, context, resolve };
    notifyListeners();
  });
}

/** Test helper: resolves and clears any queued request. */
export function resetDatabaseResourceEditorStateForTests() {
  pendingRequest?.resolve({ saved: false });
  pendingRequest = null;
}

export function DatabaseResourceEditorHost() {
  const [request, setRequest] = useState<PendingResourceEditorRequest | null>(pendingRequest);
  const [editorState, setEditorState] = useState<ResourceEditorState | null>(null);
  const requestRef = useRef<PendingResourceEditorRequest | null>(request);
  requestRef.current = request;

  useEffect(() => {
    mountedHostCount += 1;
    const listener = () => {
      setRequest(pendingRequest);
    };
    listeners.add(listener);
    setRequest(pendingRequest);
    return () => {
      mountedHostCount -= 1;
      listeners.delete(listener);
    };
  }, []);

  const finish = useCallback((target: PendingResourceEditorRequest, result: DatabaseResourceEditorResult) => {
    if (pendingRequest === target) {
      pendingRequest = null;
    }
    if (requestRef.current === target) {
      requestRef.current = null;
      setRequest(null);
      setEditorState(null);
    }
    target.resolve(result);
  }, []);

  // Prepare the modal state for each new request. Edit mode fetches the
  // resource detail first; create mode opens immediately.
  useEffect(() => {
    if (!request) {
      setEditorState(null);
      return undefined;
    }

    const { payload, context } = request;

    if (payload.mode === 'create') {
      setEditorState({
        mode: 'create',
        ...(payload.initialName ? { initialName: payload.initialName } : {}),
      });
      return undefined;
    }

    const resourceId = payload.resourceId?.trim();
    if (!resourceId) {
      context.notifications?.warning?.('缺少数据库资源 ID，无法打开编辑器。');
      finish(request, { saved: false });
      return undefined;
    }

    let canceled = false;
    void (async () => {
      try {
        const detail = (await context.commands?.execute?.('locode.database.getResourceDetail', {
          resourceId,
        })) as DatabaseResourceDetail | undefined;
        if (canceled || requestRef.current !== request) {
          return;
        }
        if (!detail) {
          context.notifications?.warning?.('数据库资源详情读取失败。');
          finish(request, { saved: false });
          return;
        }
        setEditorState({ mode: 'edit', resourceId, detail });
      } catch (error) {
        if (canceled || requestRef.current !== request) {
          return;
        }
        context.notifications?.error?.(
          error instanceof Error && error.message ? error.message : '数据库资源详情读取失败。',
        );
        finish(request, { saved: false });
      }
    })();

    return () => {
      canceled = true;
    };
  }, [finish, request]);

  const handleTestConnection = useCallback(
    async (input: DatabaseResourceCreateInput) => {
      const current = requestRef.current;
      await current?.context.commands?.execute?.(
        'locode.database.testResourceConnection',
        input,
      );
    },
    [],
  );

  const handleSubmit = useCallback(
    async (input: DatabaseResourceCreateInput) => {
      const current = requestRef.current;
      if (!current || !editorState) {
        return;
      }
      const { context } = current;
      const execute = context.commands?.execute?.bind(context.commands);
      if (!execute) {
        finish(current, { saved: false });
        return;
      }

      if (editorState.mode === 'create') {
        try {
          const created = (await execute('locode.database.createResource', input)) as
            | DatabaseResourceSummary
            | undefined;
          if (!created) {
            context.notifications?.error?.('数据库资源创建失败。');
            return;
          }

          context.notifications?.success?.(`已创建数据库资源「${created.serviceName}」。`);

          // Open the freshly created database so the ER canvas has content.
          try {
            const draft = (await execute('locode.database.openResourceDraft', {
              resource: created,
              openTab: true,
            })) as DatabaseResourceDraftOpenResult | undefined;
            if (draft) {
              const warning = applyResourceDraftResultToStore(draft, {
                debugSourcePrefix: 'resourceEditor.openResourceDraft',
              });
              if (warning) {
                context.notifications?.warning?.(warning);
              }
            } else {
              context.notifications?.warning?.('未找到数据库资源对应的内部草稿。');
            }
          } catch (error) {
            context.notifications?.warning?.(
              error instanceof Error && error.message
                ? `数据库资源打开失败：${error.message}`
                : '数据库资源打开失败。',
            );
          }

          // Best-effort file-tree refresh so the new table-design document
          // shows up in the workspace tree. `fs.refreshTree` is provided by
          // editor-core; tolerate shells where it is unavailable.
          try {
            await execute('fs.refreshTree');
          } catch {
            // ignore: refresh is best-effort only
          }

          finish(current, { saved: true, resource: created });
        } catch (error) {
          context.notifications?.error?.(
            error instanceof Error && error.message ? error.message : '数据库资源创建失败。',
          );
        }
        return;
      }

      try {
        const updatedResource = (await execute('locode.database.updateResource', {
          serviceId: editorState.resourceId,
          ...input,
        })) as DatabaseResourceSummary | undefined;

        if (!updatedResource) {
          context.notifications?.error?.('数据库资源更新失败。');
          return;
        }

        // If the edited resource's draft is the active database, refresh it
        // exactly like the sidebar flow did (draft re-open + forced diff scan).
        const storeState = useDatabaseErStore.getState();
        const activeDatabaseId = storeState.activeDatabaseId;
        const draftFileId = Object.entries(storeState.documentsByFileId).find(
          ([, document]) => document.locodeResource?.serviceId === editorState.resourceId,
        )?.[0];
        const shouldRefreshDraft = Boolean(
          activeDatabaseId &&
            (draftFileId === activeDatabaseId ||
              activeDatabaseId === editorState.resourceId ||
              activeDatabaseId.endsWith(`_${editorState.resourceId}`)),
        );

        if (shouldRefreshDraft) {
          await refreshLocodeResourceDraftAfterResourceUpdate({
            execute,
            resource: {
              ...editorState.detail,
              ...updatedResource,
            },
            debugSourcePrefix: 'resourceEditor.refreshDraft',
            onWarning: (message) => context.notifications?.warning?.(message),
          });
        }

        context.notifications?.success?.(`已更新数据库资源「${updatedResource.serviceName}」。`);
        finish(current, { saved: true, resource: updatedResource });
      } catch (error) {
        if (!(error instanceof Error)) {
          return;
        }
        context.notifications?.error?.(error.message || '数据库资源更新失败。');
      }
    },
    [editorState, finish],
  );

  if (!request || !editorState) {
    return null;
  }

  return (
    <DatabaseResourceCreateModal
      open
      mode={editorState.mode}
      {...(editorState.mode === 'edit'
        ? { initialResource: editorState.detail }
        : editorState.initialName
          ? { initialResource: { serviceName: editorState.initialName } }
          : {})}
      onCancel={() => {
        finish(request, { saved: false });
      }}
      onTestConnection={handleTestConnection}
      onSubmit={handleSubmit}
    />
  );
}
