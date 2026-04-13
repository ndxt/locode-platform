import { describe, expect, it, vi } from 'vitest';
import { AgentLoop, type AgentChatClient } from './agent-loop';
import { SkillRegistry } from '../skills/registry';
import { ToolRegistry } from '../tools/registry';

type StreamingChunk = string | { delta?: string; preparedUserMessage?: string };

function createStreamingClient(
  responses: Array<StreamingChunk | StreamingChunk[]>,
): AgentChatClient {
  return {
    chatStream: vi.fn(async function* () {
      const next = responses.shift() ?? '';
      const chunks = Array.isArray(next) ? next : [next];
      for (const chunk of chunks) {
        if (typeof chunk === 'string') {
          yield { delta: chunk };
          continue;
        }
        yield chunk;
      }
    }),
  };
}

function createLoop(
  client: AgentChatClient,
  plannerTools: ToolRegistry,
  executionTools: ToolRegistry,
) {
  return new AgentLoop({
    client,
    plannerTools,
    executionTools,
    plannerSkills: new SkillRegistry([]),
    maxIterations: 6,
  });
}

describe('AgentLoop', () => {
  it('uses planner tasks plus specialists to execute confirmed work', async () => {
    const client = createStreamingClient([
      '<tool name="list_files">\n{}\n</tool>',
      '<execution_plan>\n{"summary":"准备创建商机列表并更新模型数据库。","tasks":[{"id":"task-page-list","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityList.page.json","purpose":"补列表页","acceptanceCriteria":["存在商机列表页文档"]},{"id":"task-model-core","owner":"model-specialist","action":"modify","docType":"model","fileName":"测试MySQL","purpose":"补商机模型","acceptanceCriteria":["数据库中存在商机表"]}]}\n</execution_plan>',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityList","content":{"name":"opportunityList"}}\n</tool>',
      '页面任务已完成。',
      '<tool name="replace_database_document">\n{"fileId":"db-file","content":{"id":"test-mysql","name":"测试MySQL","databaseType":"mysql","nodes":[],"edges":[],"groups":[],"viewport":{"x":0,"y":0,"zoom":1}}}\n</tool>',
      '模型任务已完成。',
    ]);
    const listFiles = vi.fn(async () => ({
      summary: 'Found 0 supported file(s)',
      output: { files: [] },
    }));
    const listDatabaseDocuments = vi.fn(async () => ({
      summary: 'Found 1 database document(s)',
      output: {
        files: [{ fileId: 'db-file', name: '测试MySQL', path: 'db.db-file', docType: 'model' }],
      },
    }));
    const createFile = vi
      .fn()
      .mockResolvedValue({
        summary: 'Created opportunityList.page.json',
        output: {
          file: { fileId: 'page-file', name: 'opportunityList.page.json', docType: 'page' },
        },
      });
    const replaceDatabaseDocument = vi.fn(async () => ({
      summary: 'Replaced 测试MySQL',
      output: {
        file: { fileId: 'db-file', name: '测试MySQL', docType: 'model' },
      },
    }));

    const plannerTools = new ToolRegistry([
      { name: 'list_files', description: 'List files', inputSchema: '{}', execute: listFiles },
      { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
    ]);
    const executionTools = new ToolRegistry([
      { name: 'list_files', description: 'List files', inputSchema: '{}', execute: listFiles },
      { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      {
        name: 'create_json_file',
        description: 'Create file',
        inputSchema: '{}',
        execute: createFile,
      },
      {
        name: 'list_database_documents',
        description: 'List databases',
        inputSchema: '{}',
        execute: listDatabaseDocuments,
      },
      {
        name: 'read_database_document',
        description: 'Read database',
        inputSchema: '{}',
        execute: vi.fn(),
      },
      {
        name: 'replace_database_document',
        description: 'Replace database',
        inputSchema: '{}',
        execute: replaceDatabaseDocument,
      },
      {
        name: 'modify_database_document',
        description: 'Modify database',
        inputSchema: '{}',
        execute: vi.fn(),
      },
      { name: 'replace_json', description: 'Replace file', inputSchema: '{}', execute: vi.fn() },
      { name: 'modify_json', description: 'Modify file', inputSchema: '{}', execute: vi.fn() },
      { name: 'delete_json_file', description: 'Delete file', inputSchema: '{}', execute: vi.fn() },
    ]);

    const events: string[] = [];
    const roles: string[] = [];
    const requestExecutionConfirmation = vi.fn(async () => 'confirmed' as const);
    const loop = createLoop(client, plannerTools, executionTools);

    const result = await loop.run({
      history: [],
      prompt: '创建商机管理系统',
      model: 'demo-model',
      thinkingEnabled: false,
      requestExecutionConfirmation,
      onEvent: (event) => {
        events.push(event.type);
        if ('agentRole' in event && event.agentRole) {
          roles.push(event.agentRole);
        }
      },
    });

    expect(result).toBe('');
    expect(requestExecutionConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({
        summary: '准备创建商机列表并更新模型数据库。',
        tasks: expect.arrayContaining([
          expect.objectContaining({
            owner: 'page-specialist',
            fileName: 'opportunityList.page.json',
          }),
          expect.objectContaining({
            owner: 'model-specialist',
            fileName: '测试MySQL',
            targetDatabaseFileId: 'db-file',
            targetDatabaseName: '测试MySQL',
          }),
        ]),
      }),
    );
    expect(createFile).toHaveBeenCalledTimes(1);
    expect(replaceDatabaseDocument).toHaveBeenCalledTimes(1);
    expect(roles).toContain('planner');
    expect(roles).toContain('page-specialist');
    expect(roles).toContain('model-specialist');
    expect(events).toContain('done');
  });

  it('requests database selection for unresolved model tasks and injects the selected target into the plan', async () => {
    const client = createStreamingClient([
      '<execution_plan>\n{"summary":"准备更新模型数据库。","tasks":[{"id":"task-model-core","owner":"model-specialist","action":"modify","docType":"model","fileName":"商机模型","purpose":"补商机模型","acceptanceCriteria":["数据库中存在商机表"]}]}\n</execution_plan>',
    ]);
    const requestDatabaseSelection = vi.fn(async () => ({
      outcome: 'confirmed' as const,
      fileId: 'db-2',
      name: '测试MySQL',
    }));
    const requestExecutionConfirmation = vi.fn(async () => 'cancelled' as const);

    const loop = createLoop(
      client,
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      ]),
      new ToolRegistry([
        {
          name: 'list_database_documents',
          description: 'List databases',
          inputSchema: '{}',
          execute: vi.fn(async () => ({
            summary: 'Found 2 database document(s)',
            output: {
              files: [
                { fileId: 'db-1', name: '本地PostgreSQL', docType: 'model' },
                { fileId: 'db-2', name: '测试MySQL', docType: 'model' },
              ],
            },
          })),
        },
      ]),
    );

    await expect(
      loop.run({
        history: [],
        prompt: '给商机模块补数据库模型',
        model: 'demo-model',
        thinkingEnabled: false,
        requestDatabaseSelection,
        requestExecutionConfirmation,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(requestDatabaseSelection).toHaveBeenCalledTimes(1);
    expect(requestExecutionConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({
        tasks: [
          expect.objectContaining({
            owner: 'model-specialist',
            fileName: '测试MySQL',
            targetDatabaseFileId: 'db-2',
            targetDatabaseName: '测试MySQL',
          }),
        ],
      }),
    );
  });

  it('injects dependsOn gateway artifacts into later page tasks', async () => {
    const capturedRequests: Array<{ messages: Array<{ role: string; content: string }> }> = [];
    const responses: Array<string> = [
      '<execution_plan>\n{"summary":"准备创建查询接口和列表页。","tasks":[{"id":"task-api-query","owner":"api-specialist","action":"create","docType":"api","fileName":"opportunity-query.api.json","purpose":"补查询 Gateway","acceptanceCriteria":["存在查询 Gateway 文档"]},{"id":"task-page-list","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityList.page.json","purpose":"补列表页","acceptanceCriteria":["列表页绑定查询 Gateway"],"dependsOn":["task-api-query"],"contextHints":["query 方法绑定 task-api-query，并把 fileId 回填到 callGateway.gatewayFileId"]}]}\n</execution_plan>',
      '<tool name="create_json_file">\n{"docType":"api","baseName":"opportunity-query","content":{"id":"opportunity-query","name":"opportunityQuery","type":"api-gateway","meta":{"taskType":"G","routeUrl":"/opportunity/query","requestBodyType":"obj","exitWhenError":false,"logLevel":1},"nodes":[],"edges":[]}}\n</tool>',
      '接口任务已完成。',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityList","content":{"name":"opportunityList","methods":{"query":{"params":[],"body":[{"type":"callGateway","gatewayFileId":"api-query-file"}]}}}}\n</tool>',
      '页面任务已完成。',
    ];
    const client: AgentChatClient = {
      chatStream: vi.fn(async function* (request) {
        capturedRequests.push({
          messages: request.messages.map((message) => ({
            role: message.role,
            content: message.content,
          })),
        });
        yield { delta: responses.shift() ?? '' };
      }),
    };
    const createFile = vi
      .fn()
      .mockResolvedValueOnce({
        summary: 'Created opportunity-query.api.json',
        output: {
          file: {
            fileId: 'api-query-file',
            name: 'opportunity-query.api.json',
            path: 'api.api-query-file',
            docType: 'api',
          },
        },
      })
      .mockResolvedValueOnce({
        summary: 'Created opportunityList.page.json',
        output: {
          file: {
            fileId: 'page-list-file',
            name: 'opportunityList.page.json',
            path: 'page.page-list-file',
            docType: 'page',
          },
        },
      });
    const loop = createLoop(
      client,
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      ]),
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'create_json_file',
          description: 'Create file',
          inputSchema: '{}',
          execute: createFile,
        },
        { name: 'patch_json', description: 'Patch file', inputSchema: '{}', execute: vi.fn() },
        { name: 'replace_json', description: 'Replace file', inputSchema: '{}', execute: vi.fn() },
        { name: 'modify_json', description: 'Modify file', inputSchema: '{}', execute: vi.fn() },
      ]),
    );

    await expect(
      loop.run({
        history: [],
        prompt: '创建商机查询接口并绑定列表页',
        model: 'demo-model',
        thinkingEnabled: false,
        requestExecutionConfirmation: async () => 'confirmed',
      }),
    ).resolves.toBe('');

    const pageRequest = capturedRequests.find((entry) =>
      entry.messages.some(
        (message) =>
          message.role === 'user' &&
          message.content.includes('"task-page-list"') &&
          message.content.includes('api-query-file'),
      ),
    );

    expect(pageRequest).toBeTruthy();
    expect(
      pageRequest?.messages.some(
        (message) =>
          message.role === 'user' &&
          message.content.includes('callGateway.gatewayFileId') &&
          message.content.includes('api-query-file'),
      ),
    ).toBe(true);
    expect(createFile).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        docType: 'page',
        content: expect.objectContaining({
          methods: expect.objectContaining({
            query: expect.objectContaining({
              body: expect.arrayContaining([
                expect.objectContaining({
                  type: 'callGateway',
                  gatewayFileId: 'api-query-file',
                }),
              ]),
            }),
          }),
        }),
      }),
    );
  });

  it('repairs malformed specialist tool JSON before failing the task', async () => {
    const createFile = vi.fn(async () => ({
      summary: 'Created opportunityList.page.json',
      output: {
        file: { fileId: 'page-file', name: 'opportunityList.page.json', docType: 'page' },
      },
    }));
    const client = createStreamingClient([
      '<execution_plan>\n{"summary":"准备创建商机页面。","tasks":[{"id":"task-page-list","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityList.page.json","purpose":"补列表页","acceptanceCriteria":["存在商机列表页文档"]}]}\n</execution_plan>',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityList","content":{"methods":{"formatName":{"type":"JSFunction","params":["record"],"body":"return record.name;\nreturn record.code;"}}}}\n</tool>',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityList","content":{"methods":{"formatName":{"type":"JSFunction","params":["record"],"body":"return record.name;\\nreturn record.code;"}}}}\n</tool>',
      '页面任务已完成。',
    ]);
    const loop = createLoop(
      client,
      new ToolRegistry([]),
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'create_json_file',
          description: 'Create file',
          inputSchema: '{}',
          execute: createFile,
        },
        { name: 'replace_json', description: 'Replace file', inputSchema: '{}', execute: vi.fn() },
        { name: 'modify_json', description: 'Modify file', inputSchema: '{}', execute: vi.fn() },
      ]),
    );
    const statuses: string[] = [];

    await expect(
      loop.run({
        history: [],
        prompt: '创建商机管理系统',
        model: 'demo-model',
        thinkingEnabled: false,
        requestExecutionConfirmation: async () => 'confirmed',
        onEvent: (event) => {
          if (event.type === 'status') {
            statuses.push(event.message);
          }
        },
      }),
    ).resolves.toBe('');

    expect(statuses).toContain('Repairing specialist response');
    expect(createFile).toHaveBeenCalledTimes(1);
    expect(createFile).toHaveBeenCalledWith(
      expect.objectContaining({
        docType: 'page',
        baseName: 'opportunityList',
        content: expect.objectContaining({
          methods: expect.objectContaining({
            formatName: expect.objectContaining({
              body: 'return record.name;\nreturn record.code;',
            }),
          }),
        }),
      }),
    );
  });

  it('lets page specialists read component contracts before creating PageSchema files', async () => {
    const client = createStreamingClient([
      '<execution_plan>\n{"summary":"准备创建商机列表页。","tasks":[{"id":"task-page-list","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityList.page.json","purpose":"补列表页","acceptanceCriteria":["存在符合 PageSchema 的商机列表页"]}]}\n</execution_plan>',
      '<tool name="read_component_contracts">\n{"componentTypes":["Container","Table"]}\n</tool>',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityList","content":{"name":"opportunityList","body":[{"component":"Container","children":[{"component":"Table","props":{"dataSource":"{{ state.tableData }}"},"columns":[] }]}]}}\n</tool>',
      '页面任务已完成。',
    ]);
    const readContracts = vi.fn(async () => ({
      summary: 'Read 2 page component contract(s)',
      output: {
        contracts: [{ componentType: 'Container' }, { componentType: 'Table' }],
        missingComponentTypes: [],
      },
    }));
    const createFile = vi.fn(async () => ({
      summary: 'Created opportunityList.page.json',
      output: {
        file: { fileId: 'page-file', name: 'opportunityList.page.json', docType: 'page' },
      },
    }));
    const loop = createLoop(
      client,
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      ]),
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'read_component_contracts',
          description: 'Read contracts',
          inputSchema: '{}',
          execute: readContracts,
        },
        {
          name: 'create_json_file',
          description: 'Create file',
          inputSchema: '{}',
          execute: createFile,
        },
      ]),
    );

    await expect(
      loop.run({
        history: [],
        prompt: '创建商机列表页',
        model: 'demo-model',
        thinkingEnabled: false,
        requestExecutionConfirmation: async () => 'confirmed',
      }),
    ).resolves.toBe('');

    expect(readContracts).toHaveBeenCalledWith({ componentTypes: ['Container', 'Table'] });
    expect(createFile).toHaveBeenCalledTimes(1);
  });

  it('repairs an invalid execution plan instead of failing the whole turn immediately', async () => {
    const client = createStreamingClient([
      '<execution_plan>\nsummary: 准备创建商机页面\ninvalid\n</execution_plan>',
      '<execution_plan>\n{"summary":"准备创建商机页面。","tasks":[{"id":"task-page-list","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityList.page.json","purpose":"补列表页","acceptanceCriteria":["存在商机列表页文档"]}]}\n</execution_plan>',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityList","content":{"name":"opportunityList"}}\n</tool>',
      '页面任务已完成。',
    ]);
    const createFile = vi.fn(async () => ({
      summary: 'Created opportunityList.page.json',
      output: {
        file: { fileId: 'page-file', name: 'opportunityList.page.json', docType: 'page' },
      },
    }));
    const plannerTools = new ToolRegistry([
      { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
      { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
    ]);
    const executionTools = new ToolRegistry([
      { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
      { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      {
        name: 'create_json_file',
        description: 'Create file',
        inputSchema: '{}',
        execute: createFile,
      },
      { name: 'replace_json', description: 'Replace file', inputSchema: '{}', execute: vi.fn() },
      { name: 'modify_json', description: 'Modify file', inputSchema: '{}', execute: vi.fn() },
      { name: 'delete_json_file', description: 'Delete file', inputSchema: '{}', execute: vi.fn() },
    ]);
    const statuses: string[] = [];
    const loop = createLoop(client, plannerTools, executionTools);

    await expect(
      loop.run({
        history: [],
        prompt: '创建商机管理系统',
        model: 'demo-model',
        thinkingEnabled: false,
        requestExecutionConfirmation: async () => 'confirmed',
        onEvent: (event) => {
          if (event.type === 'status') {
            statuses.push(event.message);
          }
        },
      }),
    ).resolves.toBe('');

    expect(statuses).toContain('Repairing execution plan');
    expect(createFile).toHaveBeenCalledTimes(1);
  });

  it('forces specialists to execute a mutating tool instead of only replying with text', async () => {
    const client = createStreamingClient([
      '<execution_plan>\n{"summary":"准备创建商机页面。","tasks":[{"id":"task-page-list","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityList.page.json","purpose":"补列表页","acceptanceCriteria":["存在商机列表页文档"]}]}\n</execution_plan>',
      '我已经完成页面文档创建。',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityList","content":{"name":"opportunityList"}}\n</tool>',
      '页面任务已完成。',
    ]);
    const createFile = vi.fn(async () => ({
      summary: 'Created opportunityList.page.json',
      output: {
        file: { fileId: 'page-file', name: 'opportunityList.page.json', docType: 'page' },
      },
    }));
    const statuses: string[] = [];
    const loop = createLoop(
      client,
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      ]),
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'create_json_file',
          description: 'Create file',
          inputSchema: '{}',
          execute: createFile,
        },
        { name: 'replace_json', description: 'Replace file', inputSchema: '{}', execute: vi.fn() },
        { name: 'modify_json', description: 'Modify file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'delete_json_file',
          description: 'Delete file',
          inputSchema: '{}',
          execute: vi.fn(),
        },
      ]),
    );

    await expect(
      loop.run({
        history: [],
        prompt: '创建商机管理系统',
        model: 'demo-model',
        thinkingEnabled: false,
        requestExecutionConfirmation: async () => 'confirmed',
        onEvent: (event) => {
          if (event.type === 'status') {
            statuses.push(event.message);
          }
        },
      }),
    ).resolves.toBe('');

    expect(statuses).toContain('Repairing specialist response');
    expect(createFile).toHaveBeenCalledTimes(1);
  });

  it('lets specialists recover from patch_json failure by rereading and falling back to replace_json', async () => {
    const client = createStreamingClient([
      '<execution_plan>\n{"summary":"准备修改商机页面。","tasks":[{"id":"task-page-form","owner":"page-specialist","action":"modify","docType":"page","fileName":"opportunityForm.page.json","purpose":"补合同字段","acceptanceCriteria":["表单页包含合同字段"]}]}\n</execution_plan>',
      '<tool name="patch_json">\n{"name":"opportunityForm.page.json","operations":[{"op":"replace","path":"$.fields.contract","value":{"name":"contract"}}]}\n</tool>',
      '<tool name="read_json">\n{"name":"opportunityForm.page.json"}\n</tool>',
      '<tool name="replace_json">\n{"name":"opportunityForm.page.json","content":{"name":"opportunityForm","fields":[{"name":"contract"}]}}\n</tool>',
      '页面任务已完成。',
    ]);
    const patchJson = vi.fn(async () => {
      throw new Error(
        'patch_json replace $.fields.contract: Final object segment can only be used on objects',
      );
    });
    const readJson = vi.fn(async () => ({
      summary: 'Read opportunityForm.page.json',
      output: {
        file: { fileId: 'page-file', name: 'opportunityForm.page.json', docType: 'page' },
        content: { name: 'opportunityForm', fields: [] },
      },
    }));
    const replaceJson = vi.fn(async () => ({
      summary: 'Replaced opportunityForm.page.json',
      output: {
        file: { fileId: 'page-file', name: 'opportunityForm.page.json', docType: 'page' },
      },
    }));
    const statuses: string[] = [];
    const loop = createLoop(
      client,
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      ]),
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: readJson },
        {
          name: 'create_json_file',
          description: 'Create file',
          inputSchema: '{}',
          execute: vi.fn(),
        },
        { name: 'patch_json', description: 'Patch file', inputSchema: '{}', execute: patchJson },
        {
          name: 'replace_json',
          description: 'Replace file',
          inputSchema: '{}',
          execute: replaceJson,
        },
        { name: 'modify_json', description: 'Modify file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'delete_json_file',
          description: 'Delete file',
          inputSchema: '{}',
          execute: vi.fn(),
        },
      ]),
    );

    await expect(
      loop.run({
        history: [],
        prompt: '给商机表单补合同字段',
        model: 'demo-model',
        thinkingEnabled: false,
        requestExecutionConfirmation: async () => 'confirmed',
        onEvent: (event) => {
          if (event.type === 'status') {
            statuses.push(event.message);
          }
        },
      }),
    ).resolves.toBe('');

    expect(patchJson).toHaveBeenCalledTimes(1);
    expect(readJson).toHaveBeenCalledTimes(1);
    expect(replaceJson).toHaveBeenCalledTimes(1);
    expect(statuses).toContain('Repairing specialist response');
  });

  it('lets create tasks recover from duplicate create_json_file by rereading and switching tools', async () => {
    const client = createStreamingClient([
      '<execution_plan>\n{"summary":"准备创建商机表单页。","tasks":[{"id":"task-page-form","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityForm.page.json","purpose":"补表单页","acceptanceCriteria":["存在商机表单页文档"]}]}\n</execution_plan>',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityForm","content":{"name":"opportunityForm"}}\n</tool>',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityForm","content":{"name":"opportunityForm","title":"商机表单"}}\n</tool>',
      '<tool name="read_json">\n{"name":"opportunityForm.page.json"}\n</tool>',
      '<tool name="replace_json">\n{"name":"opportunityForm.page.json","content":{"name":"opportunityForm","title":"商机表单"}}\n</tool>',
      '页面任务已完成。',
    ]);
    const createFile = vi
      .fn()
      .mockResolvedValueOnce({
        summary: 'Created opportunityForm.page.json',
        output: {
          file: { fileId: 'page-file', name: 'opportunityForm.page.json', docType: 'page' },
        },
      })
      .mockRejectedValueOnce(
        new Error(
          'Supported JSON document already exists: opportunityForm.page.json. Use replace_json or modify_json instead.',
        ),
      );
    const readJson = vi.fn(async () => ({
      summary: 'Read opportunityForm.page.json',
      output: {
        file: { fileId: 'page-file', name: 'opportunityForm.page.json', docType: 'page' },
        content: { name: 'opportunityForm' },
      },
    }));
    const replaceJson = vi.fn(async () => ({
      summary: 'Replaced opportunityForm.page.json',
      output: {
        file: { fileId: 'page-file', name: 'opportunityForm.page.json', docType: 'page' },
      },
    }));
    const statuses: string[] = [];
    const loop = createLoop(
      client,
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      ]),
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: readJson },
        {
          name: 'create_json_file',
          description: 'Create file',
          inputSchema: '{}',
          execute: createFile,
        },
        { name: 'patch_json', description: 'Patch file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'replace_json',
          description: 'Replace file',
          inputSchema: '{}',
          execute: replaceJson,
        },
        { name: 'modify_json', description: 'Modify file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'delete_json_file',
          description: 'Delete file',
          inputSchema: '{}',
          execute: vi.fn(),
        },
      ]),
    );

    await expect(
      loop.run({
        history: [],
        prompt: '创建商机表单页',
        model: 'demo-model',
        thinkingEnabled: false,
        requestExecutionConfirmation: async () => 'confirmed',
        onEvent: (event) => {
          if (event.type === 'status') {
            statuses.push(event.message);
          }
        },
      }),
    ).resolves.toBe('');

    expect(createFile).toHaveBeenCalledTimes(2);
    expect(readJson).toHaveBeenCalledTimes(1);
    expect(replaceJson).toHaveBeenCalledTimes(1);
    expect(statuses).toContain('Repairing specialist response');
  });

  it('lets create tasks recover when the first create_json_file already conflicts with an existing file', async () => {
    const client = createStreamingClient([
      '<execution_plan>\n{"summary":"准备补机会审批接口。","tasks":[{"id":"task-api-approval","owner":"api-specialist","action":"create","docType":"api","fileName":"opportunity-submit.api.json","purpose":"补审批接口","acceptanceCriteria":["接口文档包含审批相关动作"]}]}\n</execution_plan>',
      '<tool name="create_json_file">\n{"docType":"api","baseName":"opportunity-submit","content":{"id":"opportunity-submit","name":"opportunitySubmit","type":"api-gateway","meta":{"taskType":"P","routeUrl":"/opportunity/submit","requestBodyType":"obj","exitWhenError":false,"logLevel":1},"nodes":[],"edges":[]}}\n</tool>',
      '<tool name="read_json">\n{"name":"opportunity-submit.api.json"}\n</tool>',
      '<tool name="replace_json">\n{"name":"opportunity-submit.api.json","content":{"id":"opportunity-submit","name":"opportunitySubmit","type":"api-gateway","meta":{"taskType":"P","routeUrl":"/opportunity/submit","requestBodyType":"obj","exitWhenError":false,"logLevel":1},"nodes":[],"edges":[]}}\n</tool>',
      '接口任务已完成。',
    ]);
    const createFile = vi
      .fn()
      .mockRejectedValue(
        new Error(
          'Supported JSON document already exists: opportunity-submit.api.json. Use replace_json or modify_json instead.',
        ),
      );
    const readJson = vi.fn(async () => ({
      summary: 'Read opportunity-submit.api.json',
      output: {
        file: { fileId: 'api-file', name: 'opportunity-submit.api.json', docType: 'api' },
        content: {
          id: 'opportunity-submit',
          name: 'opportunitySubmit',
          type: 'api-gateway',
          meta: { taskType: 'P', routeUrl: '/opportunity/submit' },
          nodes: [],
          edges: [],
        },
      },
    }));
    const replaceJson = vi.fn(async () => ({
      summary: 'Replaced opportunity-submit.api.json',
      output: { file: { fileId: 'api-file', name: 'opportunity-submit.api.json', docType: 'api' } },
    }));
    const statuses: string[] = [];
    const loop = createLoop(
      client,
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      ]),
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: readJson },
        {
          name: 'create_json_file',
          description: 'Create file',
          inputSchema: '{}',
          execute: createFile,
        },
        { name: 'patch_json', description: 'Patch file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'replace_json',
          description: 'Replace file',
          inputSchema: '{}',
          execute: replaceJson,
        },
        { name: 'modify_json', description: 'Modify file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'delete_json_file',
          description: 'Delete file',
          inputSchema: '{}',
          execute: vi.fn(),
        },
      ]),
    );

    await expect(
      loop.run({
        history: [],
        prompt: '给商机接口补审批能力',
        model: 'demo-model',
        thinkingEnabled: false,
        requestExecutionConfirmation: async () => 'confirmed',
        onEvent: (event) => {
          if (event.type === 'status') {
            statuses.push(event.message);
          }
        },
      }),
    ).resolves.toBe('');

    expect(createFile).toHaveBeenCalledTimes(1);
    expect(readJson).toHaveBeenCalledTimes(1);
    expect(replaceJson).toHaveBeenCalledTimes(1);
    expect(statuses).toContain('Repairing specialist response');
  });

  it('lets specialists recover when replace_json content is not a JSON object', async () => {
    const client = createStreamingClient([
      '<execution_plan>\n{"summary":"准备补详情页。","tasks":[{"id":"task-page-detail","owner":"page-specialist","action":"modify","docType":"page","fileName":"opportunityDetail.page.json","purpose":"补详情页结构","acceptanceCriteria":["详情页存在完整对象内容"]}]}\n</execution_plan>',
      '<tool name="read_json">\n{"name":"opportunityDetail.page.json"}\n</tool>',
      '<tool name="replace_json">\n{"name":"opportunityDetail.page.json","content":[{"name":"detail"}]}\n</tool>',
      '<tool name="replace_json">\n{"name":"opportunityDetail.page.json","content":{"name":"opportunityDetail","components":[]}}\n</tool>',
      '页面任务已完成。',
    ]);
    const readJson = vi.fn(async () => ({
      summary: 'Read opportunityDetail.page.json',
      output: {
        file: {
          fileId: 'page-detail-file',
          name: 'opportunityDetail.page.json',
          docType: 'page',
        },
        content: { name: 'opportunityDetail', components: [] },
      },
    }));
    const replaceJson = vi
      .fn()
      .mockRejectedValueOnce(new Error('replace_json content must be a JSON object'))
      .mockResolvedValueOnce({
        summary: 'Replaced opportunityDetail.page.json',
        output: {
          file: {
            fileId: 'page-detail-file',
            name: 'opportunityDetail.page.json',
            docType: 'page',
          },
        },
      });
    const statuses: string[] = [];
    const loop = createLoop(
      client,
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      ]),
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: readJson },
        {
          name: 'create_json_file',
          description: 'Create file',
          inputSchema: '{}',
          execute: vi.fn(),
        },
        { name: 'patch_json', description: 'Patch file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'replace_json',
          description: 'Replace file',
          inputSchema: '{}',
          execute: replaceJson,
        },
        { name: 'modify_json', description: 'Modify file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'delete_json_file',
          description: 'Delete file',
          inputSchema: '{}',
          execute: vi.fn(),
        },
      ]),
    );

    await expect(
      loop.run({
        history: [],
        prompt: '补充商机详情页',
        model: 'demo-model',
        thinkingEnabled: false,
        requestExecutionConfirmation: vi.fn(async () => 'confirmed' as const),
        onEvent(event) {
          if (event.type === 'status') {
            statuses.push(event.message);
          }
        },
      }),
    ).resolves.toBe('');

    expect(readJson).toHaveBeenCalledTimes(1);
    expect(replaceJson).toHaveBeenCalledTimes(2);
    expect(statuses).toContain('Repairing specialist response');
  });

  it('cancels without executing writes when execution plan is rejected', async () => {
    const client = createStreamingClient([
      '<execution_plan>\n{"summary":"准备删除页面文档。","tasks":[{"id":"task-delete-page","owner":"cleanup-specialist","action":"delete","docType":"page","fileName":"orders.page.json","purpose":"删除旧页面","acceptanceCriteria":["删除 orders.page.json"]}]}\n</execution_plan>',
    ]);
    const deleteToolExecute = vi.fn();
    const executionTools = new ToolRegistry([
      { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
      { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      {
        name: 'delete_json_file',
        description: 'Delete file',
        inputSchema: '{}',
        execute: deleteToolExecute,
      },
    ]);

    const loop = createLoop(
      client,
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      ]),
      executionTools,
    );

    await expect(
      loop.run({
        history: [],
        prompt: '删除订单页面',
        model: 'demo-model',
        thinkingEnabled: false,
        requestExecutionConfirmation: async () => 'cancelled',
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(deleteToolExecute).not.toHaveBeenCalled();
  });

  it('streams assistant text chunks before the final done event for read-only answers', async () => {
    const client = createStreamingClient([['已检查当前文档。', ' 当前没有可继续分析的内容。']]);
    const loop = createLoop(client, new ToolRegistry([]), new ToolRegistry([]));
    const deltas: string[] = [];

    await expect(
      loop.run({
        history: [],
        prompt: '只分析当前状态',
        model: 'demo-model',
        thinkingEnabled: false,
        onEvent: (event) => {
          if (event.type === 'assistant_delta') {
            deltas.push(event.delta);
          }
        },
      }),
    ).resolves.toBe('已检查当前文档。 当前没有可继续分析的内容。');

    expect(deltas.length).toBeGreaterThan(0);
  });

  it('does not leak low-signal assistant fragments like isolated 用户 during streaming', async () => {
    const client = createStreamingClient([
      ['用户', '要求继续规划。', '\n\n请先确认要继续补哪些字段。'],
    ]);
    const loop = createLoop(client, new ToolRegistry([]), new ToolRegistry([]));
    const deltas: string[] = [];

    await expect(
      loop.run({
        history: [],
        prompt: '继续',
        model: 'demo-model',
        thinkingEnabled: false,
        onEvent: (event) => {
          if (event.type === 'assistant_delta') {
            deltas.push(event.delta);
          }
        },
      }),
    ).resolves.toBe('请先确认要继续补哪些字段。');

    expect(deltas.join('')).toBe('请先确认要继续补哪些字段。');
    expect(deltas.join('')).not.toContain('用户');
  });

  it('repairs planner responses that contain only internal meta text and continues the turn', async () => {
    const client = createStreamingClient(['用户', '请先说明你要继续修改哪个文档或字段。']);
    const statuses: string[] = [];
    const loop = createLoop(client, new ToolRegistry([]), new ToolRegistry([]));

    await expect(
      loop.run({
        history: [],
        prompt: '继续',
        model: 'demo-model',
        thinkingEnabled: false,
        onEvent: (event) => {
          if (event.type === 'status') {
            statuses.push(event.message);
          }
        },
      }),
    ).resolves.toBe('请先说明你要继续修改哪个文档或字段。');

    expect(statuses).toContain('Repairing planner response');
  });

  it('feeds read-only tool errors back into planning and still allows a final answer', async () => {
    const client = createStreamingClient([
      '<tool name="read_json">\n{"fileId":"missing"}\n</tool>',
      '当前没有找到目标文档，你可以直接让我新建相关页面、Gateway 或模型文件。',
    ]);
    const readJson = vi.fn(async () => {
      throw new Error('Supported JSON document not found: missing');
    });
    const loop = createLoop(
      client,
      new ToolRegistry([
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: readJson },
      ]),
      new ToolRegistry([]),
    );

    await expect(
      loop.run({
        history: [],
        prompt: 'Read missing file',
        model: 'demo-model',
        thinkingEnabled: true,
      }),
    ).resolves.toContain('没有找到目标文档');
  });

  it('emits visible thought events tagged by planner and specialists', async () => {
    const client = createStreamingClient([
      '<think>先看看当前有没有相关文档</think>\n<tool name="list_files">\n{"docType":"page"}\n</tool>',
      '<execution_plan>\n{"summary":"准备创建商机页面。","tasks":[{"id":"task-page-list","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityList.page.json","purpose":"补列表页","acceptanceCriteria":["存在商机列表页文档"]}]}\n</execution_plan>',
      '<think>先创建页面文档</think>\n<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityList","content":{"name":"opportunityList"}}\n</tool>',
      '页面任务已完成。',
    ]);
    const thoughtEvents: Array<{ role?: string; delta?: string }> = [];
    const loop = createLoop(
      client,
      new ToolRegistry([
        {
          name: 'list_files',
          description: 'List files',
          inputSchema: '{}',
          execute: vi.fn(async () => ({
            summary: 'Found 0 supported file(s)',
            output: { files: [] },
          })),
        },
      ]),
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'create_json_file',
          description: 'Create file',
          inputSchema: '{}',
          execute: vi.fn(async () => ({
            summary: 'Created opportunityList.page.json',
            output: {
              file: { fileId: 'page-file', name: 'opportunityList.page.json', docType: 'page' },
            },
          })),
        },
        { name: 'replace_json', description: 'Replace file', inputSchema: '{}', execute: vi.fn() },
        { name: 'modify_json', description: 'Modify file', inputSchema: '{}', execute: vi.fn() },
      ]),
    );

    await expect(
      loop.run({
        history: [],
        prompt: '创建商机管理系统',
        model: 'demo-model',
        thinkingEnabled: false,
        requestExecutionConfirmation: async () => 'confirmed',
        onEvent: (event) => {
          if (event.type === 'thought_delta') {
            thoughtEvents.push({ role: event.agentRole, delta: event.delta });
          }
        },
      }),
    ).resolves.toBe('');

    expect(
      thoughtEvents.some(
        (event) => event.role === 'planner' && event.delta?.includes('先看看当前有没有相关文档'),
      ),
    ).toBe(true);
    expect(
      thoughtEvents.some(
        (event) => event.role === 'page-specialist' && event.delta?.includes('先创建页面文档'),
      ),
    ).toBe(true);
  });

  it('batches consecutive cleanup delete tasks into one delete_json_file call', async () => {
    const client = createStreamingClient([
      '<execution_plan>\n{"summary":"准备删除旧文件。","tasks":[{"id":"task-delete-page","owner":"cleanup-specialist","action":"delete","docType":"page","fileName":"opportunityList.page.json","purpose":"删除旧列表页","acceptanceCriteria":["删除 opportunityList.page.json"]},{"id":"task-delete-api","owner":"cleanup-specialist","action":"delete","docType":"api","fileName":"opportunityList.api.json","purpose":"删除旧接口","acceptanceCriteria":["删除 opportunityList.api.json"]},{"id":"task-verify-empty","owner":"cleanup-specialist","action":"delete","docType":"page","fileName":"(none)","purpose":"验证工作区已清空","acceptanceCriteria":["工作区为空"]}]}\n</execution_plan>',
    ]);
    const deleteToolExecute = vi.fn(async () => ({
      summary: '已删除 2 个文档',
      output: {
        files: [
          { fileId: 'page-file', name: 'opportunityList.page.json', docType: 'page' },
          { fileId: 'api-file', name: 'opportunityList.api.json', docType: 'api' },
        ],
      },
    }));
    const loop = createLoop(
      client,
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      ]),
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
        {
          name: 'delete_json_file',
          description: 'Delete file',
          inputSchema: '{}',
          execute: deleteToolExecute,
        },
      ]),
    );

    await expect(
      loop.run({
        history: [],
        prompt: '删除全部旧文件',
        model: 'demo-model',
        thinkingEnabled: false,
        requestExecutionConfirmation: async () => 'confirmed',
      }),
    ).resolves.toBe('');

    expect(deleteToolExecute).toHaveBeenCalledTimes(1);
    expect(deleteToolExecute).toHaveBeenCalledWith({
      names: [
        'opportunityList.page.json',
        'opportunityList.api.json',
      ],
    });
  });

  it('keeps prepared attachment user content in local planner conversation across tool rounds', async () => {
    const capturedRequests: Array<{ messages: Array<{ role: string; content: string }> }> = [];
    const client: AgentChatClient = {
      chatStream: vi.fn(async function* (request) {
        capturedRequests.push({
          messages: request.messages.map((message) => ({
            role: message.role,
            content: message.content,
          })),
        });
        if (capturedRequests.length === 1) {
          yield {
            preparedUserMessage:
              '生成附件里的工程\n\nAttached document excerpts:\n\n[Attached Document: brief.docx]\n待办事项跟踪管理系统需求描述',
          };
          yield {
            delta: '<tool name="list_files">\n{}\n</tool>',
          };
          return;
        }
        yield {
          delta: '我已根据附件里的待办事项跟踪管理系统需求继续规划。',
        };
      }),
    };
    const listFiles = vi.fn(async () => ({
      summary: 'Found 0 supported file(s)',
      output: { files: [] },
    }));
    const loop = createLoop(
      client,
      new ToolRegistry([
        { name: 'list_files', description: 'List files', inputSchema: '{}', execute: listFiles },
        { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      ]),
      new ToolRegistry([]),
    );

    await expect(
      loop.run({
        history: [],
        prompt: '生成附件里的工程',
        attachments: [
          {
            id: 'doc-1',
            kind: 'document',
            name: 'brief.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            sizeBytes: 128,
            dataUrl:
              'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,Zm9v',
          },
        ],
        model: 'demo-model',
        thinkingEnabled: false,
      }),
    ).resolves.toContain('待办事项跟踪管理系统需求');

    expect(capturedRequests).toHaveLength(2);
    expect(
      capturedRequests[1]?.messages.some(
        (message) =>
          message.role === 'user' && message.content.includes('Attached document excerpts:'),
      ),
    ).toBe(true);
    expect(
      capturedRequests[1]?.messages.some(
        (message) =>
          message.role === 'user' && message.content.includes('待办事项跟踪管理系统需求描述'),
      ),
    ).toBe(true);
  });
});
