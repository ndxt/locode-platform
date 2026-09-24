import type { FSNodeMetadata } from './adapters/file-storage';
import type {
  WorkspaceConflictRecord,
  WorkspaceFileSyncState,
  WorkspaceRemoteMetadataEntry,
} from './workspace-sync';

/** Workspace revisions and timestamps do not identify a document conflict. */
export function createWorkspaceMetadataConflict(
  projectId: string,
  kind: 'path' | 'version',
  local: FSNodeMetadata,
  state: WorkspaceFileSyncState | undefined,
  remote: WorkspaceRemoteMetadataEntry,
  workspaceRevision: string,
): WorkspaceConflictRecord {
  const observation = {
    kind,
    localRevision: state?.localRevision ?? 0,
    baseNodeRevision: state?.remoteNodeRevision,
    baseContentRevision: state?.remoteContentRevision,
    localPath: local.path,
    remotePath: remote.node.path,
    remoteId: remote.state.remoteId,
  };
  const key = JSON.stringify([
    local.id,
    remote.node.id,
    observation.localRevision,
    observation.baseNodeRevision,
    observation.baseContentRevision,
    observation.localPath,
    observation.remotePath,
    observation.remoteId,
    remote.state.remoteNodeRevision,
    remote.state.remoteContentRevision,
  ]);
  return {
    id: `metadata-${kind}:file:${encodeURIComponent(key)}`,
    projectId,
    fileId: local.id,
    ...(kind === 'path' ? { remoteFileId: remote.node.id } : {}),
    operationId: `metadata:${workspaceRevision}`,
    observation,
    remoteNodeRevision: remote.state.remoteNodeRevision,
    remoteContentRevision: remote.state.remoteContentRevision,
    reason:
      kind === 'path'
        ? '远端文件路径与本地未同步文件冲突；处理时会保留本地副本'
        : '远端文件与本地未同步修改冲突，已保留本地版本',
    createdAt: Date.now(),
  };
}

/** Group repeated observations for presentation without deleting version evidence. */
export function groupWorkspaceConflicts(
  conflicts: WorkspaceConflictRecord[],
): WorkspaceConflictRecord[] {
  const groups = new Map<string, WorkspaceConflictRecord>();
  for (const conflict of [...conflicts].sort((a, b) => a.createdAt - b.createdAt)) {
    const key = JSON.stringify([
      conflict.id.startsWith('metadata-alias:')
        ? 'alias'
        : conflict.remoteFileId
          ? 'path'
          : 'version',
      conflict.fileId,
      conflict.remoteFileId,
    ]);
    const previous = groups.get(key);
    groups.set(key, {
      ...conflict,
      relatedConflictIds: [
        ...(previous?.relatedConflictIds ?? []),
        ...(conflict.relatedConflictIds ?? [conflict.id]),
      ],
    });
  }
  return [...groups.values()];
}
