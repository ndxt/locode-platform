import { describe, expect, it } from 'vitest';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/runtime.js';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createToolSearchTool } from '../packages/core/src/tools/toolSearch.js';
import type { RuntimeTool, ToolExecutionContext } from '../packages/core/src/tools/types.js';
import { createLocodeArtifactRuntimeTools } from '../packages/locode-mcp/src/runtimeTools.js';
import {
  createLocodePageRuntimeToolFactory,
  LOCODE_PAGE_DELEGATE_TOOL_NAME,
} from '../packages/locode-bridge/src/locodePageRuntimeTools.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

const queries = [
  ['读取页面定义', 'mcp__locode_file__read'],
  ['查看接口入参响应合同', 'mcp__locode_api__read_contract_context'],
  ['查询审批流程实例', 'mcp__locode_flow__list_instances'],
  ['选择数据库连接资源', 'mcp__locode_db__list_resources'],
  ['整理需求附件提取正文', 'mcp__locode_research__extract'],
  ['生成页面并校验', 'mcp__locode_artifact__validate'],
  ['读取计划', 'mcp__locode_file__read'],
  ['领域本体模型校验', 'mcp__locode_ontology__validate'],
  ['配置角色菜单权限', 'mcp__locode_permission__read_context'],
] as const;

function catalog(maxActivatedTools = 8) {
  // The real developer factory is the catalog under test; do not execute native services.
  const tools = createLocodeArtifactRuntimeTools({} as never);
  const active = new Set<string>();
  const search = createToolSearchTool({
    tools: () => tools,
    isActive: (tool) => active.has(tool.name),
    activate: (names) => names.forEach((name) => active.add(name)),
    maxActivatedTools,
  });
  return {
    tools,
    active,
    run: async (input: unknown) => {
      const result = await search.execute(input, {} as ToolExecutionContext).next();
      if (!result.done) throw new Error('ToolSearch must return its discovery receipt');
      return result.value;
    },
  };
}

