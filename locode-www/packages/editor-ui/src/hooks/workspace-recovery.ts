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
  batch?: {
    confirmedFileIds: readonly string[];
    expectedLocalRevisions?: WorkspaceSyncRecoveryOptions['expectedLocalRevisions'];
    assertSafe(fileIds: string[]): void;
  };
}): Promise<boolean> {
  const { vfs, projectId, fileId, resolution, editor } = options;
  if (!vfs.inspectSyncRecovery || !vfs.resolveFileConflict) {
    throw new Error('当前工作区不支持安全恢复，请更新编辑器后重试');
  }
  options.assertScope();
  const preview = await vfs.inspectSyncRecovery(projectId, fileId);
  options.assertScope();
  if (resolution === 'accept-deletion') {
    if (!preview.deletion?.allowed || preview.unknownOperationIds.length)
      throw Object.assign(
        new Error(
          preview.unknownOperationIds.length
            ? '有提交结果尚未确认，请先重试同步核对原请求结果'
            : (preview.deletion?.reason ?? '尚未核实远端删除状态，请刷新比较后处理'),
        ),
        {
          code: 'WORKSPACE_BATCH_SKIPPED',
        },
      );
  }
  if (options.batch && resolution === 'accept-remote') {
    const canonicalRemoteId = (id: string) =>
      preview.conflicts.find((conflict) => conflict.fileId === id && conflict.remoteFileId)
        ?.remoteFileId ?? id;
    for (const id of preview.affectedFileIds) {
      if (preview.remoteRevisions?.[canonicalRemoteId(id)]?.exists !== false) continue;
      // React sidecars live inside the owner's remote bundle, not as independent remote nodes.
      const member = id === fileId ? preview : await vfs.inspectSyncRecovery(projectId, id);
      options.assertScope();
      const owner = member.ownerFileId;
      if (
        owner &&
        owner !== id &&
        preview.affectedFileIds.includes(owner) &&
        preview.remoteRevisions?.[canonicalRemoteId(owner)]?.exists === true
      )
        continue;
      throw Object.assign(new Error(`远端草稿不存在（${id}），已保留本地内容，请单独核对`), {
        code: 'WORKSPACE_BATCH_SKIPPED',
      });
    }
  }
  const checkBatch = () => {
    if (resolution === 'accept-deletion') {
      options.assertSafe?.(preview.affectedFileIds);
      if (preview.affectedFileIds.some((id) => editor.sessions?.getSession(id)?.dirty))
        throw Object.assign(new Error('文件有未保存修改，请完成或撤销修改后再清理'), {
          code: 'WORKSPACE_BATCH_SKIPPED',
        });
    }
    if (!options.batch) return;
    if (preview.unknownOperationIds.length)
      throw Object.assign(new Error('有提交结果尚未确认，请先重试同步核对原请求结果'), {
        code: 'WORKSPACE_BATCH_SKIPPED',
      });
    if (preview.affectedFileIds.some((id) => !options.batch!.confirmedFileIds.includes(id)))
      throw Object.assign(new Error('涉及未勾选的关联文件，请单独比较处理'), {
        code: 'WORKSPACE_BATCH_SKIPPED',
      });
    if (preview.affectedFileIds.some((id) => editor.sessions?.getSession(id)?.dirty))
      throw Object.assign(new Error('文件有未保存修改，请单独比较处理'), {
        code: 'WORKSPACE_BATCH_SKIPPED',
      });
    if (
      options.batch.expectedLocalRevisions &&
      preview.affectedFileIds.some(
        (id) => preview.expectedLocalRevisions[id] !== options.batch!.expectedLocalRevisions![id],
      )
    )
      throw Object.assign(new Error('文件版本已变化，请刷新比较后处理'), {
        code: 'WORKSPACE_BATCH_SKIPPED',
      });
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
              revision: session.revision,
              content: session.workingContent,
              dirty: session.dirty,
            }
          : undefined,
      ];
    }),
  );
  const localContents: Record<string, FileContent> = {};
  for (const [id, capture] of captures) {
    if (capture?.dirty) localContents[id] = structuredClone(capture.content);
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
      ? '保留本地并同步到后台'
      : resolution === 'accept-deletion'
        ? '清理已从远端目录移除的本地残留记录（不删除后台数据库）'
        : '接受远端并更新编辑器';
  if (
    !options.batch &&
    !(await options.confirm(
      `${choice}？将先保存现有本地内容、元数据、远端内容及可用基线；没有本地正文的文件仅备份已有信息。\n涉及文件：${affectedNames.join('、')}`,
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
        current?.revision !== capture?.revision ||
        current?.dirty !== capture?.dirty
      ) {
        throw new Error('处理期间文件又有修改，已保留新内容，请重新比较并选择');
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
      const current = editor.sessions?.getSession(id);
      // The background pull may already have refreshed a clean tab. Never replace newer editing.
      if (
        current &&
        (current !== capture?.session ||
          (current.dirty && (current.revision !== capture?.revision || !capture?.dirty)))
      ) {
        throw new Error('同步已处理，期间的新编辑仍已保留，请检查后保存');
      }
      const sessionRevision = current?.revision;
      const sessionDirty = current?.dirty;
      const node = await vfs.getNode(projectId, id);
      options.assertScope();
      if (editor.sessions?.getSession(id) !== current)
        throw new Error('文件已重新打开，已保留当前会话，请重新检查恢复结果');
      if (current) {
        const result = (await editor.commands.execute(node ? 'tab.reloadFromVfs' : 'tab.close', {
          fileId: id,
          source: 'external',
          force: true,
          expectedSessionRevision: sessionRevision,
          expectedSessionDirty: sessionDirty,
        })) as { reloaded?: boolean; reason?: string } | undefined;
        if (result?.reason === 'session-changed')
          throw new Error('同步已处理，期间的新编辑仍已保留，请检查后保存');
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
  options: Omit<Parameters<typeof recoverWorkspaceFile>[0], 'fileId' | 'localContent' | 'batch'> & {
    fileIds: readonly string[];
    assertSafe(fileIds: string[]): void;
  },
): Promise<WorkspaceRecoveryBatchResult> {
  const result: WorkspaceRecoveryBatchResult = { resolvedFileIds: [], skipped: [], failed: [] };
  if (!options.vfs.inspectSyncRecovery) throw new Error('当前工作区不支持安全恢复');
  const previews = new Map<string, WorkspaceSyncRecoveryPreview>();
  const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));
  for (const fileId of new Set(options.fileIds)) {
    options.assertScope();
    try {
      const preview = await options.vfs.inspectSyncRecovery(options.projectId, fileId);
      options.assertScope();
      previews.set(fileId, preview);
    } catch (error) {
      options.assertScope();
      result.skipped.push({ fileId, reason: describe(error) });
    }
  }
  const affectedIds = [...new Set([...previews.values()].flatMap((item) => item.affectedFileIds))];
  if (!affectedIds.length) return result;
  const sessions = new Map(
    affectedIds.map((id) => {
      const session = options.editor.sessions?.getSession(id);
      return [id, { session, revision: session?.revision, dirty: session?.dirty }];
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
      ? '保留本地并同步'
      : options.resolution === 'accept-deletion'
        ? '清理所选已从远端目录移除的本地残留记录（不删除后台数据库）'
        : '采用远端草稿';
  if (
    !(await options.confirm(
      `${choice}？涉及以下 ${names.length} 个文件（含同一事务的关联文件）：\n${names.join('、')}\n将备份已有内容和元数据。正在编辑、生成、保存、版本变化或提交结果未知的文件会跳过，并显示原因；不会自动发布。`,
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
        current?.revision !== captured?.revision ||
        current?.dirty !== captured?.dirty
      )
        throw Object.assign(new Error('确认后编辑器内容已变化，请重新比较'), {
          code: 'WORKSPACE_BATCH_SKIPPED',
        });
    }
  };
  for (const [fileId, preview] of previews) {
    if (handled.has(fileId)) continue;
    try {
      await recoverWorkspaceFile({
        ...options,
        fileId,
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
      (skipped ? result.skipped : result.failed).push({ fileId, reason: describe(error) });
      // An applied recovery may still await remote confirmation; never replay its scope.
      if (error && typeof error === 'object' && 'applied' in error && error.applied === true)
        for (const id of preview.affectedFileIds) handled.add(id);
    }
  }
  result.resolvedFileIds = [...new Set(result.resolvedFileIds)];
  return result;
}
