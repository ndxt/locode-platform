import { describe, expect, it, vi } from 'vitest';
import type {
  PluginCommandService,
  PluginContext,
  PluginFileSystemService,
} from '@shenbi/editor-plugin-api';
import { createJsonFileTools } from './json-file-tools';

function createFilesystem(): PluginFileSystemService {
  const files = new Map<string, Record<string, unknown>>([
    ['page-file', { name: 'orders-page' }],
    [
      'api-file',
      {
        id: 'orders-query',
        name: 'ordersQuery',
        type: 'api-gateway',
        meta: {
          taskType: 'G',
          routeUrl: '/orders/query',
          requestBodyType: 'obj',
          exitWhenError: false,
          logLevel: 1,
        },
        nodes: [
          {
            id: 'node-start',
            kind: 'start',
            label: '开始',
            position: { x: 80, y: 180 },
            config: { httpMethod: 'GET', path: '/orders/query' },
          },
          {
            id: 'node-query',
            kind: 'query',
            label: '查询订单',
            position: { x: 320, y: 180 },
            config: { tableId: 'orders', queryType: 'list' },
          },
          {
            id: 'node-end',
            kind: 'end',
            label: '结束',
            position: { x: 560, y: 180 },
            config: { resultType: 'data', returnData: '{{ query.result }}' },
          },
        ],
        edges: [
          {
            id: 'edge-start-query',
            source: 'node-start',
            sourceHandle: 'next',
            target: 'node-query',
            targetHandle: 'input',
          },
          {
            id: 'edge-query-end',
            source: 'node-query',
            sourceHandle: 'result',
            target: 'node-end',
            targetHandle: 'input',
          },
        ],
      },
    ],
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
    queryFileOptions: vi.fn((fileType) => {
      if (fileType === 'page') {
        return [{ label: 'orders', rawValue: 'page-file', path: 'page.page-file' }];
      }
      if (fileType === 'api') {
        return [{ label: 'orders.api.json', rawValue: 'api-file', path: 'api.api-file' }];
      }
      return [];
    }),
  };
}

function createCommands(): PluginCommandService {
  return {
    execute: vi.fn(async () => undefined),
  };
}

function collectSchemaNodeIds(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => collectSchemaNodeIds(item));
  }

  if (!value || typeof value !== 'object') {
    return [];
  }

  const record = value as Record<string, unknown>;
  const nested = Object.values(record).flatMap((item) => collectSchemaNodeIds(item));
  if (typeof record.component !== 'string') {
    return nested;
  }

  return [typeof record.id === 'string' ? record.id : '', ...nested];
}

