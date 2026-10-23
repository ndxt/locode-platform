import { createDisplayError } from '@shenbi/i18n/core';
import { previewText } from './frontend-i18n';
import type { FileContent, VirtualFileSystemAdapter } from '@shenbi/editor-core';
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

/** Both MCP and the recovery panel compare the same canonical, version-bound draft. */
export async function readWorkspaceConflictComparison(options: {
  vfs: ComparisonVfs;
  projectId: string;
  fileId: string;
  getWorkingContent(fileId: string): FileContent | undefined;
  getLocalContentAvailability?(fileId: string): boolean | undefined;
  /** Recovery UI keeps either readable version while explaining failures in the other version. */
  allowUnavailableVersions?: boolean;
  assertScope(): void;
}) {
  const { vfs, projectId, fileId, assertScope } = options;
  const checked = async <T>(promise: Promise<T>) => {
    const result = await promise;
    assertScope();
    return result;
  };
  assertScope();
  if (!vfs.inspectSyncRecovery || !vfs.readRemoteFile)
    throw createDisplayError(() =>
      previewText('thisWorkspaceDoesNotSupportSafeVersionComparisonUpdateTheEditor'),
    );
  const preview = await checked(vfs.inspectSyncRecovery(projectId, fileId));
  const localId = preview.ownerFileId ?? fileId;
  const node = await checked(vfs.getNode(projectId, localId));
  let localWorking = false;
  const readLocal = async (id: string) => {
    const working = options.getWorkingContent(id);
    if (working !== undefined) localWorking = true;
    return working === undefined
      ? await checked(vfs.readFile(projectId, id))
      : structuredClone(working);
  };
  let local: FileContent | undefined;
  let localReason = preview.localVersion?.reason;
  try {
    const nodes = node?.fileType === 'react-page' ? await checked(vfs.listTree(projectId)) : [];
    const bundle = node?.fileType === 'react-page' ? getReactPageRecoveryNodes(nodes, node) : [];
    const bundleWorking = bundle.some(
      (member) => options.getWorkingContent(member.id) !== undefined,
    );
    const ownerReadable =
      options.getLocalContentAvailability?.(localId) !== false &&
      (node || options.getLocalContentAvailability?.(localId) === true) &&
      node?.contentCached !== false &&
      !preview.conflicts.some((item) => item.fileId === localId && item.localContentMissing);
    if (
      options.getWorkingContent(localId) !== undefined ||
      (ownerReadable && (preview.localVersion?.available !== false || bundleWorking))
    ) {
      local = await readLocal(localId);
      if (node?.fileType === 'react-page') {
        const contents: Record<string, FileContent> = { [node.id]: local };
        for (const child of bundle) {
          if (child.type === 'file' && child.id !== node.id)
            contents[child.id] = await readLocal(child.id);
        }
        local = { ...collectReactPageRecoveryProject({ nodes, owner: node, contents }) };
      }
    }
  } catch (cause) {
    assertScope();
    if (!options.allowUnavailableVersions) throw cause;
    local = undefined;
    localReason = String(cause instanceof Error ? cause.message : cause);
  }
  const remoteId =
    preview.conflicts.find((item) => item.fileId === localId && item.remoteFileId)?.remoteFileId ??
    localId;
  const expected = preview.remoteRevisions?.[remoteId];
  let remote: FileContent | undefined;
  let remoteReason =
    preview.remoteVersion?.reason ??
    (expected?.exists === false ? previewText('remoteDraftAbsent') : undefined);
  if (
    expected?.exists !== false &&
    preview.remoteVersion?.available === false &&
    !options.allowUnavailableVersions
  )
    throw createDisplayError(() => remoteReason ?? previewText('recoveryAvailabilityUnknown'));
  if (expected?.exists !== false && preview.remoteVersion?.available !== false) {
    try {
      remote = await checked(
        vfs.readRemoteFile(projectId, remoteId, {
          ...(expected?.nodeRevision ? { expectedNodeRevision: expected.nodeRevision } : {}),
          ...(expected?.contentRevision
            ? { expectedContentRevision: expected.contentRevision }
            : {}),
          includeProject: true,
        }),
      );
    } catch (cause) {
      assertScope();
      if (!options.allowUnavailableVersions) throw cause;
      remoteReason = String(cause instanceof Error ? cause.message : cause);
    }
  }
  const affected = await checked(
    Promise.all(
      preview.affectedFileIds.map(
        async (id) => preview.fileNames?.[id] ?? (await vfs.getNode(projectId, id))?.name ?? id,
      ),
    ),
  );
  return {
    local,
    remote,
    node,
    preview,
    affected,
    unknownCount: preview.unknownOperationIds.length,
    remoteRevisions: preview.remoteRevisions,
    deletion: preview.deletion,
    restore: preview.restore,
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
    remoteVersion: {
      ...preview.remoteVersion,
      available: remote !== undefined,
      byteSize: remote === undefined ? undefined : recoveryContentByteSize(remote),
      reason: remote === undefined ? remoteReason : undefined,
    },
  };
}
