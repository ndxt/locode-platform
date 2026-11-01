import { i18n, createDisplayError } from '@shenbi/i18n/core';
import { sameFileContent } from '@shenbi/editor-core';
import type {
  DocumentSession,
  FileContent,
  VirtualFileSystemAdapter,
  WorkspaceSyncRecoveryOptions,
  WorkspaceSyncRecoveryPreview,
} from '@shenbi/editor-core';

export interface RecoveryEditor {
  sessions?:
    | {
        getSession(fileId: string): Readonly<DocumentSession> | undefined;
        getDirtyFileIds?(): string[];
        subscribe?(listener: () => void): () => void;
        setMutationGuard?(guard?: (fileId: string) => void): void;
      }
    | undefined;
  commands: { execute(command: string, payload?: unknown): Promise<unknown> };
}

/** Capture working copies without saving them to the remote outbox first. */
export async function recoverWorkspaceFile(options: {
  vfs: {
    getNode: VirtualFileSystemAdapter['getNode'];
    readFile: VirtualFileSystemAdapter['readFile'];
    inspectSyncRecovery?: VirtualFileSystemAdapter['inspectSyncRecovery'];
    inspectSyncRecoveries?: VirtualFileSystemAdapter['inspectSyncRecoveries'];
    resolveFileConflict?: VirtualFileSystemAdapter['resolveFileConflict'];
  };
  projectId: string;
  fileId: string;
  resolution: 'keep-local' | 'accept-remote' | 'accept-deletion';
  editor: RecoveryEditor;
  assertScope(): void;
  assertSafe?(fileIds: string[]): void;
  /** Own VFS notifications until the confirmed content has reached every open session. */
  beginRecovery?(fileIds: string[]): () => void;
  confirm(message: string): Promise<boolean>;
  localContent?: FileContent | ((content: FileContent) => FileContent) | undefined;
  expectedRemoteRevisions?: WorkspaceSyncRecoveryOptions['expectedRemoteRevisions'];
  /** The host reuses the user's inspection; the adapter performs the final atomic checks. */
  preview?: WorkspaceSyncRecoveryPreview;
  batch?: {
    confirmedFileIds: readonly string[];
    expectedLocalRevisions?: WorkspaceSyncRecoveryOptions['expectedLocalRevisions'];
    assertSafe(fileIds: string[]): void;
  };
}): Promise<boolean> {
  const { vfs, projectId, fileId, resolution, editor } = options;
  if (!vfs.inspectSyncRecovery || !vfs.resolveFileConflict) {
    throw createDisplayError(() =>
      i18n.t('workspace.recovery.errors.unsupportedUpdate', { ns: 'editorUi' }),
    );
  }
  options.assertScope();
  const preview = options.preview ?? (await vfs.inspectSyncRecovery(projectId, fileId));
  if (preview.fileId !== fileId)
    throw createDisplayError(() => i18n.t('workspaceHost.reopenRecovery', { ns: 'editorUi' }));
  options.assertScope();
  if (resolution === 'accept-deletion') {
    if (!preview.deletion?.allowed || preview.unknownOperationIds.length)
      throw Object.assign(
        createDisplayError(() =>
          preview.unknownOperationIds.length
            ? i18n.t('workspace.recovery.errors.unconfirmed', { ns: 'editorUi' })
            : (preview.deletion?.reason ??
              i18n.t('workspace.recovery.errors.deletionUnverified', { ns: 'editorUi' })),
        ),
        {
          code: 'WORKSPACE_BATCH_SKIPPED',
        },
      );
  }
  if (options.batch && resolution === 'accept-remote') {
    if (preview.restore?.allowed !== true)
      throw Object.assign(
        createDisplayError(
          () =>
            preview.restore?.reason ??
            i18n.t('workspace.recovery.errors.remoteMissing', { ns: 'editorUi', id: fileId }),
        ),
        {
          code: 'WORKSPACE_BATCH_SKIPPED',
        },
      );
  }
  const checkBatch = () => {
    if (resolution === 'accept-deletion') {
      options.assertSafe?.(preview.affectedFileIds);
      if (preview.affectedFileIds.some((id) => editor.sessions?.getSession(id)?.dirty))
        throw Object.assign(
          createDisplayError(() =>
            i18n.t('workspace.recovery.errors.dirtyCleanup', { ns: 'editorUi' }),
          ),
          {
            code: 'WORKSPACE_BATCH_SKIPPED',
          },
        );
    }
    if (!options.batch) return;
    if (preview.unknownOperationIds.length)
      throw Object.assign(
        createDisplayError(() =>
          i18n.t('workspace.recovery.errors.unconfirmed', { ns: 'editorUi' }),
        ),
        {
          code: 'WORKSPACE_BATCH_SKIPPED',
        },
      );
    if (preview.affectedFileIds.some((id) => !options.batch!.confirmedFileIds.includes(id)))
      throw Object.assign(
        createDisplayError(() =>
          i18n.t('workspace.recovery.errors.relatedUnchecked', { ns: 'editorUi' }),
        ),
        {
          code: 'WORKSPACE_BATCH_SKIPPED',
        },
      );
    if (preview.affectedFileIds.some((id) => editor.sessions?.getSession(id)?.dirty))
      throw Object.assign(
        createDisplayError(() =>
          i18n.t('workspace.recovery.errors.dirtyCompare', { ns: 'editorUi' }),
        ),
        {
          code: 'WORKSPACE_BATCH_SKIPPED',
        },
      );
    if (
      options.batch.expectedLocalRevisions &&
      preview.affectedFileIds.some(
        (id) => preview.expectedLocalRevisions[id] !== options.batch!.expectedLocalRevisions![id],
      )
    )
      throw Object.assign(
        createDisplayError(() =>
          i18n.t('workspace.recovery.errors.versionChanged', { ns: 'editorUi' }),
        ),
        {
          code: 'WORKSPACE_BATCH_SKIPPED',
        },
      );
    options.batch.assertSafe(preview.affectedFileIds);
  };
  checkBatch();
  const captures = new Map(
    preview.affectedFileIds.map((id) => {
      const session = editor.sessions?.getSession(id);
      return [
        id,
        session
          ? {
              session,
              content: structuredClone(session.workingContent),
              dirty: session.dirty,
            }
          : undefined,
      ];
    }),
  );
  const localContents: Record<string, FileContent> = {};
  for (const [id, capture] of captures) {
    if (
      capture &&
      (capture.dirty || (!options.batch && id === fileId && resolution === 'keep-local'))
    )
      localContents[id] = structuredClone(capture.content);
  }
  if (typeof options.localContent === 'function') {
    const current = localContents[fileId] ?? (await vfs.readFile(projectId, fileId));
    localContents[fileId] = options.localContent(structuredClone(current));
  } else if (options.localContent !== undefined)
    localContents[fileId] = structuredClone(options.localContent);
  const affectedNames = await Promise.all(
    preview.affectedFileIds.map(
      async (id) => preview.fileNames?.[id] ?? (await vfs.getNode(projectId, id))?.name ?? id,
    ),
  );
  options.assertScope();
  const choice =
    resolution === 'keep-local'
      ? i18n.t('workspace.recovery.keepLocal', { ns: 'editorUi' })
      : resolution === 'accept-deletion'
        ? i18n.t('workspace.recovery.cleanLocal', { ns: 'editorUi' })
        : i18n.t('workspace.recovery.acceptRemote', { ns: 'editorUi' });
  if (
    !options.batch &&
    !(await options.confirm(
      i18n.t('workspace.recovery.confirmSingle', {
        ns: 'editorUi',
        choice,
        names: affectedNames.join(', '),
      }),
    ))
  )
    return false;
  const check = () => {
    options.assertScope();
    checkBatch();
    for (const [id, capture] of captures) {
      const current = editor.sessions?.getSession(id);
      if (
        current !== capture?.session ||
        !sameFileContent(current?.workingContent, capture?.content)
      ) {
        throw createDisplayError(() =>
          i18n.t('workspace.recovery.errors.changedDuringRecovery', { ns: 'editorUi' }),
        );
      }
    }
  };
  check();
  const endRecovery = options.beginRecovery?.(preview.affectedFileIds);
  try {
    let pendingError: unknown;
    try {
      await vfs.resolveFileConflict(projectId, fileId, resolution, {
        expectedLocalRevisions: preview.expectedLocalRevisions,
        localContents,
        ...(options.expectedRemoteRevisions
          ? { expectedRemoteRevisions: options.expectedRemoteRevisions }
          : {}),
        beforeApply: check,
      });
    } catch (error) {
      if (!error || typeof error !== 'object' || !('applied' in error) || error.applied !== true)
        throw error;
      // The recovery transaction committed, but its replacement write still needs syncing.
      // Refresh sessions to the applied content before reporting the actionable blocker.
      pendingError = error;
    }
    options.assertScope();
    for (const [id, capture] of captures) {
      const node = await vfs.getNode(projectId, id);
      const content =
        node && editor.sessions?.getSession(id) ? await vfs.readFile(projectId, id) : undefined;
      options.assertScope();
      const current = editor.sessions?.getSession(id);
      if (current && current !== capture?.session)
        throw createDisplayError(() =>
          i18n.t('workspace.recovery.errors.reopened', { ns: 'editorUi' }),
        );
      if (current) {
        const newEditsRetained = () =>
          pendingError ??
          Object.assign(
            createDisplayError(() =>
              i18n.t('workspace.recovery.errors.newEditsRetained', { ns: 'editorUi' }),
            ),
            { applied: true, code: 'WORKSPACE_RECOVERY_LOCAL_EDIT_RETAINED' },
          );
        // Renderer echoes may change revision/dirty while keeping the same body. A
        // background refresh may also already have adopted the chosen content.
        if (
          !sameFileContent(current.workingContent, capture?.content) &&
          !sameFileContent(current.workingContent, content)
        )
          throw newEditsRetained();
        const result = (await editor.commands.execute(node ? 'tab.reloadFromVfs' : 'tab.close', {
          fileId: id,
          ...(content !== undefined ? { content } : {}),
          source: 'external',
          force: true,
          expectedSessionContent: structuredClone(current.workingContent),
        })) as { reloaded?: boolean; reason?: string } | undefined;
        if (result?.reason === 'session-changed') throw newEditsRetained();
      }
    }
    if (pendingError) throw pendingError;
    return true;
  } finally {
    endRecovery?.();
  }
}

