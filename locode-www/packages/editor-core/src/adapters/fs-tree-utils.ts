import type { FSNodeMetadata, FSTreeNode } from './file-storage';

interface InternalTreeNode {
  remoteModuleId?: string | undefined;
  remoteId?: string | undefined;
  docType?: string | undefined;
  id: string;
  name: string;
  type: 'file' | 'directory';
  fileType?: string | undefined;
  path: string;
  updatedAt: number;
  apiTaskType?: string | undefined;
  hasSwaggerDoc?: boolean | undefined;
  syncStatus?: FSNodeMetadata['syncStatus'];
  localRevision?: number | undefined;
  remoteNodeRevision?: string | undefined;
  remoteContentRevision?: string | undefined;
  contentCached?: boolean | undefined;
  children: InternalTreeNode[] | undefined;
  _sortOrder: number;
}

/**
 * Build a nested FSTreeNode tree from a flat list of FSNodeMetadata.
 * Directories come first, sorted by sortOrder then name.
 */
export function buildFSTree(nodes: FSNodeMetadata[]): FSTreeNode[] {
  const nodeMap = new Map<string, InternalTreeNode>();
  const childrenMap = new Map<string | null, InternalTreeNode[]>();

  for (const meta of nodes) {
    const treeNode: InternalTreeNode = {
      id: meta.id,
      remoteModuleId: meta.remoteModuleId,
      ...(meta.docType ? { docType: meta.docType } : {}),
      name: meta.name,
      type: meta.type,
      path: meta.path,
      updatedAt: meta.updatedAt,
      fileType: meta.fileType,
      apiTaskType: meta.apiTaskType,
      hasSwaggerDoc: meta.hasSwaggerDoc,
      syncStatus: meta.syncStatus,
      localRevision: meta.localRevision,
      remoteNodeRevision: meta.remoteNodeRevision,
      remoteContentRevision: meta.remoteContentRevision,
      contentCached: meta.contentCached,
      remoteId: meta.remoteId,
      children: meta.type === 'directory' ? [] : undefined,
      _sortOrder: meta.sortOrder ?? 0,
    };
    nodeMap.set(meta.id, treeNode);

    const parentKey = meta.parentId;
    if (!childrenMap.has(parentKey)) {
      childrenMap.set(parentKey, []);
    }
    childrenMap.get(parentKey)!.push(treeNode);
  }

  const sortChildren = (children: InternalTreeNode[]) => {
    children.sort((a, b) => {
      // directories first
      if (a.type !== b.type) {
        return a.type === 'directory' ? -1 : 1;
      }
      if (a._sortOrder !== b._sortOrder) {
        return a._sortOrder - b._sortOrder;
      }
      return a.name.localeCompare(b.name);
    });
  };

  // Wire children
  for (const [parentId, children] of childrenMap) {
    sortChildren(children);
    if (parentId !== null) {
      const parent = nodeMap.get(parentId);
      if (parent && parent.children) {
        parent.children = children;
      }
    }
  }

  const roots = childrenMap.get(null) ?? [];
  sortChildren(roots);

  // Convert to FSTreeNode (strip _sortOrder)
  const toFSTreeNode = (node: InternalTreeNode): FSTreeNode => {
    const result: FSTreeNode = {
      id: node.id,
      name: node.name,
      type: node.type,
      path: node.path,
      updatedAt: node.updatedAt,
    };
    if (node.docType) result.docType = node.docType;
    if (typeof node.remoteModuleId === 'string') result.remoteModuleId = node.remoteModuleId;
    if (node.apiTaskType) result.apiTaskType = node.apiTaskType;
    if (node.remoteId) result.remoteId = node.remoteId;
    if (node.fileType) {
      result.fileType = node.fileType as FSTreeNode['fileType'];
    }
    if (node.hasSwaggerDoc) {
      result.hasSwaggerDoc = true;
    }
    if (node.syncStatus) result.syncStatus = node.syncStatus;
    if (node.localRevision !== undefined) result.localRevision = node.localRevision;
    if (node.remoteNodeRevision) result.remoteNodeRevision = node.remoteNodeRevision;
    if (node.remoteContentRevision) result.remoteContentRevision = node.remoteContentRevision;
    if (node.contentCached !== undefined) result.contentCached = node.contentCached;
    if (node.children) {
      result.children = node.children.map(toFSTreeNode);
    }
    return result;
  };

  return roots.map(toFSTreeNode);
}
