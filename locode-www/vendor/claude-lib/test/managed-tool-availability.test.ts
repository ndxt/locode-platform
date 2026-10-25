import { describe, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/runtime.js';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createToolPool } from '../packages/core/src/tools/createToolPool.js';
import type { RuntimeTool, ToolRegistry } from '../packages/core/src/tools/types.js';
import { createLocodeApiRuntimeToolFactory } from '../packages/locode-bridge/src/locodeApiRuntimeTools.js';
import { createLocodePageRuntimeToolFactory } from '../packages/locode-bridge/src/locodePageRuntimeTools.js';
import { createLocodeApiWriterAgentProvider } from '../packages/locode-bridge/src/locodeApiWriterAgent.js';
import { createLocodePageWriterAgentProvider } from '../packages/locode-bridge/src/locodePageWriterAgent.js';
import { readLocodeApiWriterContext } from '../packages/locode-mcp/src/apiWriterContext.js';
import {
  createApiWriterPilotBackend,
  createApiWriterPilotWorkOrder,
} from './fixtures/locode-api-writer-pilot.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

const privateNames = ['api', 'page'].flatMap((family) =>
  ['context', 'read_target', 'submit', 'validate', 'diff'].map(
    (operation) => `mcp__locode_${family}__${operation}`,
  ),
);
const delegateNames = ['mcp__locode_api__delegate', 'mcp__locode_page__delegate'];
let callId = 0;
const call = (name: string, input: unknown) =>
  browserStreamEvents([
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: `availability-${++callId}`,
      name,
      inputDelta: JSON.stringify(input),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);
const done = () =>
  browserStreamEvents([
    { type: 'text_delta', text: 'Scoped inspection finished without a draft submission.' },
    { type: 'message_stop', stopReason: 'end_turn' },
  ]);

function fixture() {
  const apiOrder = createApiWriterPilotWorkOrder();
  const backend = createApiWriterPilotBackend(apiOrder);
  const readSkillResource = async (uri: string) =>
    readFile(new URL(`../../../skills/${uri.slice('skill://'.length)}`, import.meta.url), 'utf8');
  const api = createLocodeApiRuntimeToolFactory({
    readContext: (order) => readLocodeApiWriterContext(backend.client, order.applicationId, order),
    readSkillResource,
  });
  const page = createLocodePageRuntimeToolFactory({ readSkillResource });
  const check: RuntimeTool = {
    name: 'canonical-check',
    description: 'Unused canonical check; this probe reads bound context only.',
    effects: { workspace: 'read', external: 'read' },
    inputSchema: { type: 'object' },
    // eslint-disable-next-line require-yield -- No check should run in a context-only probe.
    async *execute() {
      throw new Error('The probe must not claim validation or business acceptance.');
    },
  };
  const privateExecutions = new Map<string, number>();
  let managedTools: RuntimeTool[] = [];
  const registry: ToolRegistry = {
    createTools(context) {
      managedTools = [
        ...api.createTools(check, check),
        ...page.createTools(undefined, check, check),
      ].map((tool) => ({
        ...tool,
        deferLoading: true,
        async *execute(input, execution) {
          if (privateNames.includes(tool.name))
            privateExecutions.set(tool.name, (privateExecutions.get(tool.name) ?? 0) + 1);
          return yield* tool.execute(input, execution);
        },
      }));
      return [...createToolPool(context), ...managedTools];
    },
  };
  return {
    registry,
    apiOrder,
    backend,
    privateExecutions,
    tool: (name: string) => managedTools.find((tool) => tool.name === name)!,
  };
}

const pageOrder = {
  applicationId: 'page-app',
  page: {
    fileId: 'page-one',
    moduleId: 'page-module',
    name: 'Items',
    path: '/workspace/items.page.json',
    kind: 'list',
    mode: 'create',
    components: ['table'],
  },
  primaryKey: 'itemId',
  fields: [{ name: 'itemId', label: 'Item', type: 'string', required: true, usage: 'table' }],
  apis: [
    {
      fileId: 'actual-list-api',
      purpose: 'list items',
      method: 'GET',
      requestFields: [],
      responseFields: ['dataList'],
    },
  ],
  features: ['list'],
  actions: [],
  referencedPages: [],
  acceptanceCriteria: ['Read the prepared context only; do not claim a generated page.'],
};

for (const engine of ['Max', 'Mini'] as const) {
  describe(`${engine} managed tool caller admission`, () => {
    async function runtime(model: ScriptedBrowserModel, f: ReturnType<typeof fixture>) {
      const options = {
        adapters: {
          model,
          storage: createMemoryStorageAdapter(),
          workspace: createMemoryWorkspaceAdapter(),
          permissions: browserAutoPermission(),
          agents: createLocodeApiWriterAgentProvider(
            createLocodePageWriterAgentProvider({ listAgents: async () => [] }),
          ),
        },
        toolRegistry: f.registry,
        subagents: { enabled: true },
        maxTurns: 8,
      };
      return engine === 'Max' ? new ClaudeCodeRuntime(options) : createPiAgentRuntime(options);
    }

    it('keeps child-only exact names unavailable to the parent while retaining both delegates', async () => {
      const f = fixture();
      let turn = 0;
      const model = new ScriptedBrowserModel((request) => {
        turn++;
        if (turn === 1) return call('ToolSearch', { query: 'API/page', names: privateNames });
        expect(request.tools.some((tool) => privateNames.includes(tool.name))).toBe(false);
        if (turn === 2) {
          expect(request.messages.at(-1)?.content).toContain('Unavailable exact names:');
          return call('ToolSearch', { query: 'explicit delegation', names: delegateNames });
        }
        expect(request.tools.map((tool) => tool.name)).toEqual(
          expect.arrayContaining(delegateNames),
        );
        return done();
      });
      const r = await runtime(model, f);
      try {
        const session = await r.createSession({ cwd: '/workspace' });
        const events = await collectBrowserEvents(session.send('Inspect available routes only.'));
        expect(events.filter((event) => event.type === 'result' && event.isError)).toEqual([]);
        expect(turn).toBe(3);
        expect(f.privateExecutions.size).toBe(0);
        expect(f.backend.requests).toEqual([]);
      } finally {
        await r.dispose();
      }
    });

    it('does not promote a forced unbound call through inactive-tool recovery', async () => {
      const f = fixture();
      let turn = 0;
      const name = 'mcp__locode_api__context';
      const model = new ScriptedBrowserModel(() => {
        turn++;
        if (turn === 1) return call('ToolSearch', { query: name, names: [name] });
        if (turn <= 3) return call(name, {});
        return done();
      });
      const r = await runtime(model, f);
      try {
        const session = await r.createSession({ cwd: '/workspace' });
        await collectBrowserEvents(session.send('Force an unavailable context call.'));
        expect(f.privateExecutions.get(name) ?? 0).toBe(0);
        expect(f.backend.requests).toEqual([]);
      } finally {
        await r.dispose();
      }
    });

    it('does not expose bound API/Page tools to an ordinary unbound analysis child', async () => {
      const f = fixture();
      let parentTurns = 0;
      let childRequests = 0;
      const model = new ScriptedBrowserModel((request) => {
        if (request.metadata?.subagent === true) {
          childRequests++;
          expect(request.tools.some((tool) => privateNames.includes(tool.name))).toBe(false);
          return done();
        }
        return parentTurns++ === 0
          ? call('Agent', {
              subagent_type: 'analyze',
              description: 'Inspect scoped tools',
              prompt: 'Inspect the available tools without reading native resources.',
              access: 'read',
            })
          : done();
      });
      const r = await runtime(model, f);
      try {
        const session = await r.createSession({ cwd: '/workspace' });
        await collectBrowserEvents(session.send('Delegate one read-only analysis.'));
        expect(childRequests).toBe(1);
        expect(f.privateExecutions.size).toBe(0);
        expect(f.backend.requests).toEqual([]);
      } finally {
        await r.dispose();
      }
    });

    for (const family of ['api', 'page'] as const) {
      it(`retains the legitimate bound ${family} context and excludes other callers and released leases`, async () => {
        const f = fixture();
        const name = `mcp__locode_${family}__context`;
        const delegate = `mcp__locode_${family}__delegate`;
        let parentTurns = 0;
        let childTurns = 0;
        const model = new ScriptedBrowserModel((request) => {
          if (request.metadata?.subagent === true) {
            childTurns++;
            expect(request.tools.map((tool) => tool.name)).toContain(name);
            expect(
              request.tools.some((tool) =>
                tool.name.startsWith(`mcp__locode_${family === 'api' ? 'page' : 'api'}__`),
              ),
            ).toBe(false);
            if (childTurns === 1) return call(name, {});
            expect(request.messages.at(-1)?.content).toContain('workOrder');
            return done();
          }
          parentTurns++;
          if (parentTurns === 1) return call('ToolSearch', { query: delegate, names: [delegate] });
          if (parentTurns === 2)
            return call(delegate, { work_order: family === 'api' ? f.apiOrder : pageOrder });
          if (parentTurns === 3) return call('ToolSearch', { query: name, names: [name] });
          expect(request.tools.some((tool) => privateNames.includes(tool.name))).toBe(false);
          return done();
        });
        const r = await runtime(model, f);
        try {
          const session = await r.createSession({ cwd: '/workspace' });
          const events = await collectBrowserEvents(
            session.send('Read one explicitly bound context.'),
          );
          expect(
            childTurns,
            JSON.stringify(events.filter((event) => event.type === 'tool_result')),
          ).toBe(2);
          expect(f.privateExecutions.get(name)).toBe(1);
          const child = events.find((event) => event.type === 'subagent_start');
          expect(child?.type).toBe('subagent_start');
          if (child?.type !== 'subagent_start') throw new Error('Missing native child identity.');
          const available = f.tool(name).isAvailable;
          if (!available) throw new Error('Bound tools must declare native caller admission.');
          expect(available({})).toBe(false);
          expect(available({ agentId: 'another-native-child' })).toBe(false);
          if (family === 'api') expect(available({ agentId: child.agentId })).toBe(false);
          // API bindings close on return; Page uses its existing authorization TTL.
          const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 60_000);
          try {
            expect(available({ agentId: child.agentId })).toBe(false);
          } finally {
            clock.mockRestore();
          }
        } finally {
          await r.dispose();
        }
      });
    }
  });
}
