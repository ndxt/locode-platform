import { createEditorCoreDisplayError } from './i18n';
import type { FileType, FSNodeMetadata } from './adapters/file-storage';
import type { VirtualFileSystemAdapter } from './adapters/virtual-fs';

/** Never infer identity from the spelling/length of an ID. */
export interface FileReference {
  kind: 'node' | 'resource' | 'legacy';
  /** Online runtime boundaries require a confirmed remote identity; editor reads do not. */
  requireRemote?: boolean | undefined;
  id: string;
  fileType?: FileType | undefined;
}
export interface FileIdentity {
  nodeId: string;
  remoteId?: string | undefined;
  /** Confirmed runtime target; only local adapters may use the node identity here. */
  runtimeId?: string | undefined;
  fileType: FileType;
}

export function matchFileReference(
  nodes: FSNodeMetadata[],
  ref: FileReference,
): FSNodeMetadata | undefined {
  const matches = nodes.filter(
    (node) =>
      (ref.kind !== 'resource' && node.id === ref.id) ||
      (ref.kind !== 'node' && node.remoteId === ref.id),
  );
  if (matches.length > 1)
    throw createEditorCoreDisplayError('资源身份存在歧义，请重新选择', 'identity.ambiguous', {});
  const node = matches[0];
  if (
    node &&
    (node.type !== 'file' ||
      !node.fileType ||
      (ref.fileType &&
        node.fileType !== ref.fileType &&
        !(ref.fileType === 'page' && ['mobile', 'react-page'].includes(node.fileType))))
  ) {
    throw createEditorCoreDisplayError('资源引用类型不匹配', 'identity.typeMismatch', {});
  }
  return node;
}

export async function resolveFileIdentity(
  vfs: Pick<VirtualFileSystemAdapter, 'listTree' | 'resolveFileIdentity' | 'capabilities'>,
  projectId: string,
  ref: FileReference,
): Promise<FileIdentity> {
  if (vfs.resolveFileIdentity) return vfs.resolveFileIdentity(projectId, ref);
  const node = matchFileReference(await vfs.listTree(projectId), ref);
  if (!node?.fileType)
    throw createEditorCoreDisplayError('资源尚未同步或不存在', 'identity.unavailable', {});
  const remoteId = node.remoteId?.trim() || undefined;
  if (ref.requireRemote && !remoteId)
    throw createEditorCoreDisplayError('资源尚未同步或不存在', 'identity.unavailable', {});
  return {
    nodeId: node.id,
    remoteId,
    runtimeId: remoteId ?? (vfs.capabilities?.localRuntimeIdentity ? node.id : undefined),
    fileType: node.fileType,
  };
}

export function requireRuntimeFileId(identity: FileIdentity): string {
  if (!identity.runtimeId)
    throw createEditorCoreDisplayError('资源尚未同步或不存在', 'identity.unavailable', {});
  return identity.runtimeId;
}
