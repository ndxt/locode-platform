import { describe, expect, it, vi } from 'vitest';
import type { PluginContext, PluginFileSystemService } from '@shenbi/editor-plugin-api';
import { createDatabaseDocumentTools } from './database-document-tools';

function createFilesystem(): PluginFileSystemService {
  const files = new Map<string, Record<string, unknown>>([
    [
      'db-file',
      {
        id: 'test-mysql',
        name: '测试MySQL',
        databaseType: 'mysql',
        nodes: [],
        edges: [],
        groups: [],
        viewport: { x: 0, y: 0, zoom: 1 },
      },
    ],
  ]);

  return {
    readFile: vi.fn(async (fileId: string) => {
      const content = files.get(fileId);
      if (!content) {
        throw new Error(`missing ${fileId}`);
      }
      return content;
    }),
    writeFile: vi.fn(async (fileId: string, content: Record<string, unknown>) => {
      files.set(fileId, content);
    }),
    queryFileOptions: vi.fn((fileType) => {
      if (fileType !== 'db') {
        return [];
      }
      return [{ label: '测试MySQL', rawValue: 'db-file', path: 'db.db-file' }];
    }),
  };
}

describe('createDatabaseDocumentTools', () => {
  it('lists and reads real database documents', async () => {
    const filesystem = createFilesystem();
    const tools = createDatabaseDocumentTools({ filesystem } satisfies PluginContext);
    const listDocuments = tools.find((tool) => tool.name === 'list_database_documents');
    const readDocument = tools.find((tool) => tool.name === 'read_database_document');

    await expect(listDocuments!.execute({})).resolves.toEqual({
      summary: 'Found 1 database document(s)',
      output: {
        files: [
          {
            fileId: 'db-file',
            name: '测试MySQL',
            path: 'db.db-file',
            docType: 'model',
            storageFileType: 'db',
          },
        ],
      },
    });

    await expect(readDocument!.execute({ fileId: 'db-file' })).resolves.toEqual({
      summary: 'Read 测试MySQL',
      output: {
        file: {
          fileId: 'db-file',
          name: '测试MySQL',
          path: 'db.db-file',
          docType: 'model',
          storageFileType: 'db',
        },
        content: {
          id: 'test-mysql',
          name: '测试MySQL',
          databaseType: 'mysql',
          nodes: [],
          edges: [],
          groups: [],
          viewport: { x: 0, y: 0, zoom: 1 },
        },
      },
    });
  });

  it('replaces and modifies a real database document', async () => {
    const filesystem = createFilesystem();
    const tools = createDatabaseDocumentTools({ filesystem } satisfies PluginContext);
    const replaceDocument = tools.find((tool) => tool.name === 'replace_database_document');
    const modifyDocument = tools.find((tool) => tool.name === 'modify_database_document');

    await expect(
      replaceDocument!.execute({
        fileId: 'db-file',
        content: {
          id: 'test-mysql',
          name: '测试MySQL',
          databaseType: 'mysql',
          nodes: [],
          edges: [],
          groups: [{ id: 'group-default', name: '默认分组', order: 0 }],
          viewport: { x: 0, y: 0, zoom: 1 },
        },
      }),
    ).resolves.toEqual({
      summary: 'Replaced 测试MySQL',
      output: {
        file: {
          fileId: 'db-file',
          name: '测试MySQL',
          path: 'db.db-file',
          docType: 'model',
          storageFileType: 'db',
        },
      },
    });

    await expect(
      modifyDocument!.execute({
        fileId: 'db-file',
        path: '$.groups',
        value: [{ id: 'group-ai', name: 'AI Agent', order: 1 }],
      }),
    ).resolves.toEqual({
      summary: 'Updated 测试MySQL at $.groups',
      output: {
        file: {
          fileId: 'db-file',
          name: '测试MySQL',
          path: 'db.db-file',
          docType: 'model',
          storageFileType: 'db',
        },
        path: '$.groups',
      },
    });
  });

  it('rejects legacy shadow model payloads', async () => {
    const filesystem = createFilesystem();
    const tools = createDatabaseDocumentTools({ filesystem } satisfies PluginContext);
    const replaceDocument = tools.find((tool) => tool.name === 'replace_database_document');

    await expect(
      replaceDocument!.execute({
        fileId: 'db-file',
        content: {
          name: 'customer',
          displayName: '客户',
          fields: [],
          indexes: [],
        },
      }),
    ).rejects.toThrow(/Legacy shadow model payload is no longer supported/);
  });
});
