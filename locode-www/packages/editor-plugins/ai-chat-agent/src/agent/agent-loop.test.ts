import { describe, expect, it, vi } from 'vitest';
import { AgentLoop, type AgentChatClient } from './agent-loop';
import { SkillRegistry } from '../skills/registry';
import { ToolRegistry } from '../tools/registry';

function createStreamingClient(responses: Array<string | string[]>): AgentChatClient {
  return {
    chatStream: vi.fn(async function* () {
      const next = responses.shift() ?? '';
      const chunks = Array.isArray(next) ? next : [next];
      for (const chunk of chunks) {
        yield { delta: chunk };
      }
    }),
  };
}

function createLoop(client: AgentChatClient, plannerTools: ToolRegistry, executionTools: ToolRegistry) {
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
      '<execution_plan>\n{"summary":"准备创建商机列表与模型文档。","tasks":[{"id":"task-page-list","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityList.page.json.txt","purpose":"补列表页","acceptanceCriteria":["存在商机列表页文档"]},{"id":"task-model-core","owner":"model-specialist","action":"create","docType":"model","fileName":"opportunity.model.json.txt","purpose":"补商机模型","acceptanceCriteria":["存在商机模型文档"]}]}\n</execution_plan>',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityList","content":{"name":"opportunityList"}}\n</tool>',
      '页面任务已完成。',
      '<tool name="create_json_file">\n{"docType":"model","baseName":"opportunity","content":{"name":"opportunity"}}\n</tool>',
      '模型任务已完成。',
    ]);
    const listFiles = vi.fn(async () => ({
      summary: 'Found 0 supported file(s)',
      output: { files: [] },
    }));
    const createFile = vi
      .fn()
      .mockResolvedValueOnce({
        summary: 'Created opportunityList.page.json.txt',
        output: { file: { fileId: 'page-file', name: 'opportunityList.page.json.txt', docType: 'page' } },
      })
      .mockResolvedValueOnce({
        summary: 'Created opportunity.model.json.txt',
        output: { file: { fileId: 'model-file', name: 'opportunity.model.json.txt', docType: 'model' } },
      });

    const plannerTools = new ToolRegistry([
      { name: 'list_files', description: 'List files', inputSchema: '{}', execute: listFiles },
      { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
    ]);
    const executionTools = new ToolRegistry([
      { name: 'list_files', description: 'List files', inputSchema: '{}', execute: listFiles },
      { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      { name: 'create_json_file', description: 'Create file', inputSchema: '{}', execute: createFile },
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
        summary: '准备创建商机列表与模型文档。',
        tasks: expect.arrayContaining([
          expect.objectContaining({ owner: 'page-specialist', fileName: 'opportunityList.page.json.txt' }),
          expect.objectContaining({ owner: 'model-specialist', fileName: 'opportunity.model.json.txt' }),
        ]),
      }),
    );
    expect(createFile).toHaveBeenCalledTimes(2);
    expect(roles).toContain('planner');
    expect(roles).toContain('page-specialist');
    expect(roles).toContain('model-specialist');
    expect(events).toContain('done');
  });

  it('repairs an invalid execution plan instead of failing the whole turn immediately', async () => {
    const client = createStreamingClient([
      '<execution_plan>\nsummary: 准备创建商机页面\ninvalid\n</execution_plan>',
      '<execution_plan>\n{"summary":"准备创建商机页面。","tasks":[{"id":"task-page-list","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityList.page.json.txt","purpose":"补列表页","acceptanceCriteria":["存在商机列表页文档"]}]}\n</execution_plan>',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityList","content":{"name":"opportunityList"}}\n</tool>',
      '页面任务已完成。',
    ]);
    const createFile = vi.fn(async () => ({
      summary: 'Created opportunityList.page.json.txt',
      output: { file: { fileId: 'page-file', name: 'opportunityList.page.json.txt', docType: 'page' } },
    }));
    const plannerTools = new ToolRegistry([
      { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
      { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
    ]);
    const executionTools = new ToolRegistry([
      { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
      { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      { name: 'create_json_file', description: 'Create file', inputSchema: '{}', execute: createFile },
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
      '<execution_plan>\n{"summary":"准备创建商机页面。","tasks":[{"id":"task-page-list","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityList.page.json.txt","purpose":"补列表页","acceptanceCriteria":["存在商机列表页文档"]}]}\n</execution_plan>',
      '我已经完成页面文档创建。',
      '<tool name="create_json_file">\n{"docType":"page","baseName":"opportunityList","content":{"name":"opportunityList"}}\n</tool>',
      '页面任务已完成。',
    ]);
    const createFile = vi.fn(async () => ({
      summary: 'Created opportunityList.page.json.txt',
      output: { file: { fileId: 'page-file', name: 'opportunityList.page.json.txt', docType: 'page' } },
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
        { name: 'create_json_file', description: 'Create file', inputSchema: '{}', execute: createFile },
        { name: 'replace_json', description: 'Replace file', inputSchema: '{}', execute: vi.fn() },
        { name: 'modify_json', description: 'Modify file', inputSchema: '{}', execute: vi.fn() },
        { name: 'delete_json_file', description: 'Delete file', inputSchema: '{}', execute: vi.fn() },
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

  it('cancels without executing writes when execution plan is rejected', async () => {
    const client = createStreamingClient([
      '<execution_plan>\n{"summary":"准备删除页面文档。","tasks":[{"id":"task-delete-page","owner":"cleanup-specialist","action":"delete","docType":"page","fileName":"orders.page.json.txt","purpose":"删除旧页面","acceptanceCriteria":["删除 orders.page.json.txt"]}]}\n</execution_plan>',
    ]);
    const deleteToolExecute = vi.fn();
    const executionTools = new ToolRegistry([
      { name: 'list_files', description: 'List files', inputSchema: '{}', execute: vi.fn() },
      { name: 'read_json', description: 'Read file', inputSchema: '{}', execute: vi.fn() },
      { name: 'delete_json_file', description: 'Delete file', inputSchema: '{}', execute: deleteToolExecute },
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
    const loop = createLoop(
      client,
      new ToolRegistry([]),
      new ToolRegistry([]),
    );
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
    const client = createStreamingClient([['用户', '要求继续规划。', '\n\n请先确认要继续补哪些字段。']]);
    const loop = createLoop(
      client,
      new ToolRegistry([]),
      new ToolRegistry([]),
    );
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
    const client = createStreamingClient([
      '用户',
      '请先说明你要继续修改哪个文档或字段。',
    ]);
    const statuses: string[] = [];
    const loop = createLoop(
      client,
      new ToolRegistry([]),
      new ToolRegistry([]),
    );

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
      '当前没有找到目标文档，你可以直接让我新建相关 shadow docs。',
    ]);
    const readJson = vi.fn(async () => {
      throw new Error('Supported txt JSON document not found: missing');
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
      '<execution_plan>\n{"summary":"准备创建商机页面。","tasks":[{"id":"task-page-list","owner":"page-specialist","action":"create","docType":"page","fileName":"opportunityList.page.json.txt","purpose":"补列表页","acceptanceCriteria":["存在商机列表页文档"]}]}\n</execution_plan>',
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
          execute: vi.fn(async () => ({ summary: 'Found 0 supported file(s)', output: { files: [] } })),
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
            summary: 'Created opportunityList.page.json.txt',
            output: { file: { fileId: 'page-file', name: 'opportunityList.page.json.txt', docType: 'page' } },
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

    expect(thoughtEvents.some((event) => event.role === 'planner' && event.delta?.includes('先看看当前有没有相关文档'))).toBe(true);
    expect(thoughtEvents.some((event) => event.role === 'page-specialist' && event.delta?.includes('先创建页面文档'))).toBe(true);
  });
});
