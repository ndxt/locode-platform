import type {
  DatabaseCompareResult,
  DatabaseERDocument,
  InteractiveTableNode,
  TableNode as PersistedTableNode,
} from '../types';

type CanvasPositionNode = Pick<InteractiveTableNode, 'id' | 'position'>;
type ProjectionPositionNode = Pick<InteractiveTableNode, 'data' | 'position'>;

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
  const projectionPositionByTableName = new Map(
    canvasNodes
      .filter((node) => node.data.isRemoteProjection)
      .map((node) => [node.data.tableName, node.position]),
  );

  if (projectionPositionByTableName.size === 0) {
    return compareResult;
  }

  let hasMetadataPositionChange = false;
  const metadataTables = compareResult.metadataSnapshot.tables.map((table) => {
    const position = projectionPositionByTableName.get(table.tableName);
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
    const position = projectionPositionByTableName.get(table.tableName);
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
