import type {
  AgentStreamEvent,
  RuntimeTool,
  ToolExecutionContext,
  ToolExecutionResult,
} from '../packages/core/src/browser.js';
import { admitRuntimeToolCall } from '../packages/core/src/browser.js';
import { describe, expect, it, vi } from 'vitest';
import {
  LOCODE_PAGE_WRITER_AGENT,
  createLocodePageWriterAgentProvider,
} from '../packages/locode-bridge/src/locodePageWriterAgent.js';
import {
  LOCODE_PAGE_CONTEXT_TOOL_NAME,
  LOCODE_PAGE_DELEGATE_TOOL_NAME,
  LOCODE_PAGE_READ_TARGET_TOOL_NAME,
  LOCODE_PAGE_SUBMIT_TOOL_NAME,
  createLocodePageRuntimeToolFactory,
  type LocodePageWorkOrder,
} from '../packages/locode-bridge/src/locodePageRuntimeTools.js';

describe('Locode page writer agent', () => {
  it('registers an object-submission page writer without arbitrary research or external writes', async () => {
    const provider = createLocodePageWriterAgentProvider({
      async listAgents() {
        return [];
      },
    });
    const agents = await provider.listAgents({ cwd: '/workspace', workspace: {} as never });
    const writer = agents.find((agent) => agent.name === LOCODE_PAGE_WRITER_AGENT);

    expect(writer).toMatchObject({
      access: 'write',
      maxTurns: 16,
      maxRunMs: 600_000,
      thinking: { effort: 'medium' },
      requirePageWorkflowMilestones: true,
    });
    expect(writer?.tools).toContain(LOCODE_PAGE_SUBMIT_TOOL_NAME);
    expect(writer?.tools).toContain('mcp__locode_page__validate');
    expect(writer?.tools).toContain('mcp__locode_page__diff');
    expect(writer?.tools).not.toContain('Write');
    expect(writer?.tools).not.toContain('Read');
    expect(writer?.tools).toContain(LOCODE_PAGE_READ_TARGET_TOOL_NAME);
    expect(writer?.tools).not.toContain('ReadMcpResource');
    expect(writer?.tools).not.toContain('ReadSkillResource');
    expect(writer?.tools).not.toContain('mcp__locode_artifact__stage');
    expect(writer?.tools).not.toContain('mcp__locode_artifact__commit');
    expect(writer?.firstWriteReminderTurn).toBeUndefined();
    expect(writer?.stallWithoutWriteTurn).toBeUndefined();
    expect(writer?.noProgressReminderTurns).toBeUndefined();
    expect(writer?.noProgressStopTurns).toBeUndefined();
  });

  it('rejects an incomplete page work order before reading resources or starting a child', async () => {
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const readResource = vi.fn();
    const runSubagent = vi.fn();
    const result = await runTool(
      delegate,
      { work_order: { applicationId: 'app-1' } },
      {
        readResource,
        runSubagent,
      },
    );

    expect(result.isError).toBe(true);
    expect(result.errorCode).toBe('LOCODE_PAGE_WORK_ORDER_INCOMPLETE');
    expect(readResource).not.toHaveBeenCalled();
    expect(runSubagent).not.toHaveBeenCalled();
  });

  it('compiles a deterministic context pack once and launches a scoped page writer', async () => {
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const pageContext = tools.find((tool) => tool.name === LOCODE_PAGE_CONTEXT_TOOL_NAME)!;
    const readResource = vi.fn(async (uri: string) => ({
      content: [{ type: 'text', text: `contract for ${uri}\n${'x'.repeat(20_000)}` }],
    }));
    let childInput: Parameters<ToolExecutionContext['runSubagent']>[0] | undefined;
    const runSubagent = (input: Parameters<ToolExecutionContext['runSubagent']>[0]) => {
      childInput = input;
      return completedSubagent('page ready');
    };
    const workOrder = pageWorkOrder();
    const result = await runTool(
      delegate,
      { work_order: workOrder },
      {
        readResource,
        runSubagent,
      },
    );

    expect(result.isError).not.toBe(true);
    expect(childInput).toMatchObject({
      agentType: LOCODE_PAGE_WRITER_AGENT,
      access: 'write',
      writeScopes: [workOrder.page.path],
    });
    expect(childInput?.prompt).toContain(LOCODE_PAGE_CONTEXT_TOOL_NAME);
    expect(childInput?.prompt).toContain(workOrder.page.path);
    expect(childInput?.prompt).not.toContain('"fields"');
    expect(readResource.mock.calls.length).toBeGreaterThan(4);
    expect(readResource.mock.calls.length).toBeLessThanOrEqual(15);
    expect(result.data).toMatchObject({ targetPath: workOrder.page.path });
    const firstContext = await runTool(
      pageContext,
      {},
      { readResource, runSubagent, agentId: 'child-1' },
    );
    expect(firstContext.content).toContain('## Structured work order');
    expect(firstContext.content).toContain('"fileId": "page-list-1"');
    expect(firstContext.content).toContain('skill://locode-page/references/page-schema.md');
    expect(firstContext.content.length).toBeLessThanOrEqual(15_500);
    const repeatedContext = await runTool(
      pageContext,
      {},
      { readResource, runSubagent, agentId: 'child-1' },
    );
    expect(repeatedContext.data).toMatchObject({ cached: true });
  });

  it('submits PageSchema as an object through the existing atomic Write path', async () => {
    const written: unknown[] = [];
    const writeTool: RuntimeTool = {
      name: 'Write',
      description: 'test write',
      inputSchema: { type: 'object' },
      effects: { workspace: 'write' },
      async *execute(input) {
        yield* [];
        written.push(input);
        return { content: 'written', data: { originalWrite: true } };
      },
    };
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(writeTool);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const submit = tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
    expect(submit.inputSchema).toMatchObject({
      required: ['page'],
      additionalProperties: false,
    });
    const workOrder = pageWorkOrder();
    const contextOptions = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => completedSubagent('started'),
    };
    const delegated = await runTool(delegate, { work_order: workOrder }, contextOptions);
    expect(delegated.isError).not.toBe(true);
    const page = {
      id: workOrder.page.fileId,
      name: workOrder.page.name,
      moduleId: workOrder.page.moduleId,
      type: 'page',
      body: { type: 'Container', id: 'root', children: [] },
    };
    const result = await runTool(submit, { page }, { ...contextOptions, agentId: 'child-1' });

    expect(result.isError).not.toBe(true);
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({ file_path: workOrder.page.path });
    const content = (written[0] as { content: string }).content;
    expect(JSON.parse(content)).toEqual(page);
    expect(content).not.toContain('"_raw"');
    expect(result.data).toMatchObject({ submission: 1, repairsRemaining: 2 });
    const unbound = await runTool(submit, { page }, contextOptions);
    expect(unbound).toMatchObject({
      isError: true,
      errorCode: 'LOCODE_PAGE_WORK_ORDER_MISMATCH',
    });
  });

  it('reports precise submit-contract failures without accepting wrapper fields', () => {
    const submit = createLocodePageRuntimeToolFactory()
      .createTools(undefined)
      .find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
    const basePage = {
      id: 'page-1',
      name: '账号列表',
      moduleId: 'account-module',
      type: 'page',
      body: {},
    };
    const reject = (input: unknown) =>
      expect(() =>
        admitRuntimeToolCall({ id: 'submit-call', name: LOCODE_PAGE_SUBMIT_TOOL_NAME, input }, [
          submit,
        ]),
      ).toThrowError(expect.objectContaining({ code: 'TOOL_INPUT_SCHEMA_INVALID' }));

    reject({ page: JSON.stringify(basePage) });
    reject({ page: { ...basePage, body: undefined } });
    reject({ page: { ...basePage, type: 'api' } });
    reject({ path: '/workspace/账号.page.json', page: basePage });
    expect(() =>
      admitRuntimeToolCall(
        { id: 'valid-submit', name: LOCODE_PAGE_SUBMIT_TOOL_NAME, input: { page: basePage } },
        [submit],
      ),
    ).not.toThrow();
  });

  it('reads only the bound edit target once and rejects target reads in create mode', async () => {
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(undefined);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const readTarget = tools.find((tool) => tool.name === LOCODE_PAGE_READ_TARGET_TOOL_NAME)!;
    const editOrder = pageWorkOrder();
    editOrder.page.mode = 'edit';
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => completedSubagent('started'),
      readTextWithMetadata: vi.fn(async () => ({
        exists: true,
        content: '{"type":"page"}',
        encoding: 'utf8' as const,
        lineEndings: 'LF' as const,
      })),
    };
    await runTool(delegate, { work_order: editOrder }, options);
    const first = await runTool(readTarget, {}, { ...options, agentId: 'child-1' });
    const repeated = await runTool(readTarget, {}, { ...options, agentId: 'child-1' });
    expect(first.content).toBe('{"type":"page"}');
    expect(repeated.data).toMatchObject({ cached: true });
    expect(options.readTextWithMetadata).toHaveBeenCalledTimes(1);

    const createFactory = createLocodePageRuntimeToolFactory();
    const createTools = createFactory.createTools(undefined);
    await runTool(
      createTools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: pageWorkOrder() },
      options,
    );
    const denied = await runTool(
      createTools.find((tool) => tool.name === LOCODE_PAGE_READ_TARGET_TOOL_NAME)!,
      {},
      { ...options, agentId: 'child-1' },
    );
    expect(denied.errorCode).toBe('LOCODE_PAGE_TARGET_READ_NOT_ALLOWED');
  });

  it('binds submissions to the work order and stops after two repair submissions', async () => {
    const writeTool: RuntimeTool = {
      name: 'Write',
      description: 'test write',
      inputSchema: { type: 'object' },
      effects: { workspace: 'write' },
      async *execute() {
        yield* [];
        return { content: 'written' };
      },
    };
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(writeTool);
    const delegate = tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
    const submit = tools.find((tool) => tool.name === LOCODE_PAGE_SUBMIT_TOOL_NAME)!;
    const workOrder = pageWorkOrder();
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => completedSubagent('started'),
    };
    const delegated = await runTool(delegate, { work_order: workOrder }, options);
    expect(delegated.isError).not.toBe(true);
    const page = {
      id: workOrder.page.fileId,
      name: workOrder.page.name,
      moduleId: workOrder.page.moduleId,
      type: 'page',
      body: {},
    };
    for (let index = 0; index < 3; index += 1) {
      expect(
        (await runTool(submit, { page }, { ...options, agentId: 'child-1' })).isError,
      ).not.toBe(true);
    }
    const exhausted = await runTool(submit, { page }, { ...options, agentId: 'child-1' });
    expect(exhausted).toMatchObject({
      isError: true,
      errorCode: 'LOCODE_PAGE_REPAIR_LIMIT',
    });
  });

  it('binds validate and diff to the delegated target without model-supplied paths', async () => {
    const calls: Array<{ name: string; input: unknown }> = [];
    const delegatedTool = (name: string): RuntimeTool => ({
      name,
      description: name,
      inputSchema: { type: 'object' },
      effects: { workspace: 'read' },
      async *execute(input) {
        yield* [];
        calls.push({ name, input });
        return { content: 'ok', data: { ok: true } };
      },
    });
    const factory = createLocodePageRuntimeToolFactory();
    const tools = factory.createTools(
      undefined,
      delegatedTool('mcp__locode_artifact__validate'),
      delegatedTool('mcp__locode_artifact__diff'),
    );
    const options = {
      readResource: vi.fn(async (uri: string) => ({ text: `contract for ${uri}` })),
      runSubagent: () => completedSubagent('started'),
    };
    const workOrder = pageWorkOrder();
    await runTool(
      tools.find((tool) => tool.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!,
      { work_order: workOrder },
      options,
    );
    await runTool(
      tools.find((tool) => tool.name === 'mcp__locode_page__validate')!,
      {},
      { ...options, agentId: 'child-1' },
    );
    await runTool(
      tools.find((tool) => tool.name === 'mcp__locode_page__diff')!,
      {},
      { ...options, agentId: 'child-1' },
    );
    expect(calls).toEqual([
      { name: 'mcp__locode_artifact__validate', input: { paths: [workOrder.page.path] } },
      { name: 'mcp__locode_artifact__diff', input: { paths: [workOrder.page.path] } },
    ]);
  });
});

