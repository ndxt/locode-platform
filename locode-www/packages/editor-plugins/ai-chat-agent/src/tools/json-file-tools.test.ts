import { describe, expect, it, vi } from 'vitest';
import type { PluginCommandService, PluginContext, PluginFileSystemService } from '@shenbi/editor-plugin-api';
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
    deleteFile: vi.fn(async (fileId: string) => {
      files.delete(fileId);
    }),
    queryFileOptions: vi.fn(() => [
      { label: 'orders.page.json.txt', rawValue: 'page-file', path: 'db.page-file' },
      { label: 'orders.api.json.txt', rawValue: 'api-file', path: 'db.api-file' },
      { label: 'ignore.page.json', rawValue: 'legacy-file', path: 'page.legacy-file' },
    ]),
  };
}

function createCommands(): PluginCommandService {
  return {
    execute: vi.fn(async () => undefined),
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

  it('can resolve supported files by name and blocks duplicate creation', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const readJson = tools.find((tool) => tool.name === 'read_json');
    const createFile = tools.find((tool) => tool.name === 'create_json_file');

    const readResult = await readJson!.execute({
      name: 'orders.page.json.txt',
    });

    expect(readResult.summary).toBe('Read orders.page.json.txt');
    expect(filesystem.readFile).toHaveBeenCalledWith('page-file');

    await expect(
      createFile!.execute({
        docType: 'page',
        baseName: 'orders',
        content: {
          name: 'orders',
        },
      }),
    ).rejects.toThrow(
      'Supported txt JSON document already exists: orders.page.json.txt. Use replace_json or modify_json instead.',
    );
  });

  it('requests one in-chat confirmation and deletes through fs.deleteNode', async () => {
    const filesystem = createFilesystem();
    const commands = createCommands();
    const requestDeleteConfirmation = vi.fn(async () => ({
      messageId: 'confirm-1',
      outcome: 'confirmed' as const,
    }));
    const tools = createJsonFileTools(
      { filesystem, commands } satisfies PluginContext,
      { requestDeleteConfirmation },
    );
    const deleteJson = tools.find((tool) => tool.name === 'delete_json_file');

    const result = await deleteJson!.execute({
      fileIds: ['api-file'],
      names: ['orders.page.json.txt'],
    });

    expect(requestDeleteConfirmation).toHaveBeenCalledTimes(1);
    expect(requestDeleteConfirmation).toHaveBeenCalledWith([
      {
        fileId: 'api-file',
        name: 'orders.api.json.txt',
        docType: 'api',
        change: 'deleted',
      },
      {
        fileId: 'page-file',
        name: 'orders.page.json.txt',
        docType: 'page',
        change: 'deleted',
      },
    ]);
    expect(commands.execute).toHaveBeenCalledWith('fs.deleteNode', { nodeId: 'api-file' });
    expect(commands.execute).toHaveBeenCalledWith('fs.deleteNode', { nodeId: 'page-file' });
    expect(filesystem.deleteFile).not.toHaveBeenCalled();
    expect(result.summary).toBe('已删除 2 个文档');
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
      cancelled: false,
      confirmationMessageId: 'confirm-1',
    });
  });

  it('does not delete files when user cancels the in-chat confirmation', async () => {
    const filesystem = createFilesystem();
    const commands = createCommands();
    const requestDeleteConfirmation = vi.fn(async () => ({
      messageId: 'confirm-2',
      outcome: 'cancelled' as const,
    }));
    const tools = createJsonFileTools(
      { filesystem, commands } satisfies PluginContext,
      { requestDeleteConfirmation },
    );
    const deleteJson = tools.find((tool) => tool.name === 'delete_json_file');

    const result = await deleteJson!.execute({
      name: 'orders.page.json.txt',
    });

    expect(requestDeleteConfirmation).toHaveBeenCalledTimes(1);
    expect(commands.execute).not.toHaveBeenCalled();
    expect(result).toEqual({
      summary: '用户已取消删除',
      output: {
        files: [],
        cancelled: true,
        confirmationMessageId: 'confirm-2',
      },
    });
  });

  it('reports a clear error when command execution support is unavailable', async () => {
    const filesystem = createFilesystem();
    const requestDeleteConfirmation = vi.fn(async () => ({
      messageId: 'confirm-3',
      outcome: 'confirmed' as const,
    }));
    const tools = createJsonFileTools(
      { filesystem } satisfies PluginContext,
      { requestDeleteConfirmation },
    );
    const deleteJson = tools.find((tool) => tool.name === 'delete_json_file');

    await expect(
      deleteJson!.execute({
        name: 'orders.page.json.txt',
      }),
    ).rejects.toThrow('Plugin command service is unavailable');
  });
});
