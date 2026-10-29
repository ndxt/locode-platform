import type { DatabaseERDocument, TableStructureStatus } from './types';

export function requiresSharedTableDeletion(status?: TableStructureStatus) {
  return status === 'draft_new' || status === 'db_missing';
}

/** A member and its diagram relations belong to this document; shared definitions do not. */
export function removeTableFromDesign(document: DatabaseERDocument, nodeId: string) {
  return {
    ...document,
    nodes: document.nodes.filter((node) => node.id !== nodeId),
    edges: document.edges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId),
  };
}
