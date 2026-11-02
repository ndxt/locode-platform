import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/runtime.js';
import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  createToolPool,
  type AgentStreamEvent,
  type AgentTraceEvent,
  type ToolRegistry,
} from '../packages/core/src/core.js';
import type { RuntimeToolCall } from '../packages/core/src/protocol/tools.js';
import { createScopedWorkspaceAdapter } from '../packages/core/src/runtime/scopedWorkspace.js';
import { createLocodeWorkspaceAdapter } from '../packages/locode-bridge/src/locodeWorkspaceAdapter.js';
import { resolveWorkspaceWriterScopes } from '../packages/core/src/tools/types.js';
import {
  browserStreamEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

const outsideCalls = [
  { name: 'Write', input: { file_path: 'outside.txt', content: 'changed' } },
  {
    name: 'Edit',
    input: { file_path: 'outside.txt', old_string: 'original', new_string: 'changed' },
  },
  { name: 'Write', input: { file_path: 'src2/file.txt', content: 'changed' } },
  { name: 'Write', input: { file_path: '/workspace/src/../new-outside.txt', content: 'changed' } },
  { name: 'Write', input: { file_path: '/src/../new-outside.txt', content: 'changed' } },
  { name: 'Write', input: { file_path: 'src/../new-outside.txt', content: 'changed' } },
  { name: 'Move', input: { source_path: 'src/file.txt', destination_path: 'moved.txt' } },
  { name: 'Move', input: { source_path: 'outside.txt', destination_path: 'src/moved.txt' } },
] as const;

for (const engine of ['claude', 'pi'] as const) {
  describe(`${engine} delegated file scope admission`, () => {
    it.each(outsideCalls)(
      'rejects $name $input before handler, permission or writer lease',
      async (call) => {
        const result = await delegatedCall(engine, call);
        expect(result.permissions).toBe(0);
        expect(result.handlers).toBe(0);
        expect(result.writes).toBe(0);
        expect(result.events.some((event) => leaf(event).type === 'permission_request')).toBe(
          false,
        );
        expect(
          result.traces.some((event) =>
            ['workspace.writer.acquired', 'writer_acquired'].includes(event.name),
          ),
        ).toBe(false);
        expect(result.run?.result?.errorCode).toBe('AGENT_WRITE_SCOPE_VIOLATION');
        expect((await result.workspace.readTextWithMetadata('outside.txt')).content).toBe(
          'original',
        );
        expect((await result.workspace.readTextWithMetadata('src/file.txt')).content).toBe(
          'original',
        );
      },
    );

    it.each([false, true])(
      'keeps legal Write approval and final CAS checks (race=%s)',
      async (race) => {
        const result = await delegatedCall(
          engine,
          {
            name: 'Write',
            input: { file_path: 'src/new.txt', content: 'changed' },
          },
          race,
        );
        expect(result.permissions).toBe(1);
        expect(result.handlers).toBe(1);
        expect(result.events.some((event) => leaf(event).type === 'permission_request')).toBe(true);
        expect((await result.workspace.readTextWithMetadata('src/new.txt')).content).toBe(
          race ? 'external' : 'changed',
        );
        expect(result.writes).toBe(race ? 0 : 1);
        if (race) expect(result.run?.result?.errorCode).toBe('AGENT_WRITE_CONFLICT');
        else expect(result.run?.state).toBe('completed');
      },
    );

    it('does not apply a write scope to an observation-only branch', async () => {
      const result = await delegatedCall(engine, {
        name: 'Observe',
        input: { path: 'outside.txt' },
      });
      expect(result.handlers).toBe(1);
      expect(result.permissions).toBe(0);
      expect(result.writes).toBe(0);
      expect(result.run?.state).toBe('completed');
    });

    it('does not guess unknown targets and retains the final scope rejection', async () => {
      const result = await delegatedCall(engine, {
        name: 'OpaqueWrite',
        input: { file_path: 'new-outside.txt', content: 'blocked' },
      });
      expect(result.handlers).toBe(1);
      expect(result.permissions).toBe(1);
      expect(result.writes).toBe(0);
      expect(result.run?.result?.errorCode).toBe('AGENT_WRITE_SCOPE_VIOLATION');
      expect((await result.workspace.readTextWithMetadata('new-outside.txt')).exists).toBe(false);
    });

    it('does not open permission or enter a handler when canceled during scope resolution', async () => {
      const result = await delegatedCall(
        engine,
        {
          name: 'Write',
          input: { file_path: 'src/new.txt', content: 'blocked' },
        },
        false,
        true,
      );
      expect(result.handlers).toBe(0);
      expect(result.permissions).toBe(0);
      expect(result.writes).toBe(0);
      expect(result.run?.state).toBe('canceled');
    });
  });
}

function leaf(event: AgentStreamEvent): AgentStreamEvent {
  while (event.type === 'subagent_event') event = event.event;
  return event;
}

async function delegatedCall(
  engine: 'claude' | 'pi',
  call: Pick<RuntimeToolCall, 'name' | 'input'>,
  race = false,
  cancel = false,
) {
  const base = createMemoryWorkspaceAdapter({
    'outside.txt': 'original',
    'src/file.txt': 'original',
  });
  // Exercise the actual browser host resolver with the existing in-memory storage fixture.
  const hostPaths = createLocodeWorkspaceAdapter({
    projectId: 'scope-admission',
    vfs: {} as never,
  });
  let stopChild: (() => void) | undefined;
  let writes = 0,
    permissions = 0,
    handlers = 0,
    parentTurns = 0,
    childTurns = 0;
  const traces: AgentTraceEvent[] = [];
  const workspace = {
    ...base,
    async resolvePath(...args: Parameters<typeof base.resolvePath>) {
      const resolved = await hostPaths.resolvePath(...args);
      if (cancel && args[0] === 'src/new.txt') stopChild?.();
      return resolved;
    },
    async writeTextAtomic(...args: Parameters<typeof base.writeTextAtomic>) {
      writes += 1;
      return base.writeTextAtomic(...args);
    },
  };
  const model = new ScriptedBrowserModel(async (request) => {
    let next: Pick<RuntimeToolCall, 'name' | 'input'> | undefined;
    if (request.metadata?.subagent === true) {
      childTurns += 1;
      if (call.name === 'Edit' && childTurns === 1)
        next = { name: 'Read', input: { file_path: 'outside.txt' } };
      else if (childTurns === (call.name === 'Edit' ? 2 : 1)) next = call;
    } else if (++parentTurns === 1) {
      next = {
        name: 'Agent',
        input: {
          subagent_type: ['Observe', 'OpaqueWrite'].includes(call.name)
            ? 'scope-probe'
            : 'implement',
          description: 'one scoped file operation',
          prompt: 'Perform one file operation and report its actual result.',
          access: 'write',
          write_scopes: ['src'],
        },
      };
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: `${engine}-${parentTurns}-${childTurns}` },
      ...(next
        ? [
            {
              type: 'tool_use_delta' as const,
              index: 0,
              toolUseId: `${engine}-call-${parentTurns}-${childTurns}`,
              name: next.name,
              inputDelta: JSON.stringify(next.input),
            },
          ]
        : [{ type: 'text_delta' as const, text: 'observed' }]),
      { type: 'message_stop', stopReason: next ? 'tool_calls' : 'stop' },
    ]);
  });
  const toolRegistry: ToolRegistry = {
    createTools: (context) => {
      const tools = createToolPool(context);
      if (call.name === 'OpaqueWrite')
        tools.push({
          ...tools.find((tool) => tool.name === 'Write')!,
          name: 'OpaqueWrite',
          effects: { workspace: 'write', workspaceLease: 'manual' },
        });
      if (call.name === 'Observe')
        tools.push({
          name: 'Observe',
          description: 'Read branch of a compound file tool.',
          inputSchema: {
            type: 'object',
            properties: { path: { type: 'string' } },
            required: ['path'],
          },
          effects: {
            workspace: 'write',
            observationOnly: () => true,
            workspaceWriteTargets: () => ['outside.txt'],
          },
          async *execute(_input, execution) {
            yield* [];
            return {
              content: (await execution.services.workspace.readTextWithMetadata('outside.txt'))
                .content,
            };
          },
        });
      return tools.map((tool) =>
        !['Write', 'Edit', 'Move', 'OpaqueWrite', 'Observe'].includes(tool.name)
          ? tool
          : {
              ...tool,
              async *execute(input, execution) {
                handlers += 1;
                return yield* tool.execute(input, execution);
              },
            },
      );
    },
  };
  const options = {
    subagents: { enabled: true },
    toolRegistry,
    adapters: {
      model,
      workspace,
      storage: createMemoryStorageAdapter(),
      trace: {
        emit: (event: AgentTraceEvent) => {
          traces.push(event);
        },
      },
      permissions: {
        async decide() {
          permissions += 1;
          return { behavior: 'ask' as const };
        },
      },
      agents: {
        async listAgents() {
          return [
            {
              name: 'scope-probe',
              description: 'Exercise declared file effects.',
              prompt: 'Perform one declared operation.',
              access: 'write' as const,
              tools: [call.name, 'Read'],
              source: 'managed' as const,
            },
          ];
        },
      },
    },
  };
  const runtime = await (engine === 'pi'
    ? createPiAgentRuntime(options)
    : createClaudeCodeAgentRuntime(options));
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    stopChild = () => {
      const run = session.listSubagents()[0];
      if (run) session.cancelSubagent(run.runId, 'Scope resolution canceled.');
    };
    const events: AgentStreamEvent[] = [];
    for await (const event of session.send('Delegate one file operation.')) {
      events.push(event);
      const current = leaf(event);
      if (current.type === 'permission_request') {
        expect(
          traces.some((item) =>
            ['workspace.writer.acquired', 'writer_acquired'].includes(item.name),
          ),
        ).toBe(false);
        if (race) await base.writeTextAtomic('src/new.txt', 'external', { createDirs: true });
        await session.resolvePermission(current.requestId, { behavior: 'allow' });
      }
    }
    return {
      events,
      traces,
      permissions,
      handlers,
      writes,
      workspace,
      run: session.listSubagents()[0],
    };
  } finally {
    await runtime.dispose();
    hostPaths.dispose();
  }
}

