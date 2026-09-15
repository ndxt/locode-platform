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
  if (!Array.isArray(nodes)) throw new Error('接口目录尚未完整加载，请刷新后重试。');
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
        throw new Error('接口目录结构无效，请刷新 workspace 后重试。');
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
    group: paths.get(resource.id) ?? '无活动文件的接口',
  }));
}
