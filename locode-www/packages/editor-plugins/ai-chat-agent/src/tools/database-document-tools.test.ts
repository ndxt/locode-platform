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

    const result = await readDocument!.execute({ fileId: 'db-file' });
    expect(result).toEqual({
      summary: 'Read 测试MySQL',
      output: {
        file: {
          fileId: 'db-file',
          name: '测试MySQL',
          path: 'db.db-file',
          docType: 'model',
          storageFileType: 'db',
        },
        content: expect.objectContaining({
          id: 'test-mysql',
          name: '测试MySQL',
          databaseType: 'mysql',
          templateVersion: 'demo-v3',
          viewport: { x: -120, y: -30, zoom: 0.78 },
        }),
      },
    });
    expect(result.output.content.nodes.length).toBeGreaterThan(0);
    expect(result.output.content.edges.length).toBeGreaterThan(0);
    expect(result.output.content.groups.length).toBeGreaterThan(0);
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

  it('normalizes database documents with the same rules as database-er', async () => {
    const filesystem = createFilesystem();
    const readFile = vi.mocked(filesystem.readFile);
    readFile.mockResolvedValueOnce({
      id: 'db-legacy-demo',
      name: '测试MySQL',
      templateVersion: 'demo-v2',
      nodes: [
        {
          id: 'table-job',
          type: 'table',
          position: { x: 0, y: 0 },
          data: { tableName: 'JOB', columns: [] },
        },
        {
          id: 'table-employee',
          type: 'table',
          position: { x: 0, y: 0 },
          data: { tableName: 'EMPLOYEE', columns: [] },
        },
      ],
      edges: [
        {
          id: 'edge-employee-job',
          type: 'relation',
          source: 'table-job',
          target: 'table-employee',
          data: { relationType: '1:N' },
        },
      ],
      groups: [{ id: 'group-organization', name: '组织架构', order: 10 }],
    });

    const tools = createDatabaseDocumentTools({ filesystem } satisfies PluginContext);
    const readDocument = tools.find((tool) => tool.name === 'read_database_document');

    const result = await readDocument!.execute({ fileId: 'db-file' });
    expect(result.output).toEqual({
      file: {
        fileId: 'db-file',
        name: '测试MySQL',
        path: 'db.db-file',
        docType: 'model',
        storageFileType: 'db',
      },
      content: expect.objectContaining({
        id: 'db-legacy-demo',
        name: '测试MySQL',
        templateVersion: 'demo-v3',
        edges: [
          expect.objectContaining({
            id: 'edge-employee-job',
            source: 'table-job',
            target: 'table-employee',
            sourceHandle: 'source-JOB_ID',
            targetHandle: 'target-JOB_ID',
            data: expect.objectContaining({ relationType: '1:N' }),
          }),
        ],
      }),
    });
  });
});