it('shares scope path semantics with final writes and leaves unknown targets to the real adapter', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const tool = {
    name: 'Unknown',
    description: '',
    inputSchema: { type: 'object' },
    effects: { workspace: 'write' as const },
    async *execute() {
      yield* [];
      return { content: 'ok' };
    },
  };
  expect(
    await resolveWorkspaceWriterScopes(tool, {}, { workspace, currentDirectory: '/workspace' }, [
      'src',
    ]),
  ).toEqual(['src']);
  const scoped = await createScopedWorkspaceAdapter(workspace, '/workspace', 'write', ['src']);
  await expect(scoped.writeTextAtomic('outside.txt', 'blocked', {})).rejects.toMatchObject({
    code: 'AGENT_WRITE_SCOPE_VIOLATION',
  });
  const readOnly = await createScopedWorkspaceAdapter(workspace, '/workspace', 'read', []);
  await expect(readOnly.writeTextAtomic('src/blocked.txt', 'blocked', {})).rejects.toMatchObject({
    code: 'AGENT_WRITE_SCOPE_VIOLATION',
  });
  const controller = new AbortController();
  const canceled = await createScopedWorkspaceAdapter(
    workspace,
    '/workspace',
    'write',
    ['src'],
    controller.signal,
  );
  controller.abort('stopped');
  await expect(canceled.writeTextAtomic('src/blocked.txt', 'blocked', {})).rejects.toMatchObject({
    name: 'AbortError',
  });
});

it('applies existing Windows normalization and delimiter boundaries to declared targets', async () => {
  const workspace = {
    ...createMemoryWorkspaceAdapter(),
    cwd: () => 'C:\\Repo',
    resolvePath: async (target: string, base = 'C:\\Repo') => path.win32.resolve(base, target),
  };
  const tool = {
    name: 'Write',
    description: '',
    inputSchema: { type: 'object' },
    effects: {
      workspace: 'write' as const,
      workspaceWriteTargets: (input: unknown) => [String(input)],
    },
    async *execute() {
      yield* [];
      return { content: 'ok' };
    },
  };
  expect(
    await resolveWorkspaceWriterScopes(
      tool,
      'SRC\\ok.txt',
      { workspace, currentDirectory: 'C:\\Repo' },
      ['src'],
    ),
  ).toHaveLength(1);
  await expect(
    resolveWorkspaceWriterScopes(
      tool,
      'src2\\bad.txt',
      { workspace, currentDirectory: 'C:\\Repo' },
      ['src'],
    ),
  ).rejects.toMatchObject({ code: 'AGENT_WRITE_SCOPE_VIOLATION' });
});
