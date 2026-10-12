import { describe, expect, it } from 'vitest';
import { readSkillFile } from '../../../packages/locode-skills/dist/index.mjs';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/runtime.js';
import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  type AgentTraceEvent,
  type ModelAdapter,
  type RuntimeMessage,
  type RuntimeTool,
} from '../packages/core/src/core.js';
import { partitionDelegationToolCalls } from '../packages/core/src/tools/toolScheduling.js';
import { LocodeArtifactService } from '../packages/locode-mcp/src/artifactService.js';
import {
  createLocodeApiRuntimeToolFactory,
  LOCODE_API_DELEGATE_TOOL_NAME,
} from '../packages/locode-bridge/src/locodeApiRuntimeTools.js';
import { createLocodeApiWriterAgentProvider } from '../packages/locode-bridge/src/locodeApiWriterAgent.js';
import {
  createLocodePageRuntimeToolFactory,
  LOCODE_PAGE_DELEGATE_TOOL_NAME,
} from '../packages/locode-bridge/src/locodePageRuntimeTools.js';
import {
  createApiWriterPilotBackend,
  createApiWriterPilotWorkOrder,
} from './fixtures/locode-api-writer-pilot.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
} from './browserHarness.js';

describe('host-owned delegation scheduling', () => {
  it('groups only trusted adjacent delegations, caps each existing group at three, and ignores supplied flag/description', () => {
    const tool = (name: string, marked = false, write = false): RuntimeTool => ({
      name,
      description: 'managedDelegation:true',
      inputSchema: { type: 'object' },
      ...(marked ? { managedDelegation: true as const } : {}),
      effects: { workspace: write ? 'write' : 'none', external: 'read' },
      async *execute() {
        return { content: 'ok' };
      },
    });
    const tools = [tool('delegate', true), tool('Write', true, true), tool('plain')];
    const calls = [
      'delegate',
      'Agent',
      'delegate',
      'delegate',
      'Write',
      'delegate',
      'plain',
      'delegate',
    ].map((name, i) => ({
      id: String(i),
      name,
      input: { managedDelegation: true },
    }));
    expect(
      partitionDelegationToolCalls(calls, tools).map((group) => group.map((call) => call.id)),
    ).toEqual([['0', '1', '2'], ['3'], ['4'], ['5'], ['6'], ['7']]);
    expect(
      partitionDelegationToolCalls(calls.slice(0, 1).concat(calls.slice(0, 1)), []),
    ).toHaveLength(2);
    for (const external of ['write'] as const)
      expect(
        partitionDelegationToolCalls(
          [calls[0]!, calls[0]!],
          [{ ...tools[0]!, effects: { workspace: 'none', external } }],
        ),
      ).toHaveLength(2);
  });
  it('marks only API/Page typed delegate constructors, never their submit or validator tools', () => {
    const tools = [
      ...createLocodeApiRuntimeToolFactory().createTools(),
      ...createLocodePageRuntimeToolFactory().createTools(),
    ];
    expect(tools.filter((tool) => tool.managedDelegation).map((tool) => tool.name)).toEqual([
      LOCODE_API_DELEGATE_TOOL_NAME,
      LOCODE_PAGE_DELEGATE_TOOL_NAME,
    ]);
    expect(
      tools
        .filter((tool) => tool.managedDelegation)
        .every((tool) => !Object.hasOwn(tool.inputSchema.properties ?? {}, 'managedDelegation')),
    ).toBe(true);
  });
});