describe('Chinese Locode capability discovery', () => {
  const gatewayRun = 'mcp__locode_gateway__run';

  it.each(['执行API', '执行接口', '运行API', '测试接口'])(
    'ranks the canonical Gateway runner first for %s without adding another execution name',
    async (query) => {
      const f = catalog(1);
      await f.run({ query });
      expect([...f.active]).toEqual([gatewayRun]);
      expect(
        f.tools.filter((tool) => tool.searchTerms?.includes(query)).map((tool) => tool.name),
      ).toEqual([gatewayRun]);
      expect(f.tools.some((tool) => tool.name === query)).toBe(false);
    },
  );

  it('keeps Gateway execution phrases out of unrelated execution and testing searches', async () => {
    for (const query of ['执行SQL', '执行流程', '测试页面', '执行', '测试']) {
      const f = catalog();
      await f.run({ query });
      expect(f.active.has(gatewayRun), query).toBe(false);
    }
  });

  it('preserves exact Gateway selection and already-active feedback after natural discovery', async () => {
    const f = catalog(1);
    await f.run({ query: '执行API' });
    const again = await f.run({ query: '执行接口', names: [gatewayRun] });
    expect(again.data).toMatchObject({ activated: [], available: [{ name: gatewayRun }] });
    expect(again.content).toContain(`Already available; use directly: ${gatewayRun}`);
    expect([...f.active]).toEqual([gatewayRun]);
    const unavailable = await f.run({ query: '执行API', names: ['执行API'] });
    expect(unavailable.data).toMatchObject({ activated: [], unavailable: ['执行API'] });
    expect([...f.active]).toEqual([gatewayRun]);
  });

  for (const [query, target] of queries) {
    it(`finds the existing ${target} for ${query}`, async () => {
      const f = catalog();
      await f.run({ query });
      expect(f.active.has(target)).toBe(true);
      expect(f.active.size).toBeLessThanOrEqual(8);
      expect([...f.active].every((name) => f.tools.some((tool) => tool.name === name))).toBe(true);
      expect(
        [...f.active].some((name) => name.includes('business') || name.includes('bubble')),
      ).toBe(false);
    });
  }

  it.each([
    ['ontology_schema', 'mcp__locode_ontology__schema'],
    ['ontology_validate', 'mcp__locode_ontology__validate'],
    ['ontology_scope', 'mcp__locode_ontology__scope'],
    ['ontology__schema', 'mcp__locode_ontology__schema'],
    ['mcp__locode_ontology__schema', 'mcp__locode_ontology__schema'],
    ['file_read', 'mcp__locode_file__read'],
  ])('discovers the current tool %s as %s', async (query, name) => {
    const f = catalog();
    await f.run({ query });
    expect([...f.active]).toContain(name);
    expect(f.active.size).toBeLessThanOrEqual(8);
    expect(f.tools.some((tool) => tool.name === query)).toBe(query === name);
  });

  it('keeps short labels as discovery terms and rejects them as exact executable names', async () => {
    const f = catalog();
    const result = await f.run({ query: 'ontology schema', names: ['ontology_schema'] });
    expect([...f.active]).toEqual([]);
    expect(result.data).toMatchObject({ activated: [], unavailable: ['ontology_schema'] });
    expect(f.tools.some((tool) => tool.name.startsWith('mcp__locode_progress__'))).toBe(false);
    expect(
      f.tools
        .filter((tool) => tool.name.startsWith('mcp__locode_plan__'))
        .map((tool) => tool.name)
        .sort(),
    ).toEqual([]);
  });

  it('retains earlier activations while discovering later ontology candidates in bounded batches', async () => {
    const f = catalog();
    const first = await f.run({ query: 'ontology' });
    const initial = [...f.active];
    expect(initial).toHaveLength(8);
    expect(first.data).toMatchObject({ hasMore: true });
    await f.run({ query: 'ontology' });
    expect(initial.every((name) => f.active.has(name))).toBe(true);
    expect(f.active.has('mcp__locode_ontology__schema')).toBe(true);
    expect(f.active.has('mcp__locode_ontology__scope')).toBe(true);
    expect(f.active.has('mcp__locode_ontology__validate')).toBe(true);
  });

  it('bounds broad Chinese discovery and never adds keyword aliases as tool names', async () => {
    const f = catalog(2);
    const result = await f.run({ query: '数据库表结构' });
    expect(f.active.size).toBe(2);
    expect(result.data).toMatchObject({ hasMore: true });
    expect([...f.active].every((name) => name.startsWith('mcp__locode_db__'))).toBe(true);
    const unavailable = await f.run({ query: '数据库', names: ['数据库'] });
    expect(unavailable.data).toMatchObject({ activated: [], unavailable: ['数据库'] });
    expect(f.active.has('数据库')).toBe(false);
  });

  it('preserves exact selections and active tool resolution without broad Chinese fill', async () => {
    const f = catalog();
    const first = await f.run({
      query: '数据库和接口与页面',
      names: ['mcp__locode_file__read', 'missing'],
    });
    expect([...f.active]).toEqual(['mcp__locode_file__read']);
    expect(first.data).toMatchObject({ unavailable: ['missing'] });
    const again = await f.run({ query: '请使用 mcp__locode_file__read 读取页面和数据库' });
    expect(again.data).toMatchObject({
      activated: [],
      available: [{ name: 'mcp__locode_file__read' }],
    });
    expect(f.active.size).toBe(1);
  });

  it('does not turn unknown Chinese capabilities into unrelated tools', async () => {
    const f = catalog();
    const result = await f.run({ query: '音乐演奏和天气预报' });
    expect(result.data).toMatchObject({ activated: [], available: [] });
  });

  it('matches distinct normalized host terms without empty or duplicate-term ranking inflation', async () => {
    const base = createLocodeArtifactRuntimeTools({} as never)[0]!;
    const tools: RuntimeTool[] = [
      { ...base, name: 'Repeated', description: '', searchTerms: ['页面', ' 页面 ', '页面', ''] },
      { ...base, name: 'Precise', description: '', searchTerms: ['页面', '页面定义'] },
      { ...base, name: 'Empty', description: '', searchTerms: ['', ' '] },
      { ...base, name: 'WordReader', description: '', searchTerms: ['Word'] },
    ];
    const active = new Set<string>();
    const search = createToolSearchTool({
      tools: () => tools,
      isActive: () => false,
      activate: (names) => names.forEach((name) => active.add(name)),
      maxActivatedTools: 1,
    });
    await search.execute({ query: '读取页面定义' }, {} as ToolExecutionContext).next();
    expect([...active]).toEqual(['Precise']);
    active.clear();
    await search.execute({ query: '无关内容' }, {} as ToolExecutionContext).next();
    expect(active.size).toBe(0);
    await search.execute({ query: 'password' }, {} as ToolExecutionContext).next();
    expect(active.size).toBe(0);
    await search.execute({ query: '读取Word文档' }, {} as ToolExecutionContext).next();
    expect([...active]).toEqual(['WordReader']);
  });

  it('finds page delegation only through an explicit delegation phrase', async () => {
    const tools = createLocodePageRuntimeToolFactory().createTools(undefined);
    const active = new Set<string>();
    const search = createToolSearchTool({
      tools: () => tools,
      isActive: (tool) => active.has(tool.name),
      activate: (names) => names.forEach((name) => active.add(name)),
    });
    await search.execute({ query: '页面' }, {} as ToolExecutionContext).next();
    expect(active.size).toBe(0);
    await search.execute({ query: '请使用页面子代理' }, {} as ToolExecutionContext).next();
    expect([...active]).toEqual([LOCODE_PAGE_DELEGATE_TOOL_NAME]);
  });
});

