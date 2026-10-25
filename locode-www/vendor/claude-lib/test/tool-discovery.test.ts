import { expect, it } from 'vitest';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import { createWriteTool } from '../packages/core/src/tools/file/createWriteTool.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

const done = () =>
  browserStreamEvents([
    { type: 'text_delta', text: 'Done' },
    { type: 'message_stop', stopReason: 'end_turn' },
  ]);
const call = (name: string, input: unknown = {}) =>
  browserStreamEvents([
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: `call-${name}`,
      name,
      inputDelta: JSON.stringify(input),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);
const names = (request: { tools: { name: string }[] }) => request.tools.map((tool) => tool.name);
function tool(name: string, execute = () => ({ content: 'read' })): RuntimeTool {
  return {
    name,
    deferLoading: true,
    description: `Special operation ${name}`,
    inputSchema: {
      type: 'object',
      properties: { note: { type: 'string', description: 'contract '.repeat(100) } },
    },
    async *execute() {
      yield* [];
      return execute();
    },
  };
}
function runtimeFor(model: ScriptedBrowserModel, tools: RuntimeTool[]) {
  return new ClaudeCodeRuntime({
    adapters: {
      model,
      storage: createMemoryStorageAdapter(),
      workspace: createMemoryWorkspaceAdapter({ 'target.json': '{"ok":true}' }),
      permissions: browserAutoPermission(),
    },
    toolRegistry: { createTools: () => tools },
    maxTurns: 8,
  });
}

it('keeps deferred schemas absent, activates exact names only and resets at a new user run', async () => {
  const tools = Array.from({ length: 20 }, (_, i) => tool(`Operation${i}`));
  let step = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    step++;
    if (step === 1 || step === 3) {
      expect(names(request)).toEqual(['ToolSearch']);
      // Same serialized ModelRequest.tools denominator including discovery overhead.
      const full = tools.map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
      }));
      expect(JSON.stringify(request.tools).length).toBeLessThan(JSON.stringify(full).length * 0.6);
    } else {
      expect(names(request)).toEqual(['Operation19', 'ToolSearch']);
    }
    return step === 1 ? call('ToolSearch', { query: 'Special', names: ['Operation19'] }) : done();
  });
  const runtime = runtimeFor(model, tools);
  const session = await runtime.createSession({ cwd: '/workspace' });
  try {
    for (const message of ['Discover', 'New task']) {
      const events = await collectBrowserEvents(session.send(message));
      expect(events.filter((event) => event.type === 'result' && event.isError)).toEqual([]);
    }
    expect(step).toBe(3);
  } finally {
    await runtime.dispose();
  }
});

it('does not activate unrelated MCP tools when a query names already visible resource readers', async () => {
  const visible = ['Skill', 'ReadMcpResource', 'ListMcpResources'].map((name) => ({
    ...tool(name),
    deferLoading: false,
  }));
  const tools = [
    ...visible,
    ...Array.from({ length: 12 }, (_, i) => ({
      ...tool(`mcp__domain__operation${i}`),
      description: 'MCP skill resource operation',
    })),
  ];
  let step = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    step++;
    expect(names(request)).toEqual(['Skill', 'ReadMcpResource', 'ListMcpResources', 'ToolSearch']);
    if (step === 2) {
      const result = request.messages.find((message) => message.role === 'tool');
      expect(result?.content).toContain('Already available');
    }
    return step === 1
      ? call('ToolSearch', { query: 'Skill 与 MCP 资源读取（ReadMcpResource/ListMcpResources）' })
      : done();
  });
  const runtime = runtimeFor(model, tools);
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    const events = await collectBrowserEvents(session.send('Inspect skill'));
    expect(events.filter((event) => event.type === 'result' && event.isError)).toEqual([]);
    expect(step).toBe(2);
  } finally {
    await runtime.dispose();
  }
});

it('still bounds broad capability discovery to eight without an exact name', async () => {
  let step = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    step++;
    if (step === 2) expect(names(request)).toHaveLength(9);
    return step === 1 ? call('ToolSearch', { query: 'Special operation' }) : done();
  });
  const runtime = runtimeFor(
    model,
    Array.from({ length: 20 }, (_, i) => tool(`Operation${i}`)),
  );
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    const events = await collectBrowserEvents(session.send('Find capability'));
    expect(events.filter((event) => event.type === 'result' && event.isError)).toEqual([]);
    expect(step).toBe(2);
  } finally {
    await runtime.dispose();
  }
});

it('runs only discovered tools and preserves activation through a tool-pool refresh', async () => {
  let executions = 0;
  const target = tool('Inspect', () => {
    executions++;
    return { content: 'v1', contextPatch: { allowedTools: ['Inspect'] } };
  });
  let step = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    step++;
    if (step > 1) expect(names(request)).toContain('Inspect');
    return step === 1
      ? call('ToolSearch', { query: '', names: ['Inspect'] })
      : step === 2
        ? call('Inspect')
        : done();
  });
  const runtime = runtimeFor(model, [target]);
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    await collectBrowserEvents(session.send('Inspect'));
    expect(executions).toBe(1);
  } finally {
    await runtime.dispose();
  }
});

