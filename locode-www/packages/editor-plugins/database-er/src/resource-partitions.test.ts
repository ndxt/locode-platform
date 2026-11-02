import { describe, expect, it } from 'vitest';
import { compareDatabaseSchemas, computePhysicalDrift } from './compare';
import { createEmptyDatabaseDocument } from './document';
import { aggregateResourceBundles } from './resource-partitions';
import type { DatabaseSchemaBundle } from './types';

function draftOnly(resourceId: string): DatabaseSchemaBundle {
  const draft = {
    id: `draft-${resourceId}`,
    tableName: 'ORDERS',
    position: { x: 0, y: 0 },
    columns: [{ name: 'ID', type: 'INT' }],
    publishStatus: 'N' as const,
  };
  const metadata = { id: resourceId, name: resourceId, tables: [] };
  const physical = { id: resourceId, name: resourceId, tables: [] };
  return {
    scannedAt: '2026-10-24T00:00:00Z',
    draft: { id: resourceId, name: resourceId, tables: [draft] },
    metadata,
    physical,
    physicalDrift: computePhysicalDrift(metadata, physical),
  };
}

describe('resource read quality', () => {
  it('keeps member-level evidence isolated for same-name tables without clearing a partial catalog', () => {
    const good = draftOnly('good');
    const unreadable = draftOnly('unreadable');
    for (const part of [good, unreadable]) {
      part.metadata.readStatus = 'incomplete';
      part.physical.readStatus = 'incomplete';
    }
    good.metadata.tableReadStatus = { ORDERS: 'complete' };
    good.physical.tableReadStatus = { ORDERS: 'complete' };
    unreadable.metadata.tableReadStatus = { ORDERS: 'incomplete' };
    unreadable.physical.tableReadStatus = { ORDERS: 'incomplete' };
    for (const part of [good, unreadable])
      part.physicalDrift = computePhysicalDrift(part.metadata, part.physical);
    const combined = aggregateResourceBundles('design', 'design', { good, unreadable });
    const document = {
      ...createEmptyDatabaseDocument('design'),
      resources: [
        { resourceId: 'good', resourceName: 'good' },
        { resourceId: 'unreadable', resourceName: 'unreadable' },
      ],
    };
    const comparison = compareDatabaseSchemas(document, combined.metadata, {
      draftSnapshot: combined.draft,
      physicalDrift: combined.physicalDrift,
    });
    expect(combined.metadata.readStatus).toBe('incomplete');
    expect(combined.physical.readStatus).toBe('incomplete');
    expect(comparison.byResource?.good?.tables[0]?.structureStatus).toBe('draft_new');
    expect(comparison.byResource?.unreadable?.tables[0]?.structureStatus).toBe('unverified');
  });

  it('does not let an incomplete resource hide a confirmed new draft in another resource', () => {
    const good = draftOnly('good');
    const unreadable = draftOnly('unreadable');
    unreadable.metadata.readStatus = 'incomplete';
    unreadable.physical.readStatus = 'incomplete';
    unreadable.physicalDrift = computePhysicalDrift(unreadable.metadata, unreadable.physical);
    const combined = aggregateResourceBundles('design', 'design', { good, unreadable });
    const document = {
      ...createEmptyDatabaseDocument('design'),
      docId: 'design',
      resources: [
        { resourceId: 'good', resourceName: 'good' },
        { resourceId: 'unreadable', resourceName: 'unreadable' },
      ],
    };
    const comparison = compareDatabaseSchemas(document, combined.metadata, {
      draftSnapshot: combined.draft,
      physicalDrift: combined.physicalDrift,
    });
    expect(combined.metadata.readStatus).toBe('incomplete');
    expect(combined.metadata.readStatusByResource).toEqual({
      good: 'complete',
      unreadable: 'incomplete',
    });
    expect(comparison.byResource?.good?.tables[0]?.structureStatus).toBe('draft_new');
    expect(comparison.byResource?.unreadable?.tables[0]?.structureStatus).toBe('unverified');
    expect(good.metadata.readStatus).toBeUndefined();
    expect(good.physical.readStatus).toBeUndefined();
  });

  it('keeps incomplete single-resource absence unverified instead of confirming a missing table', () => {
    const live = draftOnly('db');
    live.metadata.tables = [{ ...live.draft.tables[0]!, id: 'meta-orders' }];
    live.physical.readStatus = 'incomplete';
    live.physicalDrift = computePhysicalDrift(live.metadata, live.physical);
    const combined = aggregateResourceBundles('design', 'design', { db: live });
    const comparison = compareDatabaseSchemas(
      createEmptyDatabaseDocument('design'),
      combined.metadata,
      {
        draftSnapshot: combined.draft,
        physicalDrift: combined.physicalDrift,
      },
    );
    expect(combined.physicalDrift.physicalReadStatus).toBe('incomplete');
    expect(comparison.tables[0]?.structureStatus).toBe('unverified');
  });
});
