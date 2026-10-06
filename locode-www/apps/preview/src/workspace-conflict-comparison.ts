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

/** Both MCP and the recovery panel compare the same canonical, version-bound draft. */
export async function readWorkspaceConflictComparison(options: {
  vfs: ComparisonVfs;
  projectId: string;
  fileId: string;
  getWorkingContent(fileId: string): FileContent | undefined;
  getLocalContentAvailability?(fileId: string): boolean | undefined;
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
    throw createDisplayError(() => previewText('thisWorkspaceDoesNotSupportSafeVersionComparisonUpdateTheEditor'));
  const preview = await checked(vfs.inspectSyncRecovery(projectId, fileId));
  const localId = preview.ownerFileId ?? fileId;
  const node = await checked(vfs.getNode(projectId, localId));
  const readLocal = async (id: string) => {
    const working = options.getWorkingContent(id);
    return working === undefined
      ? await checked(vfs.readFile(projectId, id))
      : structuredClone(working);
  };
  let local: FileContent | undefined;
  if (
    options.getWorkingContent(localId) !== undefined ||
    (options.getLocalContentAvailability?.(localId) !== false &&
      (node || options.getLocalContentAvailability?.(localId) === true) &&
      node?.contentCached !== false &&
      !preview.conflicts.some((item) => item.fileId === localId && item.localContentMissing))
  ) {
    local = await readLocal(localId);
    if (node?.fileType === 'react-page') {
      const nodes = await checked(vfs.listTree(projectId));
      const contents: Record<string, FileContent> = { [node.id]: local };
      for (const child of getReactPageRecoveryNodes(nodes, node)) {
        if (child.type === 'file' && child.id !== node.id)
          contents[child.id] = await readLocal(child.id);
      }
      local = { ...collectReactPageRecoveryProject({ nodes, owner: node, contents }) };
    }
  }
  const remoteId =
    preview.conflicts.find((item) => item.fileId === localId && item.remoteFileId)?.remoteFileId ??
    localId;
  const expected = preview.remoteRevisions?.[remoteId];
  const remote =
    expected?.exists === false
      ? undefined
      : await checked(
          vfs.readRemoteFile(projectId, remoteId, {
            ...(expected?.nodeRevision ? { expectedNodeRevision: expected.nodeRevision } : {}),
            ...(expected?.contentRevision
              ? { expectedContentRevision: expected.contentRevision }
              : {}),
            includeProject: true,
          }),
        );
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
  };
}