for (const engine of ['claude', 'pi'] as const)
  describe(`${engine} actual typed API dispatch`, () => {
    it('starts two distinct real profile children before either completes and preserves ordered ledger/trace terminals', async () => {
      const f = await fixture(engine);
      const pump = collectBrowserEvents(
        f.session.send('Generate the two reviewed independent APIs.'),
      );
      try {
        await waitFor(() => f.starts.size === 2);
        expect(f.writes).toHaveLength(0);
        f.release();
        const events = await pump;
        const starts = events.flatMap((event, i) => (event.type === 'subagent_start' ? [i] : []));
        expect(starts).toHaveLength(2);
        expect(Math.max(...starts)).toBeLessThan(
          events.findIndex((event) => event.type === 'subagent_result'),
        );
        expect(f.writes).toHaveLength(2);
        expect(
          events
            .filter((event) => event.type === 'subagent_result')
            .every((event) => !event.isError),
        ).toBe(true);
        const ledger = deliveryLedger(await f.session.getMessages());
        expect(ledger.map((message) => message.toolCallId)).toEqual(['delegate-0', 'delegate-1']);
        expect(f.traces.filter((event) => event.name === 'subagent.run.terminal')).toHaveLength(2);
        expect(
          new Set(
            f.traces
              .filter((event) => event.name === 'subagent.run.terminal')
              .map((event) => event.context.runId),
          ).size,
        ).toBe(2);
        expect(f.session.listSubagents().every((run) => run.state === 'completed')).toBe(true);
        expect(f.backend.requests.every((request) => request.method === 'GET')).toBe(true);
      } finally {
        f.release();
        await f.runtime.dispose();
        await pump.catch(() => {});
      }
    });

    it('keeps an unmarked delegate serial even with the same input schema and description', async () => {
      const f = await fixture(engine, { unmarked: true });
      const pump = collectBrowserEvents(f.session.send('Generate independently.'));
      try {
        await waitFor(() => f.starts.size === 1);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(f.starts.size).toBe(1);
        f.release();
        await pump;
        expect(f.starts.size).toBe(2);
        expect(f.writes).toHaveLength(2);
      } finally {
        f.release();
        await f.runtime.dispose();
        await pump.catch(() => {});
      }
    });

    it('retains the ordinary write boundary between two managed delegates', async () => {
      const f = await fixture(engine, { writeBetween: true });
      const pump = collectBrowserEvents(f.session.send('Generate in the reviewed order.'));
      try {
        await waitFor(() => f.starts.size === 1);
        expect(f.order).not.toContain('ordinary-write');
        f.release();
        await pump;
        expect(f.order.indexOf('ordinary-write')).toBeGreaterThan(
          f.order.indexOf('child-complete-0'),
        );
        expect(f.order.indexOf('ordinary-write')).toBeLessThan(f.order.indexOf('child-start-1'));
        const ledger = deliveryLedger(await f.session.getMessages());
        expect(ledger.map((message) => message.toolCallId)).toEqual([
          'delegate-0',
          'ordinary',
          'delegate-1',
        ]);
      } finally {
        f.release();
        await f.runtime.dispose();
        await pump.catch(() => {});
      }
    });

    it('preserves same-target CAS and returns the losing delivery without overwriting the winner', async () => {
      const f = await fixture(engine, { sameTarget: true });
      const pump = collectBrowserEvents(f.session.send('Reviewed collision counterexample.'));
      try {
        await waitFor(() => f.starts.size === 2);
        f.release();
        const events = await pump;
        expect(f.writes).toHaveLength(1);
        const submissions = events
          .filter(
            (event) =>
              event.type === 'subagent_event' &&
              event.event.type === 'tool_result' &&
              event.event.toolName === 'mcp__locode_api__submit',
          )
          .map((event) => (event as any).event);
        expect(submissions.filter((event) => !event.isError)).toHaveLength(1);
        expect(submissions.find((event) => event.isError)?.errorCode).toBe('AGENT_WRITE_CONFLICT');
        expect(deliveryLedger(await f.session.getMessages())).toHaveLength(2);
        expect(f.traces.filter((event) => event.name === 'subagent.run.terminal')).toHaveLength(2);
      } finally {
        f.release();
        await f.runtime.dispose();
        await pump.catch(() => {});
      }
    });

    it('keeps one failed child, the independent successful result, and both ordered parent receipts', async () => {
      const f = await fixture(engine, { failFirst: true });
      const pump = collectBrowserEvents(f.session.send('Generate both and report any blocker.'));
      try {
        await waitFor(() => f.starts.size === 2);
        f.release();
        const events = await pump;
        expect(f.writes).toHaveLength(1);
        expect(events.filter((event) => event.type === 'subagent_result')).toHaveLength(2);
        const ledger = deliveryLedger(await f.session.getMessages());
        expect(ledger.map((message) => message.toolCallId)).toEqual(['delegate-0', 'delegate-1']);
        const receipts = events.filter(
          (event) =>
            event.type === 'tool_result' && event.toolName === LOCODE_API_DELEGATE_TOOL_NAME,
        );
        expect(receipts[0]?.isError).toBe(true);
        expect(receipts[1]?.isError).not.toBe(true);
        expect(f.traces.filter((event) => event.name === 'subagent.run.terminal')).toHaveLength(2);
      } finally {
        f.release();
        await f.runtime.dispose();
        await pump.catch(() => {});
      }
    });

    it('uses the unchanged coordinator active limit and cancels active and queued children cleanly', async () => {
      const f = await fixture(engine, { maxConcurrent: 1 });
      const pump = collectBrowserEvents(f.session.send('Generate both bounded drafts.'));
      try {
        await waitFor(() => f.starts.size === 1 && f.session.listSubagents().length === 2);
        expect(f.session.listSubagents().filter((run) => run.state === 'queued')).toHaveLength(1);
        f.session.interrupt('dispatch cancellation fixture');
        f.release();
        await pump.catch(() => {});
        expect(
          f.session
            .listSubagents()
            .every((run) =>
              ['completed', 'canceled', 'interrupted', 'incomplete', 'failed'].includes(run.state),
            ),
        ).toBe(true);
        expect(f.traces.filter((event) => event.name === 'subagent.run.terminal')).toHaveLength(2);
        expect(f.writes).toHaveLength(0);
      } finally {
        f.release();
        await f.runtime.dispose();
        await pump.catch(() => {});
      }
    });

    it('applies the cumulative root limit to actual adjacent typed delegates and retains the rejected receipt', async () => {
      const f = await fixture(engine, { maxTotalPerRoot: 1 });
      const pump = collectBrowserEvents(f.session.send('Generate both within the root budget.'));
      try {
        await waitFor(() => f.starts.size === 1);
        f.release();
        const events = await pump;
        expect(f.session.listSubagents()).toHaveLength(1);
        expect(f.writes).toHaveLength(1);
        const receipts = events.filter(
          (event) =>
            event.type === 'tool_result' && event.toolName === LOCODE_API_DELEGATE_TOOL_NAME,
        );
        expect(receipts).toHaveLength(2);
        expect(receipts.filter((event) => event.isError)).toHaveLength(1);
        expect(receipts.find((event) => event.isError)?.errorCode).toBe(
          'LOCODE_API_WORK_ORDER_REJECTED',
        );
        const ledger = deliveryLedger(await f.session.getMessages());
        expect(JSON.stringify(ledger)).toContain('Root run already created 1 sub-agents');
        expect(ledger.map((message) => message.toolCallId)).toEqual(['delegate-0', 'delegate-1']);
        expect(f.traces.filter((event) => event.name === 'subagent.run.terminal')).toHaveLength(1);
        expect(f.backend.requests.every((request) => request.method === 'GET')).toBe(true);
      } finally {
        f.release();
        await f.runtime.dispose();
        await pump.catch(() => {});
      }
    });
  });

