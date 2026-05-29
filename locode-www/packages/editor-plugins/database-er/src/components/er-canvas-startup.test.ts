import { describe, expect, it } from 'vitest';
import type { DatabaseCompareResult, DatabaseERDocument } from '../types';
import {
  shouldDeferInitialCompareDisplay,
  shouldRefreshLocodeResourceFromExternalContent,
} from './er-canvas-startup';

function createDocument(overrides?: Partial<DatabaseERDocument>): DatabaseERDocument {
  return {
    id: 'database-1',
    name: '数据库',
    nodes: [
      {
        id: 'table-users',
        type: 'table',
        position: { x: 0, y: 0 },
        data: {
          tableName: 'users',
          columns: [{ name: 'id', type: 'BIGINT' }],
        },
      },
    ],
    edges: [],
    groups: [],
    ...overrides,
  };
}

function createCompareResult(): DatabaseCompareResult {
  return {
    scannedAt: '2026-05-22T00:00:00.000Z',
    draftSnapshot: { id: 'draft', name: 'draft', tables: [] },
    metadataSnapshot: { id: 'metadata', name: 'metadata', tables: [] },
    physicalDrift: {
      tables: [],
      matchedCount: 0,
      metadataMissingCount: 0,
      physicalOnlyCount: 0,
      driftedTableCount: 0,
      driftedColumnCount: 0,
    },
    tables: [],
    pullPreview: [],
    pushPreview: [],
    deleteIntentActions: [],
  };
}

describe('shouldDeferInitialCompareDisplay', () => {
  it('defers non-mock documents until the first authoritative compare result is loaded', () => {
    expect(
      shouldDeferInitialCompareDisplay({
        hasFileId: true,
        hasAutoDiffRun: false,
        document: createDocument(),
        compareResult: undefined,
      }),
    ).toBe(true);
  });

  it('does not defer once compare result exists or the initial compare pass has completed', () => {
    expect(
      shouldDeferInitialCompareDisplay({
        hasFileId: true,
        hasAutoDiffRun: false,
        document: createDocument(),
        compareResult: createCompareResult(),
      }),
    ).toBe(false);
    expect(
      shouldDeferInitialCompareDisplay({
        hasFileId: true,
        hasAutoDiffRun: true,
        document: createDocument(),
        compareResult: undefined,
      }),
    ).toBe(false);
  });

  it('keeps mock database documents on the local fallback path', () => {
    expect(
      shouldDeferInitialCompareDisplay({
        hasFileId: true,
        hasAutoDiffRun: false,
        document: createDocument({ mockResourceKey: 'production-mysql' }),
        compareResult: undefined,
      }),
    ).toBe(false);
  });
});

describe('shouldRefreshLocodeResourceFromExternalContent', () => {
  it('refreshes locode resource files when external ER document content changes', () => {
    const previousContent = createDocument({ id: 'database-before' });
    const content = createDocument({ id: 'database-after' });

    expect(
      shouldRefreshLocodeResourceFromExternalContent({
        hasFileId: true,
        isLocodeResourceFile: true,
        hasCommandAccess: true,
        content,
        previousContent,
      }),
    ).toBe(true);
  });

  it('does not refresh hidden AI context payloads', () => {
    expect(
      shouldRefreshLocodeResourceFromExternalContent({
        hasFileId: true,
        isLocodeResourceFile: true,
        hasCommandAccess: true,
        content: { type: 'database-er-ai-context', databases: [] },
        previousContent: createDocument(),
      }),
    ).toBe(false);
    expect(
      shouldRefreshLocodeResourceFromExternalContent({
        hasFileId: true,
        isLocodeResourceFile: true,
        hasCommandAccess: true,
        content: { type: 'database-er-ai-table-context', tableName: 'users' },
        previousContent: createDocument(),
      }),
    ).toBe(false);
  });

  it('does not refresh local db files, commandless contexts, or unchanged content references', () => {
    const content = createDocument();

    expect(
      shouldRefreshLocodeResourceFromExternalContent({
        hasFileId: true,
        isLocodeResourceFile: false,
        hasCommandAccess: true,
        content,
        previousContent: undefined,
      }),
    ).toBe(false);
    expect(
      shouldRefreshLocodeResourceFromExternalContent({
        hasFileId: true,
        isLocodeResourceFile: true,
        hasCommandAccess: false,
        content,
        previousContent: undefined,
      }),
    ).toBe(false);
    expect(
      shouldRefreshLocodeResourceFromExternalContent({
        hasFileId: true,
        isLocodeResourceFile: true,
        hasCommandAccess: true,
        content,
        previousContent: content,
      }),
    ).toBe(false);
  });
});
