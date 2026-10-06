import { createDisplayError } from '@shenbi/i18n/core';
import { permissionText } from '../../i18n';
import type { PermissionApiResource } from '../../types';

interface WorkspaceNode {
  id: string;
  type: string;
  name: string;
  parentId?: string | null;
  fileType?: string;
  remoteId?: string;
}

/** 目录只用于浏览；始终保留后端授权清单中的全部接口和稳定 API ID。 */
export function applyApiWorkspacePaths(
  resources: PermissionApiResource[],
  snapshot: unknown,
): PermissionApiResource[] {
  const nodes = (snapshot as { fileTree?: { nodes?: WorkspaceNode[] } } | null)?.fileTree?.nodes;
  if (!Array.isArray(nodes))
    throw createDisplayError(() => permissionText('theAPIDirectoryIsIncompleteRefreshAndRetry'));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const paths = new Map<string, string>();
  for (const node of nodes) {
    if (node.type !== 'file' || node.fileType !== 'api' || !node.remoteId) continue;
    const parents: string[] = [];
    const visited = new Set([node.id]);
    let parentId = node.parentId;
    while (parentId) {
      const parent = byId.get(parentId);
      if (!parent || parent.type !== 'directory' || visited.has(parentId)) {
        throw createDisplayError(() =>
          permissionText('invalidAPIDirectoryStructureRefreshTheWorkspaceAndRetry'),
        );
      }
      visited.add(parentId);
      parents.unshift(parent.name);
      parentId = parent.parentId;
    }
    paths.set(node.remoteId, parents.join('/'));
  }
  return resources.map((resource) => ({
    ...resource,
    // 发布版接口可能没有活动草稿文件，仍须能查看及撤销其授权。
    group: paths.get(resource.id) ?? permissionText('aPIsWithoutAnActiveFile'),
  }));
}
