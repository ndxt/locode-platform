import type { DatabaseERDocument, DatabaseSchemaBundle, SchemaReadStatus } from './types';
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
  const sourceReadStatus = (source: 'draft' | 'metadata' | 'physical'): SchemaReadStatus =>
    entries.some(([, bundle]) => bundle[source].readStatus === 'incomplete')
      ? 'incomplete'
      : 'complete';
  const sourceReadStatusByResource = (source: 'draft' | 'metadata' | 'physical') =>
    Object.fromEntries(
      entries.map(([resourceId, bundle]) => [resourceId, bundle[source].readStatus ?? 'complete']),
    );
  const tableReadStatusByResource = (source: 'draft' | 'metadata' | 'physical') =>
    Object.fromEntries(
      entries.map(([resourceId, bundle]) => [resourceId, bundle[source].tableReadStatus ?? {}]),
    );
  const physicalReadStatus = entries.some(
    ([, bundle]) =>
      (bundle.physicalDrift.physicalReadStatus ??
        bundle.physicalDrift.readStatus ??
        bundle.physical.readStatus) === 'incomplete',
  )
    ? 'incomplete'
    : 'complete';
  const metadataReadStatus = entries.some(
    ([, bundle]) =>
      (bundle.physicalDrift.metadataReadStatus ??
        bundle.physicalDrift.readStatus ??
        bundle.metadata.readStatus) === 'incomplete',
  )
    ? 'incomplete'
    : 'complete';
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
      readStatus: sourceReadStatus('draft'),
      readStatusByResource: sourceReadStatusByResource('draft'),
      ...(singleBundle?.draft.tableReadStatus
        ? { tableReadStatus: singleBundle.draft.tableReadStatus }
        : {}),
      tableReadStatusByResource: tableReadStatusByResource('draft'),
      tables: tables('draft'),
    },
    metadata: {
      id,
      name,
      ...(singleBundle?.metadata.databaseType
        ? { databaseType: singleBundle.metadata.databaseType }
        : {}),
      readStatus: sourceReadStatus('metadata'),
      readStatusByResource: sourceReadStatusByResource('metadata'),
      ...(singleBundle?.metadata.tableReadStatus
        ? { tableReadStatus: singleBundle.metadata.tableReadStatus }
        : {}),
      tableReadStatusByResource: tableReadStatusByResource('metadata'),
      tables: tables('metadata'),
      relations: entries.flatMap(([, bundle]) => bundle.metadata.relations ?? []),
    },
    physical: {
      id,
      name,
      ...(singleBundle?.physical.databaseType
        ? { databaseType: singleBundle.physical.databaseType }
        : {}),
      readStatus: sourceReadStatus('physical'),
      readStatusByResource: sourceReadStatusByResource('physical'),
      ...(singleBundle?.physical.tableReadStatus
        ? { tableReadStatus: singleBundle.physical.tableReadStatus }
        : {}),
      tableReadStatusByResource: tableReadStatusByResource('physical'),
      tables: tables('physical'),
    },
    physicalDrift: {
      readStatus:
        physicalReadStatus === 'incomplete' || metadataReadStatus === 'incomplete'
          ? 'incomplete'
          : 'complete',
      physicalReadStatus,
      metadataReadStatus,
      ...(singleBundle?.physicalDrift.physicalTableReadStatus
        ? { physicalTableReadStatus: singleBundle.physicalDrift.physicalTableReadStatus }
        : {}),
      ...(singleBundle?.physicalDrift.metadataTableReadStatus
        ? { metadataTableReadStatus: singleBundle.physicalDrift.metadataTableReadStatus }
        : {}),
      tableReadStatusByResource: Object.fromEntries(
        entries.map(([resourceId, bundle]) => [
          resourceId,
          {
            physical:
              bundle.physicalDrift.physicalTableReadStatus ?? bundle.physical.tableReadStatus ?? {},
            metadata:
              bundle.physicalDrift.metadataTableReadStatus ?? bundle.metadata.tableReadStatus ?? {},
          },
        ]),
      ),
      readStatusByResource: Object.fromEntries(
        entries.map(([resourceId, bundle]) => [
          resourceId,
          {
            physical:
              bundle.physicalDrift.physicalReadStatus ??
              bundle.physicalDrift.readStatus ??
              bundle.physical.readStatus ??
              'complete',
            metadata:
              bundle.physicalDrift.metadataReadStatus ??
              bundle.physicalDrift.readStatus ??
              bundle.metadata.readStatus ??
              'complete',
          },
        ]),
      ),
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