function pageWorkOrder(): LocodePageWorkOrder {
  return {
    applicationId: 'app-1',
    page: {
      fileId: 'page-list-1',
      moduleId: 'module-business',
      name: '事项清单',
      path: '/workspace/事项管理/事项清单.page.json',
      kind: 'list',
      mode: 'create',
      components: ['table', 'form', 'datePicker'],
    },
    primaryKey: 'itemId',
    fields: [
      {
        name: 'itemTitle',
        label: '事项标题',
        type: 'string',
        required: true,
        usage: 'query and table column',
      },
    ],
    apis: [
      {
        fileId: 'api-item-list',
        purpose: 'query paged items',
        method: 'GET',
        requestFields: ['itemTitle', 'pageNo', 'pageSize'],
        responseFields: ['dataList', 'pageDesc'],
      },
    ],
    features: ['search', 'pagination', 'empty state'],
    actions: ['新增', '查看', '编辑', '删除'],
    referencedPages: [],
    acceptanceCriteria: ['列表可以查询和分页', '所有 API 使用真实 fileId'],
  };
}

async function runTool(
  tool: RuntimeTool,
  input: unknown,
  options: {
    readResource?: (uri: string) => Promise<unknown>;
    runSubagent?: ToolExecutionContext['runSubagent'];
    agentId?: string;
    readTextWithMetadata?: () => Promise<unknown>;
  } = {},
): Promise<ToolExecutionResult> {
  const context = {
    toolUseId: 'tool-1',
    agentId: options.agentId ?? 'agent-1',
    runSubagent:
      options.runSubagent ??
      (() => {
        return completedSubagent('done');
      }),
    services: {
      sessionId: 'session-1',
      cwd: '/workspace',
      currentDirectory: '/workspace',
      workspace: {
        async resolvePath(path: string) {
          return path.replace(/\\/g, '/');
        },
        readTextWithMetadata:
          options.readTextWithMetadata ??
          (async () => {
            throw new Error('missing');
          }),
      },
      mcp: options.readResource
        ? {
            async listResources() {
              return [];
            },
            readResource: options.readResource,
          }
        : undefined,
    },
  } as unknown as ToolExecutionContext;
  const iterator = tool.execute(input, context);
  while (true) {
    const step = await iterator.next();
    if (step.done) return step.value;
  }
}

async function* completedSubagent(result: string): AsyncGenerator<AgentStreamEvent, string> {
  yield {
    type: 'subagent_start',
    agentId: 'child-1',
    agentType: LOCODE_PAGE_WRITER_AGENT,
    description: 'page writer',
    async: false,
    runId: 'run-1',
    rootRunId: 'root-1',
    traceId: 'trace-1',
  };
  yield {
    type: 'subagent_result',
    agentId: 'child-1',
    runId: 'run-1',
    rootRunId: 'root-1',
    traceId: 'trace-1',
    result,
    isError: false,
  };
  return result;
}