export interface WorkspaceRecoveryBatchResult {
  resolvedFileIds: string[];
  skipped: Array<{ fileId: string; reason: string }>;
  failed: Array<{ fileId: string; reason: string }>;
  cancelled?: boolean;
}

/** Freeze the complete impact before one confirmation; never split an atomic recovery scope. */
export async function recoverWorkspaceFiles(
  options: Omit<
    Parameters<typeof recoverWorkspaceFile>[0],
    'fileId' | 'localContent' | 'batch' | 'preview'
  > & {
    fileIds: readonly string[];
    previews?: readonly WorkspaceSyncRecoveryPreview[];
    assertSafe(fileIds: string[]): void;
  },
): Promise<WorkspaceRecoveryBatchResult> {
  const result: WorkspaceRecoveryBatchResult = { resolvedFileIds: [], skipped: [], failed: [] };
  if (!options.vfs.inspectSyncRecovery)
    throw createDisplayError(() =>
      i18n.t('workspace.recovery.errors.unsupported', { ns: 'editorUi' }),
    );
  const previews = new Map<string, WorkspaceSyncRecoveryPreview>();
  const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));
  const inspected =
    options.previews ??
    (options.vfs.inspectSyncRecoveries
      ? await options.vfs.inspectSyncRecoveries(options.projectId, [...new Set(options.fileIds)])
      : undefined);
  for (const fileId of new Set(options.fileIds)) {
    options.assertScope();
    try {
      const preview =
        inspected?.find((item) => item.fileId === fileId) ??
        (await options.vfs.inspectSyncRecovery(options.projectId, fileId));
      options.assertScope();
      previews.set(fileId, preview);
    } catch (error) {
      options.assertScope();
      result.skipped.push({
        fileId,
        get reason() {
          return describe(error);
        },
      });
    }
  }
  const affectedIds = [...new Set([...previews.values()].flatMap((item) => item.affectedFileIds))];
  if (!affectedIds.length) return result;
  const sessions = new Map(
    affectedIds.map((id) => {
      const session = options.editor.sessions?.getSession(id);
      return [id, { session, content: structuredClone(session?.workingContent) }];
    }),
  );
  const names = await Promise.all(
    affectedIds.map(
      async (id) =>
        [...previews.values()].find((item) => item.fileNames?.[id])?.fileNames?.[id] ??
        (await options.vfs.getNode(options.projectId, id))?.name ??
        id,
    ),
  );
  options.assertScope();
  const choice =
    options.resolution === 'keep-local'
      ? i18n.t('workspace.recovery.keepLocalBatch', { ns: 'editorUi' })
      : options.resolution === 'accept-deletion'
        ? i18n.t('workspace.recovery.cleanLocalBatch', { ns: 'editorUi' })
        : i18n.t('workspace.recovery.acceptRemoteBatch', { ns: 'editorUi' });
  if (
    !(await options.confirm(
      i18n.t('workspace.recovery.confirmBatch', {
        ns: 'editorUi',
        choice,
        count: names.length,
        names: names.join(', '),
      }),
    ))
  )
    return { ...result, cancelled: true };
  options.assertScope();
  const handled = new Set<string>();
  const assertSafe = (ids: string[]) => {
    options.assertSafe(ids);
    for (const id of ids) {
      const captured = sessions.get(id);
      const current = options.editor.sessions?.getSession(id);
      if (
        current !== captured?.session ||
        !sameFileContent(current?.workingContent, captured?.content)
      )
        throw Object.assign(
          createDisplayError(() =>
            i18n.t('workspace.recovery.errors.changedAfterConfirm', { ns: 'editorUi' }),
          ),
          {
            code: 'WORKSPACE_BATCH_SKIPPED',
          },
        );
    }
  };
  for (const [fileId, preview] of previews) {
    if (handled.has(fileId)) continue;
    try {
      await recoverWorkspaceFile({
        ...options,
        fileId,
        preview,
        expectedRemoteRevisions: preview.remoteRevisions,
        batch: {
          confirmedFileIds: preview.affectedFileIds,
          expectedLocalRevisions: preview.expectedLocalRevisions,
          assertSafe,
        },
      });
      for (const id of preview.affectedFileIds) handled.add(id);
      result.resolvedFileIds.push(...preview.affectedFileIds);
    } catch (error) {
      options.assertScope();
      const skipped =
        error &&
        typeof error === 'object' &&
        'code' in error &&
        [
          'WORKSPACE_BATCH_SKIPPED',
          'WORKSPACE_RECOVERY_LOCAL_CHANGED',
          'WORKSPACE_RECOVERY_REMOTE_CHANGED',
        ].includes(String(error.code));
      (skipped ? result.skipped : result.failed).push({
        fileId,
        get reason() {
          return describe(error);
        },
      });
      // An applied recovery may still await remote confirmation; never replay its scope.
      if (error && typeof error === 'object' && 'applied' in error && error.applied === true)
        for (const id of preview.affectedFileIds) handled.add(id);
    }
  }
  result.resolvedFileIds = [...new Set(result.resolvedFileIds)];
  return result;
}