it('recovers a known inactive call with its exact schema before any dispatch', async () => {
  let executions = 0;
  let step = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    step++;
    if (step === 1) expect(names(request)).toEqual(['ToolSearch']);
    if (step === 2) {
      expect(names(request)).toEqual(['Inspect', 'ToolSearch']);
      expect(
        request.messages.some(
          (message) =>
            message.metadata?.runtime === 'tool_input_rejected' &&
            message.metadata.toolName === 'Inspect',
        ),
      ).toBe(true);
      expect(executions).toBe(0);
    }
    return step <= 2 ? call('Inspect') : done();
  });
  const runtime = runtimeFor(model, [
    tool('Inspect', () => {
      executions++;
      return { content: 'read' };
    }),
  ]);
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    await collectBrowserEvents(session.send('Inspect'));
    expect(executions).toBe(1);
  } finally {
    await runtime.dispose();
  }
});

it('does not discover or recover tools excluded by a per-send policy', async () => {
  let executions = 0;
  let step = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    step++;
    expect(names(request)).toEqual(['ToolSearch']);
    if (step === 2) {
      const result = request.messages.find((message) => message.role === 'tool');
      expect(result?.content).toContain('No specialized tools matched');
    }
    if (step === 3)
      expect(
        request.messages.some(
          (message) =>
            message.metadata?.runtime === 'tool_input_rejected' &&
            message.metadata.toolName === 'Inspect',
        ),
      ).toBe(true);
    return step === 1
      ? call('ToolSearch', { query: 'Inspect', names: ['Inspect'] })
      : step === 2
        ? call('Inspect')
        : done();
  });
  const runtime = runtimeFor(model, [
    tool('Inspect', () => {
      executions++;
      return { content: 'read' };
    }),
  ]);
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    const events = await collectBrowserEvents(
      session.send({ text: 'Restricted', executionPolicy: { allowedTools: ['ToolSearch'] } }),
    );
    expect(executions).toBe(0);
    expect(step).toBe(3);
    expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
      isError: false,
      stopReason: 'end_turn',
    });
  } finally {
    await runtime.dispose();
  }
});

it('keeps explicit tool selections usable without an extra discovery call', async () => {
  const model = new ScriptedBrowserModel(async (request) => {
    expect(names(request)).toEqual(['Inspect']);
    return done();
  });
  const runtime = runtimeFor(model, [tool('Inspect')]);
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    const events = await collectBrowserEvents(
      session.send({ text: 'Inspect', executionPolicy: { allowedTools: ['Inspect'] } }),
    );
    expect(events.filter((event) => event.type === 'result' && event.isError)).toEqual([]);
  } finally {
    await runtime.dispose();
  }
});

it('uses deferred host verifiers without exposing their tool schema', async () => {
  let reads = 0;
  const verifier: RuntimeTool = {
    ...tool('Inspect'),
    taskVerification: {
      supports: (path) => path.endsWith('target.json'),
      read: async () => {
        reads++;
        return { expected: { ok: true }, actual: { ok: true }, valid: true, details: [] };
      },
    },
  };
  let step = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    expect(names(request)).not.toContain('Inspect');
    step++;
    return step === 1
      ? call('TodoWrite', {
          todos: [],
          batch: {
            id: 'scope',
            objective: 'Readback',
            targets: ['/workspace/target.json'],
          },
          updates: [
            {
              path: '/workspace/target.json',
              status: 'verify',
              checks: [{ pointer: '/ok', equals: true }],
            },
          ],
        })
      : done();
  });
  const runtime = runtimeFor(model, [createTodoWriteTool(), verifier]);
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    const events = await collectBrowserEvents(session.send('Verify'));
    expect(reads).toBeGreaterThan(0);
    const feedback = model.requests[1]!.messages.filter((message) => message.role === 'tool').at(
      -1,
    )!;
    const summary = JSON.parse(feedback.content as string);
    expect(summary.requestedVerification).toEqual([
      expect.objectContaining({
        path: '/workspace/target.json',
        status: 'completed',
        verification: expect.objectContaining({
          readback: 'matched',
          valid: true,
          checksPassed: true,
        }),
      }),
    ]);
    expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
      isError: false,
      stopReason: 'end_turn',
    });
  } finally {
    await runtime.dispose();
  }
});

it('still requires permission after discovering a write tool', async () => {
  let step = 0;
  let approvals = 0;
  const workspace = createMemoryWorkspaceAdapter();
  const model = new ScriptedBrowserModel(async () => {
    step++;
    return step === 1
      ? call('ToolSearch', { query: '', names: ['Write'] })
      : step === 2
        ? call('Write', { file_path: '/workspace/new.txt', content: 'must not save' })
        : done();
  });
  const runtime = new ClaudeCodeRuntime({
    adapters: {
      model,
      workspace,
      storage: createMemoryStorageAdapter(),
      permissions: {
        async decide() {
          approvals++;
          return { behavior: 'deny', message: 'Denied' };
        },
      },
    },
    toolRegistry: { createTools: () => [{ ...createWriteTool(), deferLoading: true }] },
  });
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    await collectBrowserEvents(session.send('Write'));
    expect(approvals).toBe(1);
    expect((await workspace.readTextWithMetadata('/workspace/new.txt')).exists).toBe(false);
  } finally {
    await runtime.dispose();
  }
});
