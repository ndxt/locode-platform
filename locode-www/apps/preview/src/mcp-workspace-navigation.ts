import type { FSNodeMetadata, DocType } from '@shenbi/editor-core';
import type { McpWorkspaceNodeActivityTarget } from '@shenbi/locode-mcp-activity';

const WORKSPACE_RESOURCE_DOC_TYPES = new Set<DocType>([
  'page',
  'mobile',
  'api',
  'flow',
  'tableDesign',
  'dict',
  'requirement',
  'plan',
  'react-page',
]);

export type McpWorkspaceNodeNavigationPlan =
  | { kind: 'open-resource'; node: FSNodeMetadata }
  | { kind: 'reveal-node'; node: FSNodeMetadata }
  | { kind: 'files-only'; parentNode?: FSNodeMetadata | undefined }
  | { kind: 'not-found' };

export function normalizeMcpWorkspacePath(path: string): string {
  const normalized = path.trim().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/g, '');
  if (!normalized || normalized === '/' || normalized === '/workspace') return '';
  if (normalized.startsWith('/workspace/')) return normalized.slice('/workspace'.length);
  if (normalized === 'workspace') return '';
  if (normalized.startsWith('workspace/')) return `/${normalized.slice('workspace/'.length)}`;
  return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

function findNodeByPath(
  nodes: readonly FSNodeMetadata[],
  path: string | undefined,
): FSNodeMetadata | undefined {
  if (!path?.trim()) return undefined;
  const normalizedPath = normalizeMcpWorkspacePath(path);
  return nodes.find((node) => normalizeMcpWorkspacePath(node.path) === normalizedPath);
}

export function resolveMcpWorkspaceTargetNode(
  nodes: readonly FSNodeMetadata[],
  target: McpWorkspaceNodeActivityTarget,
): FSNodeMetadata | undefined {
  for (const id of [target.fileId, target.nodeId]) {
    if (!id) continue;
    const node = nodes.find((candidate) => candidate.id === id);
    if (node) return node;
  }
  return findNodeByPath(nodes, target.path);
}

function getParentPath(path: string): string {
  const normalizedPath = normalizeMcpWorkspacePath(path);
  const separatorIndex = normalizedPath.lastIndexOf('/');
  return separatorIndex <= 0 ? '' : normalizedPath.slice(0, separatorIndex);
}

export function resolveMcpWorkspaceParentNode(
  nodes: readonly FSNodeMetadata[],
  target: McpWorkspaceNodeActivityTarget,
): FSNodeMetadata | undefined {
  const targetNode = resolveMcpWorkspaceTargetNode(nodes, target);
  if (targetNode?.parentId) {
    const parentById = nodes.find((node) => node.id === targetNode.parentId);
    if (parentById) return parentById;
  }
  const explicitParent = findNodeByPath(nodes, target.parentPath);
  if (explicitParent) return explicitParent;
  if (!target.path) return undefined;
  return findNodeByPath(nodes, getParentPath(target.path));
}

export function isMcpWorkspaceNodeSynchronized(
  nodes: readonly FSNodeMetadata[],
  target: McpWorkspaceNodeActivityTarget,
): boolean {
  // Destructive actions no longer have a target to wait for. Modern mkdir activities carry the
  // created node id/path, so wait for that node and reveal it; legacy mkdir events fall back to
  // their parent because they cannot identify the new directory.
  if (target.action === 'rmdir' || target.action === 'deleted') {
    return true;
  }
  if (target.action === 'mkdir' && !target.nodeId && !target.fileId && !target.path) return true;
  return Boolean(resolveMcpWorkspaceTargetNode(nodes, target));
}

export function planMcpWorkspaceNodeNavigation(
  nodes: readonly FSNodeMetadata[],
  target: McpWorkspaceNodeActivityTarget,
): McpWorkspaceNodeNavigationPlan {
  if (target.action === 'mkdir') {
    const node = resolveMcpWorkspaceTargetNode(nodes, target);
    if (node) return { kind: 'reveal-node', node };
    if (target.nodeId || target.fileId || target.path) return { kind: 'not-found' };
    const parentNode = resolveMcpWorkspaceParentNode(nodes, target);
    return parentNode ? { kind: 'files-only', parentNode } : { kind: 'files-only' };
  }

  if (target.action === 'rmdir' || target.action === 'deleted') {
    const parentNode = resolveMcpWorkspaceParentNode(nodes, target);
    return parentNode ? { kind: 'files-only', parentNode } : { kind: 'files-only' };
  }

  const node = resolveMcpWorkspaceTargetNode(nodes, target);
  if (!node) return { kind: 'not-found' };
  if (
    node.type === 'file' &&
    node.docType !== undefined &&
    WORKSPACE_RESOURCE_DOC_TYPES.has(node.docType)
  ) {
    return { kind: 'open-resource', node };
  }
  return { kind: 'reveal-node', node };
}
