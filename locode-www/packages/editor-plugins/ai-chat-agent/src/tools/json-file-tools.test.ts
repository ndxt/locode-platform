import { describe, expect, it, vi } from 'vitest';
import type { PluginContext, PluginFileSystemService } from '@shenbi/editor-plugin-api';
import { createJsonFileTools } from './json-file-tools';

function createFilesystem(): PluginFileSystemService {
  const files = new Map<string, Record<string, unknown>>([
    ['page-file', { name: 'orders-page' }],
    ['api-file', { path: '/api/orders' }],
  ]);

  return {
    createFile: vi.fn(async (name, _fileType, content) => {
      const fileId = `created-${name}`;
      files.set(fileId, content);
      return fileId;
    }),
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
    queryFileOptions: vi.fn(() => [
      { label: 'orders.page.json.txt', rawValue: 'page-file', path: 'db.page-file' },
      { label: 'orders.api.json.txt', rawValue: 'api-file', path: 'db.api-file' },
      { label: 'ignore.page.json', rawValue: 'legacy-file', path: 'page.legacy-file' },
    ]),
  };
}

describe('createJsonFileTools', () => {
  it('lists only supported txt json db files', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const listFiles = tools.find((tool) => tool.name === 'list_files');

    const result = await listFiles!.execute({});

    expect(result.output).toEqual({
      files: [
        {
          fileId: 'api-file',
          name: 'orders.api.json.txt',
          path: 'db.api-file',
          docType: 'api',
        },
        {
          fileId: 'page-file',
          name: 'orders.page.json.txt',
          path: 'db.page-file',
          docType: 'page',
        },
      ],
    });
  });

  it('creates txt-suffixed files and modifies existing content', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const createFile = tools.find((tool) => tool.name === 'create_json_file');
    const modifyJson = tools.find((tool) => tool.name === 'modify_json');

    const created = await createFile!.execute({
      docType: 'model',
      baseName: 'Customer Schema',
      content: {
        name: 'customer',
      },
    });

    expect(created.summary).toBe('Created Customer-Schema.model.json.txt');
    expect(filesystem.createFile).toHaveBeenCalledWith(
      'Customer-Schema.model.json.txt',
      'db',
      { name: 'customer' },
      undefined,
    );

    const modified = await modifyJson!.execute({
      fileId: 'page-file',
      path: '$.title',
      value: 'Orders',
    });

    expect(modified.summary).toBe('Updated orders.page.json.txt at $.title');
    expect(filesystem.writeFile).toHaveBeenCalledWith('page-file', {
      name: 'orders-page',
      title: 'Orders',
    });
  });
});
