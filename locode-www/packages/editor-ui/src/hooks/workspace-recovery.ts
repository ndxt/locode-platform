import type {
  DocumentSession,
  FileContent,
  VirtualFileSystemAdapter,
  WorkspaceSyncRecoveryOptions,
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
  resolution: 'keep-local' | 'accept-remote';
  editor: RecoveryEditor;
  assertScope(): void;
  confirm(message: string): Promise<boolean>;
  localContent?: FileContent | ((content: FileContent) => FileContent) | undefined;
  expectedRemoteRevisions?: WorkspaceSyncRecoveryOptions['expectedRemoteRevisions'];
  batch?: { confirmedFileIds: readonly string[]; assertSafe(fileIds: string[]): void };
}): Promise<boolean> {
  const { vfs, projectId, fileId, resolution, editor } = options;
  if (!vfs.inspectSyncRecovery || !vfs.resolveFileConflict) {
    throw new Error('当前工作区不支持安全恢复，请更新编辑器后重试');
  }
  options.assertScope();
  const preview = await vfs.inspectSyncRecovery(projectId, fileId);
  options.assertScope();
  const checkBatch = () => {
    if (!options.batch) return;
    if (preview.affectedFileIds.some((id) => !options.batch!.confirmedFileIds.includes(id)))
      throw Object.assign(new Error('涉及未勾选的关联文件，请单独比较处理'), {
        code: 'WORKSPACE_BATCH_SKIPPED',
      });
    if (preview.affectedFileIds.some((id) => editor.sessions?.getSession(id)?.dirty))
      throw Object.assign(new Error('文件有未保存修改，请单独比较处理'), {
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
    preview.affectedFileIds.map(async (id) => (await vfs.getNode(projectId, id))?.name ?? id),
  );
  options.assertScope();
  const choice = resolution === 'keep-local' ? '保留本地并同步到后台' : '接受远端并更新编辑器';
  if (
    !options.batch &&
    !(await options.confirm(
      `${choice}？将先保存两版恢复副本。\n涉及文件：${affectedNames.join('、')}`,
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
}