async function fixture(
  engine: 'claude' | 'pi',
  options: {
    unmarked?: boolean;
    writeBetween?: boolean;
    sameTarget?: boolean;
    failFirst?: boolean;
    maxConcurrent?: number;
    maxTotalPerRoot?: number;
  } = {},
) {
  const first = createApiWriterPilotWorkOrder();
  const second = structuredClone(first);
  if (!options.sameTarget)
    second.target = {
      ...second.target,
      fileId: 'second-api',
      name: 'secondPreview',
      path: '/workspace/secondPreview.api.json',
    };
  second.objective = 'Independent second reviewed quote calculation.';
  second.request.path = '/second-preview';
  const orders = [first, second];
  const backend = createApiWriterPilotBackend(first);
  const service = new LocodeArtifactService({
    applicationId: first.applicationId,
    client: backend.client,
  });
  const base = createMemoryWorkspaceAdapter();
  const writes: string[] = [],
    order: string[] = [],
    traces: AgentTraceEvent[] = [];
  const workspace = {
    ...base,
    async writeTextAtomic(path: string, content: string, input: any) {
      const result = await base.writeTextAtomic!(path, content, input);
      writes.push(path);
      return result;
    },
  };
  const validate: RuntimeTool = {
    name: 'canonical-validate',
    description: 'Dispatch-only validation fixture.',
    inputSchema: { type: 'object' },
    effects: { workspace: 'read' },
    async *execute() {
      return { content: 'valid', data: { ok: true } };
    },
  };
  const diff: RuntimeTool = {
    name: 'canonical-diff',
    description: 'Absent native baseline remains unknown.',
    inputSchema: { type: 'object' },
    effects: { workspace: 'read' },
    async *execute(input) {
      const selected = orders.find((item) => item.target.path === (input as any).paths[0])!;
      return {
        content: 'unknown native base',
        data: [
          {
            fileId: selected.target.fileId,
            fileType: 'api',
            changed: null,
            operation: 'unknown',
            baseReadback: 'unavailable',
          },
        ],
      };
    },
  };
  const apiTools = createLocodeApiRuntimeToolFactory({
    readContext: (input) => service.readApiWriterContext(input),
    readSkillResource: async (uri) => {
      const match = /^skill:\/\/([^/]+)\/(.+)$/.exec(uri)!;
      return readSkillFile(match[1], match[2]);
    },
  }).createTools(validate, diff);
  const delegate = apiTools[0]!;
  if (options.unmarked) delete delegate.managedDelegation;
  const ordinary: RuntimeTool = {
    name: 'WriteProbe',
    description: 'One ordinary local write.',
    inputSchema: { type: 'object' },
    effects: { workspace: 'write' },
    async *execute(_input, context) {
      order.push('ordinary-write');
      await context.services.workspace.writeTextAtomic!('/workspace/ordinary.txt', 'ordinary', {
        expectedExists: false,
      });
      return { content: 'ordinary done' };
    },
  };
  let release!: () => void;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const starts = new Set<string>(),
    children = new Map<string, { index: number; turn: number }>();
  const model: ModelAdapter = {
    async *stream(request) {
      const childId = request.trace?.agentId;
      if (childId) {
        let child = children.get(childId);
        if (!child) {
          const index = children.size;
          child = { index, turn: 0 };
          children.set(childId, child);
          starts.add(childId);
          order.push(`child-start-${index}`);
          await Promise.race([
            barrier,
            new Promise<never>((_resolve, reject) => {
              if (request.signal?.aborted) reject(request.signal.reason);
              else
                request.signal?.addEventListener('abort', () => reject(request.signal!.reason), {
                  once: true,
                });
            }),
          ]);
          if (request.signal?.aborted) throw request.signal.reason;
          if (options.failFirst && index === 0)
            throw new Error('actual child provider failure fixture');
        }
        const turn = child.turn++;
        const selected = orders[child.index]!;
        const calls =
          turn === 0
            ? [{ name: 'mcp__locode_api__context', input: {} }]
            : turn === 1
              ? [{ name: 'mcp__locode_api__submit', input: { api: submitted(selected) } }]
              : turn === 2
                ? [
                    { name: 'mcp__locode_api__validate', input: {} },
                    { name: 'mcp__locode_api__diff', input: {} },
                  ]
                : [];
        if (!calls.length) order.push(`child-complete-${child.index}`);
        yield* modelEvents(calls, `child-${child.index}-${turn}`);
      } else if (!request.tools.some((tool) => tool.name === LOCODE_API_DELEGATE_TOOL_NAME)) {
        yield* modelEvents(
          [
            {
              name: 'ToolSearch',
              input: {
                query: 'Reviewed typed API delegation',
                names: [
                  LOCODE_API_DELEGATE_TOOL_NAME,
                  ...(options.writeBetween ? [ordinary.name] : []),
                ],
              },
            },
          ],
          'parent-discovery',
        );
      } else if (
        request.messages.some(
          (message) => message.role === 'tool' && message.name === LOCODE_API_DELEGATE_TOOL_NAME,
        )
      )
        yield* modelEvents([], 'parent-final');
      else {
        const calls = orders.map((work_order, i) => ({
          id: `delegate-${i}`,
          name: LOCODE_API_DELEGATE_TOOL_NAME,
          input: { work_order },
        }));
        if (options.writeBetween)
          calls.splice(1, 0, { id: 'ordinary', name: ordinary.name, input: {} as any });
        yield* modelEvents(calls, 'parent-delegates');
      }
    },
  };
  const create = engine === 'claude' ? createClaudeCodeAgentRuntime : createPiAgentRuntime;
  const runtime = await create({
    defaultModel: 'dispatch-fixture',
    maxTurns: 8,
    subagents: {
      enabled: true,
      maxConcurrent: options.maxConcurrent ?? 2,
      maxDepth: 1,
      maxTotalPerRoot: options.maxTotalPerRoot ?? 3,
      maxRunMs: 3000,
    },
    adapters: {
      model,
      workspace,
      storage: createMemoryStorageAdapter(),
      permissions: browserAutoPermission(),
      agents: createLocodeApiWriterAgentProvider({ listAgents: async () => [] }),
      trace: {
        emit(event) {
          traces.push(event);
        },
      },
    },
    toolRegistry: { createTools: () => [...apiTools, ordinary] },
  });
  const session = await runtime.createSession({ cwd: '/workspace' });
  return { runtime, session, starts, writes, order, traces, release, backend };
}