const stopped = () =>
  browserStreamEvents([
    { type: 'text_delta', text: 'Done' },
    { type: 'message_stop', stopReason: 'end_turn' },
  ]);
const call = (input: unknown, name = 'ToolSearch') =>
  browserStreamEvents([
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: 'search-zh',
      name,
      inputDelta: JSON.stringify(input),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);

for (const engine of ['claude', 'pi'] as const) {
  describe(`${engine} Chinese tool discovery`, () => {
    async function runtime(
      model: ScriptedBrowserModel,
      tools: RuntimeTool[],
      permissions = browserAutoPermission(),
    ) {
      const options = {
        adapters: {
          model,
          storage: createMemoryStorageAdapter(),
          workspace: createMemoryWorkspaceAdapter(),
          permissions,
        },
        toolRegistry: { createTools: () => tools.map((tool) => ({ ...tool, deferLoading: true })) },
        maxTurns: 4,
      };
      return engine === 'claude' ? new ClaudeCodeRuntime(options) : createPiAgentRuntime(options);
    }

    it.each([{ query: '查询审批流程实例' }, { names: ['mcp__locode_flow__list_instances'] }])(
      'discovers $query $names and resets next run',
      async (input) => {
        const tools = createLocodeArtifactRuntimeTools({} as never);
        let step = 0;
        const model = new ScriptedBrowserModel(async (request) => {
          step++;
          const names = request.tools.map((tool) => tool.name);
          const initial = engine === 'pi' ? ['ContinueToolResult', 'ToolSearch'] : ['ToolSearch'];
          if (step === 1 || step === 3) expect(names).toEqual(initial);
          if (step === 2) {
            expect(names).toContain('mcp__locode_flow__list_instances');
            expect(names.length).toBeLessThanOrEqual(initial.length + 8);
            expect(request.tools.every((tool) => !Object.hasOwn(tool, 'searchTerms'))).toBe(true);
          }
          return step === 1 ? call(input) : stopped();
        });
        const r = await runtime(model, tools);
        try {
          const s = await r.createSession({ cwd: '/workspace' });
          for (const text of ['Discover workflow', 'Next task']) {
            const events = await collectBrowserEvents(s.send(text));
            expect(events.filter((event) => event.type === 'result' && event.isError)).toEqual([]);
          }
          expect(step).toBe(3);
        } finally {
          await r.dispose();
        }
      },
    );

    it('keeps policy-excluded tools unavailable despite Chinese terms and exact names', async () => {
      const tools = createLocodeArtifactRuntimeTools({} as never);
      let step = 0;
      const model = new ScriptedBrowserModel(async (request) => {
        step++;
        expect(request.tools.map((tool) => tool.name)).toEqual(['ToolSearch']);
        if (step === 2) {
          const result = request.messages.find((message) => message.role === 'tool');
          expect(result?.content).toContain(
            'Unavailable exact names: mcp__locode_db__list_resources',
          );
        }
        return step === 1 ? call({ names: ['mcp__locode_db__list_resources'] }) : stopped();
      });
      const r = await runtime(model, tools);
      try {
        const s = await r.createSession({ cwd: '/workspace' });
        const events = await collectBrowserEvents(
          s.send({ text: 'Restricted', executionPolicy: { allowedTools: ['ToolSearch'] } }),
        );
        expect(events.filter((event) => event.type === 'result' && event.isError)).toEqual([]);
        expect(step).toBe(2);
      } finally {
        await r.dispose();
      }
    });

    it('exposes broad ontology discovery truncation to the model and resolves validation exactly', async () => {
      let validationCalls = 0;
      const tools = createLocodeArtifactRuntimeTools({} as never).map((tool) =>
        tool.name === 'mcp__locode_ontology__validate'
          ? {
              ...tool,
              async *execute() {
                yield* [];
                validationCalls++;
                return { content: 'validation fixture completed' };
              },
            }
          : tool,
      );
      let step = 0;
      const model = new ScriptedBrowserModel(async (request) => {
        step++;
        if (step === 1) {
          return call({
            query: 'ontology schema transitions conditions guard fields server schema',
          });
        }
        if (step === 2) {
          const names = request.tools.map((tool) => tool.name);
          expect(names).toContain('mcp__locode_ontology__schema');
          expect(names).not.toContain('mcp__locode_ontology__validate');
          const discovery = request.messages.find((message) => message.role === 'tool');
          expect(discovery?.content).toContain('Additional matching tools remain undiscovered');
          expect(discovery?.content).toContain('request exact names');
          return call({
            query: 'mcp__locode_ontology__validate',
            names: ['mcp__locode_ontology__validate'],
          });
        }
        if (step === 3) {
          expect(request.tools.map((tool) => tool.name)).toContain(
            'mcp__locode_ontology__validate',
          );
          return call(
            { applicationId: 'TestApp', moduleId: 'module-test' },
            'mcp__locode_ontology__validate',
          );
        }
        expect(validationCalls).toBe(1);
        return stopped();
      });
      const r = await runtime(model, tools);
      try {
        const s = await r.createSession({ cwd: '/workspace' });
        const events = await collectBrowserEvents(
          s.send('Discover and validate the existing model'),
        );
        expect(events.filter((event) => event.type === 'result' && event.isError)).toEqual([]);
        expect(step).toBe(4);
        expect(validationCalls).toBe(1);
      } finally {
        await r.dispose();
      }
    });

    it.each([
      {
        query: '创建数据字典',
        toolName: 'mcp__locode_dictionary__create',
        input: { catalogCode: 'Test', catalogName: 'Test', catalogType: 'L', confirmWrite: true },
      },
      {
        query: '执行API',
        toolName: 'mcp__locode_gateway__run',
        input: { fileId: 'native-api', mode: 'draft' },
      },
    ])(
      'still requests permission after discovering $toolName through $query',
      async ({ query, toolName, input }) => {
        let serviceAccesses = 0;
        let approvals = 0;
        const service = new Proxy(
          {},
          {
            get() {
              serviceAccesses++;
              throw new Error('Native service must not be reached after permission denial');
            },
          },
        );
        const tools = createLocodeArtifactRuntimeTools(service as never);
        let step = 0;
        const model = new ScriptedBrowserModel(async (request) => {
          step++;
          if (step === 1) return call({ query });
          if (step === 2) {
            expect(request.tools.some((tool) => tool.name === toolName)).toBe(true);
            return call(input, toolName);
          }
          return stopped();
        });
        const r = await runtime(model, tools, {
          async decide() {
            approvals++;
            return { behavior: 'deny', message: 'Denied' };
          },
        });
        try {
          const s = await r.createSession({ cwd: '/workspace' });
          await collectBrowserEvents(s.send('Discover then attempt denied write'));
          expect(step).toBe(3);
          expect(approvals).toBe(1);
          expect(serviceAccesses).toBe(0);
        } finally {
          await r.dispose();
        }
      },
    );
  });
}
