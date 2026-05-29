import type {
  DatabaseCompareResult,
  DatabaseERDocument,
  DatabaseSchemaProjectionPositionPersistInput,
  InteractiveTableNode,
  TableNode as PersistedTableNode,
} from '../types';

type CanvasPositionNode = Pick<InteractiveTableNode, 'id' | 'position'>;
type ProjectionPositionNode = Pick<InteractiveTableNode, 'data' | 'position'>;
type ProjectionPositionPersistItem =
  DatabaseSchemaProjectionPositionPersistInput['positions'][number];

function isSamePosition(
  first: { x: number; y: number } | undefined,
  second: { x: number; y: number } | undefined,
) {
  return Boolean(first && second && first.x === second.x && first.y === second.y);
}

export function hasPersistentCanvasNodeChanges(changes: readonly { type: string }[]) {
  return changes.some((change) => change.type !== 'select' && change.type !== 'dimensions');
}

export function applyCanvasNodePositionsToDocument(
  document: DatabaseERDocument,
  canvasNodes: readonly CanvasPositionNode[],
): DatabaseERDocument {
  const canvasPositionById = new Map(canvasNodes.map((node) => [node.id, node.position]));
  let hasPositionChange = false;

  const nextNodes = document.nodes.map((node: PersistedTableNode) => {
    const position = canvasPositionById.get(node.id);
    if (!position || isSamePosition(node.position, position)) {
      return node;
    }

    hasPositionChange = true;
    return {
      ...node,
      position: { ...position },
    };
  });

  return hasPositionChange
    ? {
        ...document,
        nodes: nextNodes,
      }
    : document;
}

export function syncCompareResultProjectionPositions(
  compareResult: DatabaseCompareResult,
  canvasNodes: readonly ProjectionPositionNode[],
): DatabaseCompareResult {
  const metadataProjectionPositionByTableName = new Map<string, { x: number; y: number }>();
  const physicalProjectionPositionByTableName = new Map<string, { x: number; y: number }>();

  for (const node of canvasNodes) {
    if (!node.data.isRemoteProjection) {
      continue;
    }
    if (node.data.projectionSource === 'metadata') {
      metadataProjectionPositionByTableName.set(node.data.tableName, node.position);
    } else if (node.data.projectionSource === 'physical') {
      physicalProjectionPositionByTableName.set(node.data.tableName, node.position);
    }
  }

  if (
    metadataProjectionPositionByTableName.size === 0 &&
    physicalProjectionPositionByTableName.size === 0
  ) {
    return compareResult;
  }

  let hasMetadataPositionChange = false;
  const metadataTables = compareResult.metadataSnapshot.tables.map((table) => {
    const position = metadataProjectionPositionByTableName.get(table.tableName);
    if (!position || isSamePosition(table.position, position)) {
      return table;
    }

    hasMetadataPositionChange = true;
    return {
      ...table,
      position: { ...position },
    };
  });

  let hasPhysicalPositionChange = false;
  const physicalTables = compareResult.physicalDrift.tables.map((table) => {
    const position = physicalProjectionPositionByTableName.get(table.tableName);
    if (
      !position ||
      !table.physicalTable ||
      isSamePosition(table.physicalTable.position, position)
    ) {
      return table;
    }

    hasPhysicalPositionChange = true;
    return {
      ...table,
      physicalTable: {
        ...table.physicalTable,
        position: { ...position },
      },
    };
  });

  if (!hasMetadataPositionChange && !hasPhysicalPositionChange) {
    return compareResult;
  }

  return {
    ...compareResult,
    metadataSnapshot: hasMetadataPositionChange
      ? {
          ...compareResult.metadataSnapshot,
          tables: metadataTables,
        }
      : compareResult.metadataSnapshot,
    physicalDrift: hasPhysicalPositionChange
      ? {
          ...compareResult.physicalDrift,
          tables: physicalTables,
        }
      : compareResult.physicalDrift,
  };
}

export function collectProjectionPositionPersistItems(
  canvasNodes: readonly ProjectionPositionNode[],
): ProjectionPositionPersistItem[] {
  const items: ProjectionPositionPersistItem[] = [];
  for (const node of canvasNodes) {
    const projectionSource = node.data.isRemoteProjection ? node.data.projectionSource : undefined;
    const source =
      projectionSource === 'metadata' || projectionSource === 'physical'
        ? projectionSource
        : node.data.statusOrigin === 'physical'
          ? 'physical'
          : 'metadata';
    items.push({
      tableName: node.data.tableName,
      source,
      position: { ...node.position },
    });
  }
  return items;
}