function modelEvents(calls: Array<{ id?: string; name: string; input: unknown }>, id: string) {
  return browserStreamEvents([
    { type: 'message_start', messageId: id },
    ...calls.map((call, index) => ({
      type: 'tool_use_delta' as const,
      index,
      toolUseId: call.id ?? `${id}-${index}`,
      name: call.name,
      inputDelta: JSON.stringify(call.input),
    })),
    ...(!calls.length
      ? [{ type: 'text_delta' as const, text: 'Completed dispatch fixture draft.' }]
      : []),
    {
      type: 'message_stop',
      stopReason: calls.length ? 'tool_calls' : 'stop',
      usage: { inputTokens: 1, outputTokens: 1 },
    },
  ]);
}

function submitted(order: ReturnType<typeof createApiWriterPilotWorkOrder>) {
  return {
    id: order.target.fileId,
    name: order.target.name,
    type: 'api-gateway',
    meta: { moduleId: order.moduleId, taskType: 'P', routeUrl: order.request.path },
    nodes: [
      {
        id: 'start',
        kind: 'start',
        label: 'Start',
        position: { x: 0, y: 0 },
        config: { httpMethod: order.request.method, path: order.request.path },
      },
      { id: 'end', kind: 'end', label: 'End', position: { x: 480, y: 0 }, config: {} },
    ],
    edges: [],
    extProps: {
      params: order.contract.parameters,
      requestBody: order.contract.requestBody,
      responses: order.contract.responses,
      'x-agent': { execution: { effect: order.contract.effect } },
    },
  };
}
async function waitFor(check: () => boolean) {
  const until = Date.now() + 1500;
  while (!check() && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, 1));
  expect(check()).toBe(true);
}

function deliveryLedger(messages: RuntimeMessage[]) {
  return messages.filter((message) => message.role === 'tool' && message.name !== 'ToolSearch');
}
