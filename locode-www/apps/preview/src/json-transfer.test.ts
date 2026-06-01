import { describe, expect, it } from 'vitest';
import type { DocumentSession, FileType } from '@shenbi/editor-core';
import { createEmptyDatabaseDocument } from '@shenbi/editor-plugin-database-er';
import { WorkspaceHostImportValidationError } from '@shenbi/editor-ui';
import type { PageSchema } from '@shenbi/schema';
import {
  createPreviewJsonImportHandlers,
  resolvePreviewMarkdownDownloadPayload,
  resolvePreviewJsonExportPayload,
  resolvePreviewJsonTransferVisibility,
} from './json-transfer';

function createPageSchema(name = 'Page Export'): PageSchema {
  return {
    id: name,
    name,
    body: [],
  };
}

function createDocumentSession(
  fileType: FileType,
  workingContent: DocumentSession['workingContent'],
): Readonly<DocumentSession> {
  return {
    fileId: `${fileType}-1`,
    fileType,
    owner: fileType === 'page' ? 'page-editor' : 'renderer',
    persistedContent: workingContent,
    workingContent,
    dirty: false,
    revision: 0,
    savedRevision: 0,
  };
}

describe('json-transfer', () => {
  const previewT = (key: string) =>
    ({
      'import.invalidJSON': 'invalid json',
      'import.invalidDbDocument': 'invalid db document',
    })[key] ?? key;

  it('keeps api import strict and returns the gateway document', () => {
    const handlers = createPreviewJsonImportHandlers(previewT);
    const document = {
      id: 'api-1',
      name: 'Gateway Export',
      type: 'api-gateway',
      nodes: [],
      edges: [],
    };

    expect(
      handlers.api?.({
        parsedContent: document,
        fileId: 'api-1',
        fileType: 'api',
      }),
    ).toEqual(document);
  });

  it('normalizes valid db documents through the db import handler', () => {
    const handlers = createPreviewJsonImportHandlers(previewT);
    const document = {
      id: 'db-1',
      name: 'Customer DB',
      nodes: [],
      edges: [],
    };

    const normalized = handlers.db?.({
      parsedContent: document,
      fileId: 'db-1',
      fileType: 'db',
    }) as {
      id: string;
      name: string;
      nodes: unknown[];
      edges: unknown[];
      groups: unknown[];
      viewport: unknown;
    };

    expect(normalized).toMatchObject({
      id: 'db-1',
      name: 'Customer DB',
    });
    expect(Array.isArray(normalized?.nodes)).toBe(true);
    expect(Array.isArray(normalized?.edges)).toBe(true);
    expect(Array.isArray(normalized?.groups)).toBe(true);
    expect(normalized?.viewport).toBeDefined();
  });

  it('throws a dedicated validation error for invalid db json imports', () => {
    const handlers = createPreviewJsonImportHandlers(previewT);

    expect(() =>
      handlers.db?.({
        parsedContent: { id: 'db-1', name: 'Broken DB' },
        fileId: 'db-1',
        fileType: 'db',
      }),
    ).toThrowError(new WorkspaceHostImportValidationError('invalid db document'));
  });

  it('keeps save and history visible for markdown tabs without JSON transfer actions', () => {
    expect(
      resolvePreviewJsonTransferVisibility({
        appMode: 'shell',
        activeTab: {
          kind: 'file',
          fileId: 'readme',
          fileName: 'README.md',
          filePath: '/workspace/README.md',
          fileType: 'md',
          isDirty: false,
        },
      }),
    ).toEqual({
      save: true,
      importJSON: false,
      exportJSON: false,
      downloadMarkdown: true,
      history: true,
    });
  });

  it('resolves markdown downloads from current working source content', () => {
    expect(
      resolvePreviewMarkdownDownloadPayload({
        activeFileTab: {
          fileId: 'readme',
          fileType: 'md',
          fileName: 'PLAN',
        },
        sessions: {
          getSession: () => createDocumentSession('md', '# Updated\n\nDraft content'),
        },
      }),
    ).toEqual({
      content: '# Updated\n\nDraft content',
      fileName: 'PLAN.md',
    });
  });

  it('keeps markdown download file names with an existing md extension', () => {
    expect(
      resolvePreviewMarkdownDownloadPayload({
        activeFileTab: {
          fileId: 'readme',
          fileType: 'md',
          filePath: '/workspace/docs/README.md',
        },
        sessions: {
          getSession: () => createDocumentSession('md', '# README'),
        },
      }),
    ).toEqual({
      content: '# README',
      fileName: 'README.md',
    });
  });

  it('exports page tabs from the current page schema', () => {
    const schema = createPageSchema('Page Export');

    expect(
      resolvePreviewJsonExportPayload({
        activeFileTab: {
          fileId: 'page-1',
          fileType: 'page',
          fileName: 'ignored.page.json',
        },
        activeSchema: schema,
      }),
    ).toEqual({
      content: schema,
      fileNameBase: 'Page-Export',
    });
  });

  it('exports renderer tabs from working session content instead of page schema', () => {
    const apiDocument = {
      id: 'api-1',
      name: 'Gateway Export',
      type: 'api-gateway',
      nodes: [],
      edges: [],
    };

    expect(
      resolvePreviewJsonExportPayload({
        activeFileTab: {
          fileId: 'api-1',
          fileType: 'api',
          fileName: 'fallback.api.json',
        },
        activeSchema: createPageSchema('Shell Page'),
        sessions: {
          getSession: () => createDocumentSession('api', apiDocument),
        },
      }),
    ).toEqual({
      content: apiDocument,
      fileNameBase: 'Gateway-Export',
    });
  });

  it('exports db tabs with the db working document and falls back to the tab filename', () => {
    const dbDocument = {
      ...createEmptyDatabaseDocument(''),
      name: '',
    };

    expect(
      resolvePreviewJsonExportPayload({
        activeFileTab: {
          fileId: 'db-1',
          fileType: 'db',
          fileName: 'customer-model.db.json',
        },
        activeSchema: createPageSchema('Shell Page'),
        sessions: {
          getSession: () => createDocumentSession('db', dbDocument),
        },
      }),
    ).toEqual({
      content: dbDocument,
      fileNameBase: 'customer-model',
    });
  });
});
