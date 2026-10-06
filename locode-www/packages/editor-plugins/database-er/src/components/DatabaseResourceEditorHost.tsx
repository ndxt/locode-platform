import { erText, useErLocale } from '../i18n';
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
    // The application mounts this host with its workspace dialogs.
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
  useErLocale();
  const [request, setRequest] = useState<PendingResourceEditorRequest | null>(pendingRequest);
  const [preparedEditor, setPreparedEditor] = useState<{
    request: PendingResourceEditorRequest;
    state: ResourceEditorState;
  } | null>(null);
  const editorState = preparedEditor?.request === request ? preparedEditor.state : null;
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
      requestRef.current = null;
      if (mountedHostCount === 0) {
        pendingRequest?.resolve({ saved: false });
        pendingRequest = null;
      }
    };
  }, []);

  const finish = useCallback(
    (target: PendingResourceEditorRequest, result: DatabaseResourceEditorResult) => {
      if (pendingRequest === target) {
        pendingRequest = null;
      }
      if (requestRef.current === target) {
        requestRef.current = null;
        setRequest(null);
        setPreparedEditor(null);
      }
      target.resolve(result);
    },
    [],
  );

  // Prepare the modal state for each new request. Edit mode fetches the
  // resource detail first; create mode opens immediately.
  useEffect(() => {
    if (!request || pendingRequest !== request) {
      setPreparedEditor(null);
      return undefined;
    }

    const { payload, context } = request;

    if (payload.mode === 'create') {
      setPreparedEditor({
        request,
        state: {
          mode: 'create',
          ...(payload.initialName ? { initialName: payload.initialName } : {}),
        },
      });
      return undefined;
    }

    const resourceId = payload.resourceId?.trim();
    if (!resourceId) {
      context.notifications?.warning?.(erText('ui.databaseResourceIDIsMissingCannotOpenTheEditor'));
      finish(request, { saved: false });
      return undefined;
    }

    let canceled = false;
    void (async () => {
      try {
        const detail = (await context.commands?.execute?.('locode.database.getResourceDetail', {
          resourceId,
        })) as DatabaseResourceDetail | undefined;
        if (canceled || requestRef.current !== request || pendingRequest !== request) {
          return;
        }
        if (!detail) {
          context.notifications?.warning?.(erText('ui.failedToLoadDatabaseResourceDetails'));
          finish(request, { saved: false });
          return;
        }
        setPreparedEditor({ request, state: { mode: 'edit', resourceId, detail } });
      } catch (error) {
        if (canceled || requestRef.current !== request || pendingRequest !== request) {
          return;
        }
        context.notifications?.error?.(
          error instanceof Error && error.message
            ? error.message
            : erText('ui.failedToLoadDatabaseResourceDetails'),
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
      if (!current || current !== request || pendingRequest !== current) {
        return;
      }
      await current?.context.commands?.execute?.('locode.database.testResourceConnection', input);
    },
    [request],
  );

  const handleSubmit = useCallback(
    async (input: DatabaseResourceCreateInput) => {
      const current = requestRef.current;
      if (!current || current !== request || pendingRequest !== current || !editorState) {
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
          if (requestRef.current !== current || pendingRequest !== current) {
            return;
          }
          if (!created) {
            context.notifications?.error?.(erText('ui.failedToCreateTheDatabaseResource'));
            return;
          }

          context.notifications?.success?.(
            erText('ui.databaseResourceCreated', { value1: created.serviceName }),
          );

          // Open the freshly created database so the ER canvas has content.
          try {
            const draft = (await execute('locode.database.openResourceDraft', {
              resource: created,
              openTab: true,
            })) as DatabaseResourceDraftOpenResult | undefined;
            if (requestRef.current !== current || pendingRequest !== current) {
              return;
            }
            if (draft) {
              const warning = applyResourceDraftResultToStore(draft, {
                debugSourcePrefix: 'resourceEditor.openResourceDraft',
              });
              if (warning) {
                context.notifications?.warning?.(warning);
              }
            } else {
              context.notifications?.warning?.(
                erText('ui.noInternalDraftWasFoundForThisDatabaseResource'),
              );
            }
          } catch (error) {
            if (requestRef.current !== current || pendingRequest !== current) {
              return;
            }
            context.notifications?.warning?.(
              error instanceof Error && error.message
                ? erText('ui.failedToOpenDatabaseResource', { value1: error.message })
                : erText('ui.failedToOpenTheDatabaseResource'),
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
          if (requestRef.current !== current || pendingRequest !== current) {
            return;
          }
          context.notifications?.error?.(
            error instanceof Error && error.message
              ? error.message
              : erText('ui.failedToCreateTheDatabaseResource'),
          );
        }
        return;
      }

      try {
        const updatedResource = (await execute('locode.database.updateResource', {
          serviceId: editorState.resourceId,
          ...input,
        })) as DatabaseResourceSummary | undefined;

        if (requestRef.current !== current || pendingRequest !== current) {
          return;
        }

        if (!updatedResource) {
          context.notifications?.error?.(erText('ui.failedToUpdateTheDatabaseResource'));
          return;
        }

        // Refresh the active resource's draft and its diff scan after the update.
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
            isActive: () => requestRef.current === current && pendingRequest === current,
            resource: {
              ...editorState.detail,
              ...updatedResource,
            },
            debugSourcePrefix: 'resourceEditor.refreshDraft',
            onWarning: (message) => context.notifications?.warning?.(message),
          });
          if (requestRef.current !== current || pendingRequest !== current) {
            return;
          }
        }

        context.notifications?.success?.(
          erText('ui.databaseResourceUpdated', { value1: updatedResource.serviceName }),
        );
        finish(current, { saved: true, resource: updatedResource });
      } catch (error) {
        if (
          requestRef.current !== current ||
          pendingRequest !== current ||
          !(error instanceof Error)
        ) {
          return;
        }
        context.notifications?.error?.(
          error.message || erText('ui.failedToUpdateTheDatabaseResource'),
        );
      }
    },
    [request, editorState, finish],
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
