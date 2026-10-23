import { createDisplayError } from '@shenbi/i18n/core';
import { previewText } from './frontend-i18n';
import type {
  FileContent,
  VirtualFileSystemAdapter,
  WorkspaceSyncRecoveryPreview,
} from '@shenbi/editor-core';
import {
  collectReactPageRecoveryProject,
  getReactPageRecoveryNodes,
} from '../../locode-shell/src/locode/workspace-react-recovery';

export type ComparisonVfs = VirtualFileSystemAdapter & {
  readRemoteFile?(
    projectId: string,
    fileId: string,
    options?: {
      expectedNodeRevision?: string;
      expectedContentRevision?: string;
      includeProject?: boolean;
    },
  ): Promise<FileContent>;
};

/** Bytes of the UTF-8 text shown in recovery and written by its JSON download. */
export function recoveryContentByteSize(content: FileContent): number {
  return new TextEncoder().encode(
    typeof content === 'string' ? content : JSON.stringify(content, null, 2),
  ).byteLength;
}

interface LocalRecoveryOptions {
  vfs: ComparisonVfs;
  projectId: string;
  fileId: string;
  getWorkingContent(fileId: string): FileContent | undefined;
  preview?: WorkspaceSyncRecoveryPreview;
  allowUnavailableVersions?: boolean;
  assertScope(): void;
}

/** Local availability is independent of remote inspection and always includes current buffers. */
export async function readWorkspaceRecoveryLocalVersion(options: LocalRecoveryOptions) {
  const { vfs, projectId, fileId, assertScope } = options;
  const checked = async <T>(promise: Promise<T>) => {
    const result = await promise;
    assertScope();
    return result;
  };
  assertScope();
  if (!vfs.inspectSyncRecovery)
    throw createDisplayError(() =>
      previewText('thisWorkspaceDoesNotSupportSafeVersionComparisonUpdateTheEditor'),
    );
  const preview =
    options.preview ??
    (await checked(vfs.inspectSyncRecovery(projectId, fileId, { localOnly: true })));
  const localId = preview.ownerFileId ?? fileId;
  const node = await checked(vfs.getNode(projectId, localId));
  let localWorking = false;
  let local: FileContent | undefined;
  let localReason = preview.localVersion?.reason;
  try {
    const nodes = node?.fileType === 'react-page' ? await checked(vfs.listTree(projectId)) : [];
    const bundle = node?.fileType === 'react-page' ? getReactPageRecoveryNodes(nodes, node) : [];
    const working = options.getWorkingContent(localId);
    localWorking = working !== undefined;
    if (node?.fileType === 'react-page') {
      const contents: Record<string, FileContent> = { ...preview.localContents };
      for (const member of bundle) {
        const memberWorking = options.getWorkingContent(member.id);
        if (memberWorking !== undefined) {
          contents[member.id] = structuredClone(memberWorking);
          localWorking = true;
        }
      }
      local = localWorking
        ? { ...collectReactPageRecoveryProject({ nodes, owner: node, contents }) }
        : preview.localContent === undefined
          ? undefined
          : structuredClone(preview.localContent);
    } else
      local =
        working !== undefined
          ? structuredClone(working)
          : preview.localContent === undefined
            ? undefined
            : structuredClone(preview.localContent);
  } catch (cause) {
    assertScope();
    if (!options.allowUnavailableVersions) throw cause;
    local = undefined;
    localReason = String(cause instanceof Error ? cause.message : cause);
  }
  assertScope();
  return {
    local,
    node,
    preview,
    localVersion: {
      ...preview.localVersion,
      available: local !== undefined,
      updatedAt: !localWorking ? (preview.localVersion?.updatedAt ?? node?.updatedAt) : undefined,
      byteSize: local === undefined ? undefined : recoveryContentByteSize(local),
      working: localWorking,
      reason:
        local === undefined
          ? (localReason ?? previewText('localContentUnavailableForRecovery'))
          : undefined,
    },
  };
}

/** Both MCP and the recovery panel reuse the canonical, version-bound inspection contents. */
export async function readWorkspaceConflictComparison(options: LocalRecoveryOptions) {
  const { vfs, projectId, fileId, assertScope } = options;
  assertScope();
  if (!vfs.inspectSyncRecovery)
    throw createDisplayError(() =>
      previewText('thisWorkspaceDoesNotSupportSafeVersionComparisonUpdateTheEditor'),
    );
  const preview = options.preview ?? (await vfs.inspectSyncRecovery(projectId, fileId));
  assertScope();
  const local = await readWorkspaceRecoveryLocalVersion({ ...options, preview });
  const localId = preview.ownerFileId ?? fileId;
  const remoteId =
    preview.conflicts.find((item) => item.fileId === localId && item.remoteFileId)?.remoteFileId ??
    localId;
  const expected = preview.remoteRevisions?.[remoteId];
  const remote =
    preview.remoteContent === undefined ? undefined : structuredClone(preview.remoteContent);
  const remoteReason =
    preview.remoteVersion?.reason ??
    (expected?.exists === false ? previewText('remoteDraftAbsent') : undefined);
  if (expected?.exists !== false && remote === undefined && !options.allowUnavailableVersions)
    throw createDisplayError(() => remoteReason ?? previewText('recoveryAvailabilityUnknown'));
  const affected = await Promise.all(
    preview.affectedFileIds.map(
      async (id) => preview.fileNames?.[id] ?? (await vfs.getNode(projectId, id))?.name ?? id,
    ),
  );
  assertScope();
  return {
    ...local,
    remote,
    preview,
    affected,
    unknownCount: preview.unknownOperationIds.length,
    remoteRevisions: preview.remoteRevisions,
    deletion: preview.deletion,
    restore: preview.restore,
    remoteVersion: {
      ...preview.remoteVersion,
      available: remote !== undefined,
      byteSize: remote === undefined ? undefined : recoveryContentByteSize(remote),
      reason: remote === undefined ? remoteReason : undefined,
    },
  };
}