describe('createJsonFileTools', () => {
  it('lists formal page files and supported api/model files', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const listFiles = tools.find((tool) => tool.name === 'list_files');

    const result = await listFiles!.execute({});

    expect(result.output).toEqual({
      files: [
        {
          fileId: 'api-file',
          name: 'orders.api.json',
          path: 'api.api-file',
          docType: 'api',
          storageFileType: 'api',
          storageName: 'orders.api.json',
        },
        {
          fileId: 'page-file',
          name: 'orders.page.json',
          path: 'page.page-file',
          docType: 'page',
          storageFileType: 'page',
          storageName: 'orders',
        },
      ],
    });
  });

  it('creates supported files and modifies existing content', async () => {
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

    expect(modified.summary).toBe('Updated orders.page.json at $.title');
    expect(filesystem.writeFile).toHaveBeenCalledWith('page-file', {
      name: 'orders-page',
      title: 'Orders',
    });
  });

  it('creates real gateway api files with fileType api', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const createFile = tools.find((tool) => tool.name === 'create_json_file');

    const created = await createFile!.execute({
      docType: 'api',
      baseName: 'opportunity-query',
      content: {
        id: 'opportunity-query',
        name: 'opportunityQuery',
        type: 'api-gateway',
        nodes: [
          {
            id: 'node-start',
            kind: 'start',
            label: '开始',
            position: { x: 80, y: 180 },
            config: { httpMethod: 'GET', path: '/opportunity/query' },
          },
          {
            id: 'node-query',
            kind: 'query',
            label: '查询商机',
            position: { x: 320, y: 180 },
            config: { tableId: 'opportunity', queryType: 'list' },
          },
          {
            id: 'node-end',
            kind: 'end',
            label: '结束',
            position: { x: 560, y: 180 },
            config: { resultType: 'data', returnData: '{{ query.result }}' },
          },
        ],
        edges: [
          {
            id: 'edge-start-query',
            source: 'node-start',
            sourceHandle: 'next',
            target: 'node-query',
            targetHandle: 'input',
          },
          {
            id: 'edge-query-end',
            source: 'node-query',
            sourceHandle: 'result',
            target: 'node-end',
            targetHandle: 'input',
          },
        ],
      },
    });

    expect(created.output).toEqual({
      file: {
        fileId: 'created-opportunity-query.api.json',
        name: 'opportunity-query.api.json',
        path: 'api.created-opportunity-query.api.json',
        docType: 'api',
        storageFileType: 'api',
        storageName: 'opportunity-query.api.json',
      },
    });
    expect(filesystem.createFile).toHaveBeenLastCalledWith(
      'opportunity-query.api.json',
      'api',
      expect.objectContaining({
        type: 'api-gateway',
        meta: expect.objectContaining({
          taskType: 'G',
          routeUrl: '/opportunity/query',
        }),
      }),
      undefined,
    );
  });

  it('rejects legacy mock api payloads with interfaces', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const createFile = tools.find((tool) => tool.name === 'create_json_file');

    await expect(
      createFile!.execute({
        docType: 'api',
        baseName: 'legacy-api',
        content: {
          name: 'legacyApi',
          interfaces: [],
        },
      }),
    ).rejects.toThrow(/Legacy mock api payload with "interfaces" is no longer supported/);
  });

  it('can immediately read and update a freshly created file before file options refresh', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const createFile = tools.find((tool) => tool.name === 'create_json_file');
    const readJson = tools.find((tool) => tool.name === 'read_json');
    const replaceJson = tools.find((tool) => tool.name === 'replace_json');
    const modifyJson = tools.find((tool) => tool.name === 'modify_json');
    const patchJson = tools.find((tool) => tool.name === 'patch_json');

    const created = await createFile!.execute({
      docType: 'page',
      baseName: 'opportunityList',
      content: {
        name: 'opportunityList',
        title: '商机列表',
      },
    });

    expect(created.output).toEqual({
      file: {
        fileId: 'created-opportunityList',
        name: 'opportunityList.page.json',
        path: 'page.created-opportunityList',
        docType: 'page',
        storageFileType: 'page',
        storageName: 'opportunityList',
      },
    });

    const readResult = await readJson!.execute({
      fileId: 'created-opportunityList',
    });
    expect(readResult.summary).toBe('Read opportunityList.page.json');
    expect(filesystem.readFile).toHaveBeenCalledWith('created-opportunityList');

    const replaced = await replaceJson!.execute({
      fileId: 'created-opportunityList',
      content: {
        name: 'opportunityList',
        title: '商机列表（更新）',
      },
    });
    expect(replaced.summary).toBe('Replaced opportunityList.page.json');

    const modified = await modifyJson!.execute({
      name: 'opportunityList.page.json',
      path: '$.description',
      value: '列表页描述',
    });
    expect(modified.summary).toBe('Updated opportunityList.page.json at $.description');
    expect(filesystem.writeFile).toHaveBeenLastCalledWith('created-opportunityList', {
      name: 'opportunityList',
      title: '商机列表（更新）',
      description: '列表页描述',
    });

    const patched = await patchJson!.execute({
      name: 'opportunityList.page.json',
      operations: [
        { op: 'set', path: '$.status', value: 'draft' },
        {
          op: 'replace',
          path: '$.title',
          value: '商机列表（Patch）',
          oldValue: '商机列表（更新）',
        },
      ],
    });
    expect(patched.summary).toBe('Patched opportunityList.page.json with 2 operation(s)');
    expect(filesystem.writeFile).toHaveBeenLastCalledWith('created-opportunityList', {
      name: 'opportunityList',
      title: '商机列表（Patch）',
      description: '列表页描述',
      status: 'draft',
    });
  });

  it('ensures every page schema node has a unique id during create and patch updates', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const createFile = tools.find((tool) => tool.name === 'create_json_file');
    const patchJson = tools.find((tool) => tool.name === 'patch_json');

    await createFile!.execute({
      docType: 'page',
      baseName: 'opportunityForm',
      content: {
        name: 'opportunityForm',
        body: [
          {
            component: 'Container',
            children: [
              {
                id: 'preset-form',
                component: 'Form',
                children: [
                  {
                    component: 'Form.Item',
                    children: [{ component: 'Input' }],
                  },
                ],
              },
              {
                id: 'preset-form',
                component: 'Button',
                children: '提交',
              },
            ],
          },
        ],
      },
    });

    const createdContent = (filesystem.createFile as ReturnType<typeof vi.fn>).mock.calls[0]?.[2];
    const createdIds = collectSchemaNodeIds(createdContent);

    expect(createdIds.length).toBeGreaterThan(0);
    expect(createdIds.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
    expect(new Set(createdIds).size).toBe(createdIds.length);
    expect(createdIds).toContain('preset-form');

    await patchJson!.execute({
      fileId: 'created-opportunityForm',
      operations: [
        {
          op: 'add',
          path: '/dialogs',
          value: [
            {
              component: 'Modal',
              children: [
                {
                  component: 'Descriptions',
                  children: [
                    {
                      component: 'Descriptions.Item',
                      children: {
                        component: 'Tag',
                        children: '高优先级',
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    const patchedContent = (filesystem.writeFile as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[1];
    const patchedIds = collectSchemaNodeIds(patchedContent);

    expect(patchedIds.length).toBeGreaterThan(createdIds.length);
    expect(patchedIds.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
    expect(new Set(patchedIds).size).toBe(patchedIds.length);
    expect((patchedContent as { dialogs?: unknown[] }).dialogs).toHaveLength(1);
  });

  it('moves Table columns from props.columns to the root-level columns field', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const createFile = tools.find((tool) => tool.name === 'create_json_file');

    await createFile!.execute({
      docType: 'page',
      baseName: 'opportunityList',
      content: {
        name: 'opportunityList',
        body: [
          {
            component: 'Table',
            props: {
              rowKey: 'id',
              columns: [
                {
                  title: '商机名称',
                  dataIndex: 'name',
                  key: 'name',
                },
                {
                  title: '状态',
                  dataIndex: 'status',
                  key: 'status',
                  render: {
                    component: 'Tag',
                    children: '{{ record.status }}',
                  },
                },
              ],
            },
          },
        ],
      },
    });

    const createdContent = (filesystem.createFile as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[2] as {
      body?: Array<Record<string, unknown>>;
    };
    const tableNode = createdContent.body?.[0];

    expect(Array.isArray(tableNode?.columns)).toBe(true);
    expect(Array.isArray((tableNode?.props as Record<string, unknown> | undefined)?.columns)).toBe(false);
    expect((tableNode?.columns as Array<Record<string, unknown>>)[1]?.render).toMatchObject({
      component: 'Tag',
    });
  });

  it('repairs malformed Table child entries into the root-level columns field during patch updates', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const createFile = tools.find((tool) => tool.name === 'create_json_file');
    const patchJson = tools.find((tool) => tool.name === 'patch_json');

    await createFile!.execute({
      docType: 'page',
      baseName: 'opportunityList',
      content: {
        name: 'opportunityList',
        body: [
          {
            id: 'table-node',
            component: 'Table',
            columns: [{ title: '商机名称', dataIndex: 'name', key: 'name' }],
          },
        ],
      },
    });

    await patchJson!.execute({
      fileId: 'created-opportunityList',
      operations: [
        {
          op: 'add',
          path: '/body/0/children/-',
          value: {
            columns: {
              title: '部门',
              dataIndex: 'department',
              key: 'department',
            },
          },
        },
        {
          op: 'add',
          path: '/body/0/children/-',
          value: {
            title: '负责人',
            dataIndex: 'owner',
            key: 'owner',
          },
        },
      ],
    });

    const patchedContent = (filesystem.writeFile as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[1] as {
      body?: Array<Record<string, unknown>>;
    };
    const tableNode = patchedContent.body?.[0];

    expect((tableNode?.columns as Array<Record<string, unknown>>).map((column) => column.dataIndex)).toEqual([
      'name',
      'department',
      'owner',
    ]);
    expect(tableNode?.children).toBeUndefined();
  });

  it('applies batch patch operations for objects and arrays', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const replaceJson = tools.find((tool) => tool.name === 'replace_json');
    const patchJson = tools.find((tool) => tool.name === 'patch_json');

    await replaceJson!.execute({
      fileId: 'page-file',
      content: {
        title: 'Orders',
        fields: [{ name: 'code' }, { name: 'amount' }],
      },
    });

    const result = await patchJson!.execute({
      fileId: 'page-file',
      operations: [
        { op: 'set', path: '$.description', value: '订单页' },
        { op: 'insert', path: '$.fields[1]', value: { name: 'status' } },
        { op: 'replace', path: '$.fields[0].name', value: 'orderCode', oldValue: 'code' },
        { op: 'delete', path: '$.fields[2]' },
      ],
    });

    expect(result.output).toEqual({
      file: {
        fileId: 'page-file',
        name: 'orders.page.json',
        path: 'page.page-file',
        docType: 'page',
        storageFileType: 'page',
        storageName: 'orders',
      },
      mode: 'patch_json',
      operations: [
        { op: 'set', path: '$.description', value: '订单页' },
        { op: 'insert', path: '$.fields[1]', value: { name: 'status' } },
        { op: 'replace', path: '$.fields[0].name', value: 'orderCode', oldValue: 'code' },
        { op: 'delete', path: '$.fields[2]' },
      ],
      changeSummary: '设置 1 处，替换 1 处，插入 1 处，删除 1 处',
      stats: {
        total: 4,
        set: 1,
        replace: 1,
        insert: 1,
        delete: 1,
        test: 0,
      },
    });
    expect(filesystem.writeFile).toHaveBeenLastCalledWith('page-file', {
      title: 'Orders',
      description: '订单页',
      fields: [{ name: 'orderCode' }, { name: 'status' }],
    });
  });

  it('supports RFC 6902-style add/remove/test operations with JSON Pointer paths', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const replaceJson = tools.find((tool) => tool.name === 'replace_json');
    const patchJson = tools.find((tool) => tool.name === 'patch_json');

    await replaceJson!.execute({
      fileId: 'page-file',
      content: {
        title: 'Orders',
        fields: [{ name: 'code' }],
        metadata: {},
      },
    });

    const result = await patchJson!.execute({
      fileId: 'page-file',
      operations: [
        { op: 'test', path: '/title', value: 'Orders' },
        { op: 'add', path: '/fields/-', value: { name: 'status' } },
        { op: 'add', path: '/metadata/title', value: '订单页' },
        { op: 'replace', path: '/fields/0/name', value: 'orderCode', oldValue: 'code' },
        { op: 'remove', path: '/fields/1' },
      ],
    });

    expect(result.output).toEqual({
      file: {
        fileId: 'page-file',
        name: 'orders.page.json',
        path: 'page.page-file',
        docType: 'page',
        storageFileType: 'page',
        storageName: 'orders',
      },
      mode: 'patch_json',
      operations: [
        { op: 'test', path: '/title', value: 'Orders' },
        { op: 'add', path: '/fields/-', value: { name: 'status' } },
        { op: 'add', path: '/metadata/title', value: '订单页' },
        { op: 'replace', path: '/fields/0/name', value: 'orderCode', oldValue: 'code' },
        { op: 'remove', path: '/fields/1' },
      ],
      changeSummary: '设置 2 处，替换 1 处，删除 1 处，校验 1 处',
      stats: {
        total: 5,
        set: 2,
        replace: 1,
        insert: 0,
        delete: 1,
        test: 1,
      },
    });
    expect(filesystem.writeFile).toHaveBeenLastCalledWith('page-file', {
      title: 'Orders',
      fields: [{ name: 'orderCode' }],
      metadata: {
        title: '订单页',
      },
    });
  });

  it('supports append semantics for legacy set and insert paths ending with dash', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const replaceJson = tools.find((tool) => tool.name === 'replace_json');
    const patchJson = tools.find((tool) => tool.name === 'patch_json');

    await replaceJson!.execute({
      fileId: 'page-file',
      content: {
        fields: [],
        actions: [],
      },
    });

    await patchJson!.execute({
      fileId: 'page-file',
      operations: [
        { op: 'set', path: '$.fields/-', value: { name: 'amount' } },
        { op: 'insert', path: '/actions/-', value: { name: 'submit' } },
      ],
    });

    expect(filesystem.writeFile).toHaveBeenLastCalledWith('page-file', {
      fields: [{ name: 'amount' }],
      actions: [{ name: 'submit' }],
    });
  });

  it('fails clearly when append token is used in the middle of a path', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const replaceJson = tools.find((tool) => tool.name === 'replace_json');
    const patchJson = tools.find((tool) => tool.name === 'patch_json');

    await replaceJson!.execute({
      fileId: 'page-file',
      content: {
        components: [],
      },
    });

    await expect(
      patchJson!.execute({
        fileId: 'page-file',
        operations: [{ op: 'add', path: '$.components/-/tabs/-', value: { name: 'approval' } }],
      }),
    ).rejects.toThrow(
      'patch_json add $.components/-/tabs/-: Append token "-" can only be used as the final segment of a path',
    );
  });

  it('fails safely when patch_json oldValue does not match', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const patchJson = tools.find((tool) => tool.name === 'patch_json');

    await expect(
      patchJson!.execute({
        fileId: 'page-file',
        operations: [
          { op: 'replace', path: '$.name', value: 'orders-next', oldValue: 'unexpected' },
        ],
      }),
    ).rejects.toThrow('patch_json replace $.name: Current value does not match oldValue');

    expect(filesystem.writeFile).not.toHaveBeenCalled();
  });

  it('fails safely when JSON Patch test operation does not match', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const patchJson = tools.find((tool) => tool.name === 'patch_json');

    await expect(
      patchJson!.execute({
        fileId: 'page-file',
        operations: [{ op: 'test', path: '/name', value: 'unexpected' }],
      }),
    ).rejects.toThrow('patch_json test /name: Test operation failed');

    expect(filesystem.writeFile).not.toHaveBeenCalled();
  });

  it('can resolve supported files by name and blocks duplicate creation', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const readJson = tools.find((tool) => tool.name === 'read_json');
    const createFile = tools.find((tool) => tool.name === 'create_json_file');

    const readResult = await readJson!.execute({
      name: 'orders.page.json',
    });

    expect(readResult.summary).toBe('Read orders.page.json');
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
      'Supported JSON document already exists: orders.page.json. Use replace_json or modify_json instead.',
    );
  });

  it('deletes through fs.deleteNode after the execution plan has already been confirmed', async () => {
    const filesystem = createFilesystem();
    const commands = createCommands();
    const tools = createJsonFileTools({ filesystem, commands } satisfies PluginContext);
    const deleteJson = tools.find((tool) => tool.name === 'delete_json_file');

    const result = await deleteJson!.execute({
      fileIds: ['api-file'],
      names: ['orders.page.json'],
    });

    expect(commands.execute).toHaveBeenCalledWith('fs.deleteNode', { nodeId: 'api-file' });
    expect(commands.execute).toHaveBeenCalledWith('fs.deleteNode', { nodeId: 'page-file' });
    expect(filesystem.deleteFile).not.toHaveBeenCalled();
    expect(result.summary).toBe('已删除 2 个文档');
    expect(result.output).toEqual({
      files: [
        {
          fileId: 'api-file',
          name: 'orders.api.json',
          path: 'api.api-file',
          docType: 'api',
          storageFileType: 'api',
          storageName: 'orders.api.json',
        },
        {
          fileId: 'page-file',
          name: 'orders.page.json',
          path: 'page.page-file',
          docType: 'page',
          storageFileType: 'page',
          storageName: 'orders',
        },
      ],
    });
  });

  it('reports a clear error when command execution support is unavailable', async () => {
    const filesystem = createFilesystem();
    const tools = createJsonFileTools({ filesystem } satisfies PluginContext);
    const deleteJson = tools.find((tool) => tool.name === 'delete_json_file');

    await expect(
      deleteJson!.execute({
        name: 'orders.page.json',
      }),
    ).rejects.toThrow('Plugin command service is unavailable');
  });
});
