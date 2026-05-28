import { describe, expect, it } from 'vitest';
import type { DatabaseCompareResult, DatabaseERDocument, InteractiveTableNode } from '../types';
import {
  applyCanvasNodePositionsToDocument,
  collectProjectionPositionPersistItems,
  hasPersistentCanvasNodeChanges,
  syncCompareResultProjectionPositions,
} from './er-canvas-position';

function createDocument(): DatabaseERDocument {
  return {
    id: 'database-1',
    name: '测试库',
    nodes: [
      {
        id: 'table-users',
        type: 'table',
        position: { x: 10, y: 20 },
        data: {
          tableName: 'USERS',
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
      },
      {
        id: 'table-orders',
        type: 'table',
        position: { x: 100, y: 200 },
        data: {
          tableName: 'ORDERS',
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
      },
    ],
    edges: [],
    groups: [],
  };
}

function createCompareResult(): DatabaseCompareResult {
  return {
    scannedAt: '2026-05-20T00:00:00.000Z',
    draftSnapshot: {
      id: 'draft',
      name: 'draft',
      tables: [],
    },
    metadataSnapshot: {
      id: 'metadata',
      name: 'metadata',
      tables: [
        {
          id: 'metadata-orders',
          tableName: 'ORDERS',
          position: { x: 0, y: 0 },
          columns: [],
        },
      ],
    },
    physicalDrift: {
      tables: [
        {
          tableName: 'ORDERS',
          status: 'physical_only',
          physicalTable: {
            id: 'physical-orders',
            tableName: 'ORDERS',
            position: { x: 4, y: 8 },
            columns: [],
          },
          columns: [],
          columnDriftCount: 0,
        },
      ],
      matchedCount: 0,
      metadataMissingCount: 0,
      physicalOnlyCount: 1,
      driftedTableCount: 1,
      driftedColumnCount: 0,
    },
    tables: [],
    pullPreview: [],
    pushPreview: [],
    deleteIntentActions: [],
  };
}

describe('er-canvas-position', () => {
  it('updates only moved persisted node positions', () => {
    const document = createDocument();
    const nextDocument = applyCanvasNodePositionsToDocument(document, [
      {
        id: 'table-users',
        position: { x: 32, y: 48 },
      } as InteractiveTableNode,
      {
        id: 'remote-orders',
        position: { x: 320, y: 480 },
      } as InteractiveTableNode,
    ]);

    expect(nextDocument).not.toBe(document);
    expect(nextDocument.nodes[0].position).toEqual({ x: 32, y: 48 });
    expect(nextDocument.nodes[1]).toBe(document.nodes[1]);
  });

  it('returns the same document when selection and dimensions changes do not carry positions', () => {
    const document = createDocument();

    expect(hasPersistentCanvasNodeChanges([{ type: 'select' }, { type: 'dimensions' }])).toBe(
      false,
    );
    expect(applyCanvasNodePositionsToDocument(document, [])).toBe(document);
  });

  it('syncs physical projection positions only to the physical side', () => {
    const compareResult = createCompareResult();
    const nextCompareResult = syncCompareResultProjectionPositions(compareResult, [
      {
        id: '__remote_projection__ORDERS',
        position: { x: 256, y: 384 },
        data: {
          tableName: 'ORDERS',
          isRemoteProjection: true,
          projectionSource: 'physical',
        },
      } as InteractiveTableNode,
    ]);

    expect(nextCompareResult).not.toBe(compareResult);
    expect(nextCompareResult.metadataSnapshot.tables[0].position).toEqual({ x: 0, y: 0 });
    expect(nextCompareResult.physicalDrift.tables[0].physicalTable?.position).toEqual({
      x: 256,
      y: 384,
    });
  });

  it('syncs metadata projection positions only to the metadata side', () => {
    const compareResult = createCompareResult();
    const nextCompareResult = syncCompareResultProjectionPositions(compareResult, [
      {
        id: '__remote_projection__ORDERS',
        position: { x: 256, y: 384 },
        data: {
          tableName: 'ORDERS',
          isRemoteProjection: true,
          projectionSource: 'metadata',
        },
      } as InteractiveTableNode,
    ]);

    expect(nextCompareResult).not.toBe(compareResult);
    expect(nextCompareResult.metadataSnapshot.tables[0].position).toEqual({ x: 256, y: 384 });
    expect(nextCompareResult.physicalDrift.tables[0].physicalTable?.position).toEqual({
      x: 4,
      y: 8,
    });
  });

  it('keeps compare result identity when projection positions are unchanged', () => {
    const compareResult = createCompareResult();
    compareResult.physicalDrift.tables[0].physicalTable!.position = { x: 0, y: 0 };

    expect(
      syncCompareResultProjectionPositions(compareResult, [
        {
          id: '__remote_projection__ORDERS',
          position: { x: 0, y: 0 },
          data: {
            tableName: 'ORDERS',
            isRemoteProjection: true,
            projectionSource: 'metadata',
          },
        } as InteractiveTableNode,
      ]),
    ).toBe(compareResult);
  });

  it('collects persist positions for regular and projection nodes', () => {
    expect(
      collectProjectionPositionPersistItems([
        {
          id: 'table-users',
          position: { x: 10, y: 20 },
          data: {
            tableName: 'USERS',
            statusOrigin: 'both',
          },
        } as InteractiveTableNode,
        {
          id: 'table-log',
          position: { x: 30, y: 40 },
          data: {
            tableName: 'AI_LOG',
            statusOrigin: 'physical',
          },
        } as InteractiveTableNode,
        {
          id: '__remote_projection__ORDERS',
          position: { x: 50, y: 60 },
          data: {
            tableName: 'ORDERS',
            isRemoteProjection: true,
            projectionSource: 'physical',
            statusOrigin: 'physical',
          },
        } as InteractiveTableNode,
      ]),
    ).toEqual([
      { tableName: 'USERS', source: 'metadata', position: { x: 10, y: 20 } },
      { tableName: 'AI_LOG', source: 'physical', position: { x: 30, y: 40 } },
      { tableName: 'ORDERS', source: 'physical', position: { x: 50, y: 60 } },
    ]);
  });
});
