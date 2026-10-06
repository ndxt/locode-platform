import { erText } from './i18n';
import { normalizeDatabaseIdentifier } from './table-identity';
import type {
  DatabaseERDocument,
  MetadataTableSnapshot,
  RelationEdge,
  RelationEdgeData,
  TableNode,
} from './types';

type RelationTable = Pick<TableNode, 'id' | 'data'>;

export function isCrossDatabaseRelation(
  edge: RelationEdge,
  nodes: readonly RelationTable[],
): boolean {
  const parent = nodes.find((node) => node.id === edge.source);
  const child = nodes.find((node) => node.id === edge.target);
  return Boolean(
    parent?.data.resourceId &&
    child?.data.resourceId &&
    parent.data.resourceId !== child.data.resourceId,
  );
}

export function relationDetails(edge: RelationEdge): Record<string, string> {
  if (edge.data?.relationDetail) return { ...edge.data.relationDetail };
  const parent = edge.sourceHandle?.replace(/^source-/, '');
  const child = edge.targetHandle?.replace(/^target-/, '');
  return parent && child ? { [parent]: child } : {};
}

export interface RelationPublishRow {
  key: string;
  edge: RelationEdge;
  resourceId: string;
  relationName: string;
  parentTableName: string;
  parentTableId?: string;
  childTableName: string;
  childTableId?: string;
  relationDetail: Record<string, string>;
  disabledReason?: string;
}

/** Publish only explicit same-database endpoints; layout membership stays in the document. */
export function buildRelationPublishRows(
  document: DatabaseERDocument,
  metadataTables: readonly MetadataTableSnapshot[],
): RelationPublishRow[] {
  const fallbackResourceId =
    document.resources?.length === 1
      ? document.resources[0]?.resourceId
      : document.locodeResource?.serviceId;
  return document.edges.flatMap((edge) => {
    const parent = document.nodes.find((node) => node.id === edge.source);
    const child = document.nodes.find((node) => node.id === edge.target);
    if (!parent || !child) return [];
    const resourceId = parent.data.resourceId ?? fallbackResourceId ?? '';
    const childResourceId = child.data.resourceId ?? fallbackResourceId ?? '';
    if (!resourceId || resourceId !== childResourceId) return [];
    const findMeta = (node: TableNode) =>
      metadataTables.find(
        (table) =>
          (table.resourceId ?? fallbackResourceId) === resourceId &&
          normalizeDatabaseIdentifier(table.tableName) ===
            normalizeDatabaseIdentifier(node.data.tableName),
      );
    const parentMeta = findMeta(parent);
    const childMeta = findMeta(child);
    const relationName = edge.data?.relationName?.trim() ?? '';
    const relationDetail = relationDetails(edge);
    return [
      {
        key: edge.id,
        edge,
        resourceId,
        relationName,
        parentTableName: parent.data.tableName,
        childTableName: child.data.tableName,
        ...(parentMeta ? { parentTableId: parentMeta.id } : {}),
        ...(childMeta ? { childTableId: childMeta.id } : {}),
        relationDetail,
        ...(!relationName
          ? { disabledReason: erText('ui.enterARelationNameFirst') }
          : !Object.keys(relationDetail).length
            ? { disabledReason: erText('ui.configureRelationColumnMappingsFirst') }
            : !parentMeta || !childMeta
              ? { disabledReason: erText('ui.publishTheTablesAtBothEndsOfTheRelationFirst') }
              : {}),
      },
    ];
  });
}

export function updateDocumentRelation(
  document: DatabaseERDocument,
  edgeId: string,
  values: RelationEdgeData,
): DatabaseERDocument {
  return {
    ...document,
    edges: document.edges.map((edge) =>
      edge.id === edgeId
        ? {
            ...edge,
            data: { ...edge.data, ...values },
          }
        : edge,
    ),
  };
}
