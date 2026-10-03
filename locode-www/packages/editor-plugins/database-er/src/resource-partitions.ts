import type { DatabaseERDocument, DatabaseSchemaBundle } from './types';
import type { DatabaseDesignResource } from './table-identity';

export function resourceDocument(
  document: DatabaseERDocument,
  resource: DatabaseDesignResource,
): DatabaseERDocument {
  const nodes = document.nodes.filter((node) => node.data.resourceId === resource.resourceId);
  const ids = new Set(nodes.map((node) => node.id));
  return {
    ...document,
    resources: [resource],
    nodes,
    edges: document.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)),
  };
}

export function aggregateResourceBundles(
  id: string,
  name: string,
  byResource: Record<string, DatabaseSchemaBundle>,
): DatabaseSchemaBundle {
  const entries = Object.entries(byResource);
  const singleBundle = entries.length === 1 ? entries[0]?.[1] : undefined;
  const tables = <K extends 'draft' | 'metadata' | 'physical'>(source: K) =>
    entries.flatMap(([resourceId, bundle]) =>
      bundle[source].tables.map((table) => ({ ...table, resourceId })),
    );
  return {
    byResource,
    scannedAt:
      entries
        .map(([, bundle]) => bundle.scannedAt)
        .sort()
        .at(-1) ?? '',
    draft: {
      id,
      name,
      ...(singleBundle?.draft.databaseType
        ? { databaseType: singleBundle.draft.databaseType }
        : {}),
      tables: tables('draft'),
    },
    metadata: {
      id,
      name,
      ...(singleBundle?.metadata.databaseType
        ? { databaseType: singleBundle.metadata.databaseType }
        : {}),
      tables: tables('metadata'),
      relations: entries.flatMap(([, bundle]) => bundle.metadata.relations ?? []),
    },
    physical: {
      id,
      name,
      ...(singleBundle?.physical.databaseType
        ? { databaseType: singleBundle.physical.databaseType }
        : {}),
      tables: tables('physical'),
    },
    physicalDrift: {
      tables: entries.flatMap(([resourceId, bundle]) =>
        bundle.physicalDrift.tables.map((table) => ({ ...table, resourceId })),
      ),
      matchedCount: entries.reduce((n, [, b]) => n + b.physicalDrift.matchedCount, 0),
      metadataMissingCount: entries.reduce(
        (n, [, b]) => n + b.physicalDrift.metadataMissingCount,
        0,
      ),
      physicalOnlyCount: entries.reduce((n, [, b]) => n + b.physicalDrift.physicalOnlyCount, 0),
      driftedTableCount: entries.reduce((n, [, b]) => n + b.physicalDrift.driftedTableCount, 0),
      driftedColumnCount: entries.reduce((n, [, b]) => n + b.physicalDrift.driftedColumnCount, 0),
    },
  };
}
