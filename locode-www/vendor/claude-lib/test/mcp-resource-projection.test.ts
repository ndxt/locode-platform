import { describe, expect, it } from 'vitest';
import type {
  ModelAdapter,
  ModelRequest,
  ModelStreamEvent,
} from '../packages/core/src/adapters/types.js';
import type { RuntimeMessage } from '../packages/core/src/protocol/events.js';
import { createOpenAICompatibleModelAdapter } from '../packages/core/src/adapters/model.js';
import { createAnthropicCompatibleModelAdapter } from '../packages/core/src/adapters/anthropicModel.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { projectMcpResourceMessages } from '../packages/core/src/runtime/mcpResourceProjection.js';
import { createClaudeCodeAgentRuntime } from '../packages/core/src/runtime/createRuntime.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import { toolResultMetadata } from '../packages/core/src/vendor/claude-code-core/toolExecution.js';
import {
  autoPermission,
  collect,
  createTempWorkspace,
  ScriptedModel,
  streamEvents,
} from './helpers.js';

const uri = 'skill://example/references/schema.md';
const bodyA = 'FULL_REFERENCE_VERSION_A '.repeat(100);
const bodyB = 'FULL_REFERENCE_VERSION_B '.repeat(100);
const done: ModelStreamEvent[] = [
  { type: 'text_delta', text: 'Done.' },
  { type: 'message_stop', stopReason: 'stop' },
];

function group(
  id: string,
  content = bodyA,
  input: Record<string, unknown> = { uri },
): RuntimeMessage[] {
  return [
    {
      id: `assistant_${id}`,
      role: 'assistant',
      content: '',
      toolCalls: [{ id, name: 'ReadMcpResource', input }],
    },
    {
      id: `tool_${id}`,
      role: 'tool',
      name: 'ReadMcpResource',
      toolCallId: id,
      content,
      metadata: { contextSource: 'skill_reference', data: { uri: input.uri, resource: content } },
    },
  ];
}

function calls(...ids: string[]): ModelStreamEvent[] {
  return [
    ...ids.map((id, index) => ({
      type: 'tool_use_delta' as const,
      index,
      toolUseId: id,
      name: 'ReadMcpResource',
      inputDelta: JSON.stringify({ uri }),
    })),
    { type: 'message_stop', stopReason: 'tool_calls' },
  ];
}

function resourceBodies(messages: RuntimeMessage[]) {
  return messages.filter((message) => message.role === 'tool').map((message) => message.content);
}

describe('MCP resource request projection', () => {
  it('omits repeated full strings without changing history or creating metadata copies', () => {
    const messages = [...group('a'), ...group('b'), ...group('c')];
    const before = structuredClone(messages);
    const projected = projectMcpResourceMessages(messages);
    expect(resourceBodies(projected).filter((body) => body === bodyA)).toHaveLength(1);
    expect(projected[3]!.content).toContain('tool result a');
    expect(projected[5]!.content).toContain('tool result a');
    expect(projected[3]!.metadata).toBe(messages[3]!.metadata);
    expect(projected[0]).toBe(messages[0]);
    expect(messages).toEqual(before);
    expect(projectMcpResourceMessages(messages)).toEqual(projected);
  });

  it('keeps A -> B -> A and scopes matching by the exact URI and server arguments', () => {
    const versions = [...group('a'), ...group('b', bodyB), ...group('c')];
    expect(projectMcpResourceMessages(versions)).toBe(versions);
    const parameters = [
      ...group('a'),
      ...group('b', bodyA, { uri, server: 'second' }),
      ...group('c', bodyA, { uri, server: '' }),
      ...group('d', bodyA, { uri: `${uri}?revision=2` }),
    ];
    expect(projectMcpResourceMessages(parameters)).toBe(parameters);
  });

  it('does not use a clipped result, fullResult, or a compaction summary as full-body evidence', () => {
    const clipped = group('clipped');
    clipped[1]!.content = `${bodyA.slice(0, 40)} [truncated]`;
    clipped[1]!.metadata!.fullResult = bodyA;
    const messages: RuntimeMessage[] = [
      { id: 'summary', role: 'user', content: bodyA, metadata: { runtime: 'compact_summary' } },
      ...clipped,
      ...group('full'),
    ];
    expect(projectMcpResourceMessages(messages)).toBe(messages);
    const changed = [...group('a'), ...clipped, ...group('again')];
    expect(projectMcpResourceMessages(changed)).toBe(changed);
  });

  it('invalidates an earlier match after a failed or unknown newer resource read', () => {
    for (const metadata of [
      { errorCode: 'READ_FAILED', data: { uri, resource: bodyA } },
      toolResultMetadata({ content: bodyA, isError: true, data: { uri, resource: bodyA } })!,
      { data: { uri, resource: { text: bodyA } } },
      { data: { uri: 'different://resource', resource: bodyA } },
    ]) {
      const middle = group('uncertain');
      middle[1]!.metadata = metadata;
      const messages = [...group('a'), ...middle, ...group('b')];
      expect(projectMcpResourceMessages(messages)).toBe(messages);
    }
  });

  it('cannot use orphaned, incomplete, or interleaved tool groups as visible evidence', () => {
    const incomplete = group('a');
    incomplete[0]!.toolCalls!.push({ id: 'missing', name: 'Read', input: { file_path: 'x' } });
    for (const prefix of [
      group('a').slice(1),
      incomplete,
      [
        group('a')[0]!,
        { id: 'break', role: 'user' as const, content: 'interleaved' },
        group('a')[1]!,
      ],
    ]) {
      const messages = [...prefix, ...group('b')];
      expect(projectMcpResourceMessages(messages)).toBe(messages);
    }
  });

  it('deduplicates a complete same-turn tool group and restores the retained source after removal', () => {
    const first = group('a');
    const second = group('b');
    first[0]!.toolCalls!.push(second[0]!.toolCalls![0]!);
    const messages = [first[0]!, first[1]!, second[1]!];
    expect(resourceBodies(projectMcpResourceMessages(messages))).toHaveLength(2);
    expect(projectMcpResourceMessages(messages)[2]!.content).not.toBe(bodyA);
    // The original stored second result remains a usable full source in a later request.
    const retained = [second[0]!, second[1]!, ...group('c')];
    expect(
      resourceBodies(projectMcpResourceMessages(retained)).filter((body) => body === bodyA),
    ).toHaveLength(1);
    expect(projectMcpResourceMessages(retained)[1]!.content).toBe(bodyA);
  });

  it('does not grow small results or infer support for unrecognized input fields', () => {
    const small = [...group('a', 'short'), ...group('b', 'short')];
    expect(projectMcpResourceMessages(small)).toBe(small);
    const unknown = [
      ...group('a', bodyA, { uri, offset: 0 }),
      ...group('b', bodyA, { uri, offset: 0 }),
    ];
    expect(projectMcpResourceMessages(unknown)).toBe(unknown);
  });
});

describe('MCP resource projection through runtime model requests', () => {
  it.each(['openai', 'anthropic'] as const)(
    'reads fresh data while sharing the %s measurement and outbound projection',
    async (format) => {
      const workspace = await createTempWorkspace();
      const adapter =
        format === 'openai'
          ? createOpenAICompatibleModelAdapter({
              model: 'generic',
              provider: 'deepseek',
              baseURL: 'https://example.invalid/v1',
            })
          : createAnthropicCompatibleModelAdapter({ model: 'generic' });
      const measured: string[] = [];
      const outbound: string[] = [];
      const captured: RuntimeMessage[][] = [];
      let readCount = 0;
      let turn = 0;
      const model: ScriptedModel & ModelAdapter = new ScriptedModel(async (request) => {
        captured.push(structuredClone(request.messages));
        outbound.push(JSON.stringify(adapter.contextProjection!(request)));
        turn += 1;
        return streamEvents(
          turn === 1
            ? calls('a', 'duplicate')
            : turn === 2
              ? calls('b')
              : turn === 3
                ? calls('a-again')
                : done,
        );
      });
      model.contextProjection = (request) => {
        const projection = adapter.contextProjection!(request);
        measured.push(JSON.stringify(projection));
        return projection;
      };
      const storage = createMemoryStorageAdapter();
      const runtime = await createClaudeCodeAgentRuntime({
        context: { mode: 'observe' },
        adapters: {
          model,
          storage,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          mcp: {
            listResources: async () => [],
            readResource: async () => [bodyA, bodyA, bodyB, bodyA][readCount++]!,
          },
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      try {
        const events = await collect(session.send('Read current reference versions.'));
        expect(readCount).toBe(4);
        expect(turn).toBe(4);
        expect(resourceBodies(captured[1]!).filter((body) => body === bodyA)).toHaveLength(1);
        expect(resourceBodies(captured[3]!).filter((body) => body === bodyA)).toHaveLength(2);
        expect(resourceBodies(captured[3]!).filter((body) => body === bodyB)).toHaveLength(1);
        expect(measured).toEqual(outbound);
        expect(outbound[1]!.split(bodyA).length - 1).toBe(1);
        const stored = (await session.getMessages()).filter((message) => message.role === 'tool');
        expect(stored.map((message) => message.content)).toEqual([bodyA, bodyA, bodyB, bodyA]);
        const originalChars = resourceBodies(captured[1]!).reduce(
          (sum, body) => sum + body.length,
          0,
        );
        expect(2 * bodyA.length - originalChars).toBeGreaterThan(2000);
        expect(events.filter((event) => event.type === 'tool_result')).toHaveLength(4);
        const latestUsage = events.filter((event) => event.type === 'context_usage').at(-1)!;
        if (latestUsage.type !== 'context_usage') throw new Error('Missing usage');
        expect(latestUsage.toolResultChars).toBe(
          resourceBodies(captured[3]!).reduce((sum, body) => sum + body.length, 0),
        );
      } finally {
        await session.dispose();
        await runtime.dispose();
        await workspace.cleanup();
      }
    },
  );

  it('never treats preserved full data as loaded when the runtime clips every read', async () => {
    const workspace = await createTempWorkspace();
    let reads = 0;
    let turn = 0;
    let bodies: string[] = [];
    const model = new ScriptedModel(async (request) => {
      turn += 1;
      bodies = resourceBodies(request.messages);
      return streamEvents(turn === 1 ? calls('first') : turn === 2 ? calls('second') : done);
    });
    const runtime = await createClaudeCodeAgentRuntime({
      context: { mode: 'observe', toolResultBudget: { maxModelChars: 300 } },
      adapters: {
        model,
        workspace: createNodeWorkspaceAdapter(workspace.cwd),
        permissions: autoPermission(),
        mcp: {
          listResources: async () => [],
          readResource: async () => {
            reads += 1;
            return bodyA;
          },
        },
      },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd });
    try {
      await collect(session.send('Read again after clipping.'));
      expect(reads).toBe(2);
      expect(bodies).toHaveLength(2);
      expect(bodies.every((body) => body.includes('Tool result truncated'))).toBe(true);
      expect(bodies.some((body) => body.includes('already included in full'))).toBe(false);
    } finally {
      await session.dispose();
      await runtime.dispose();
      await workspace.cleanup();
    }
  });

  it('executes reads again after a real adapter failure and keeps the failure evidence', async () => {
    const workspace = await createTempWorkspace();
    let reads = 0;
    let turn = 0;
    let projected: RuntimeMessage[] = [];
    const model = new ScriptedModel(async (request) => {
      turn += 1;
      projected = structuredClone(request.messages);
      return streamEvents(turn < 4 ? calls(`read-${turn}`) : done);
    });
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace: createNodeWorkspaceAdapter(workspace.cwd),
        permissions: autoPermission(),
        mcp: {
          listResources: async () => [],
          readResource: async () => {
            reads += 1;
            if (reads === 1) throw new Error('Temporary resource failure');
            return bodyA;
          },
        },
      },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd });
    try {
      const events = await collect(session.send('Read again after the temporary failure.'));
      expect(reads).toBe(3);
      expect(resourceBodies(projected).filter((body) => body === bodyA)).toHaveLength(1);
      expect(resourceBodies(projected)[0]).toContain('Temporary resource failure');
      expect(events.filter((event) => event.type === 'tool_result' && event.isError)).toHaveLength(
        1,
      );
      expect(
        (await session.getMessages()).find((message) => message.role === 'tool')!.metadata?.isError,
      ).toBe(true);
    } finally {
      await session.dispose();
      await runtime.dispose();
      await workspace.cleanup();
    }
  });

  it.each(['manual', 'automatic', 'provider-retry'] as const)(
    'reprojects after real %s compaction removes the earlier full-source result',
    async (mode) => {
      const workspace = await createTempWorkspace();
      const storage = createMemoryStorageAdapter();
      const history: RuntimeMessage[] = [
        { id: 'old-user', role: 'user', content: 'Earlier request' },
        ...group('old-source'),
        {
          id: 'old-answer',
          role: 'assistant',
          content: 'Obsolete intermediate reasoning. '.repeat(4000),
        },
        { id: 'current-user', role: 'user', content: 'Latest request' },
        ...group('retained-source'),
        { id: 'current-answer', role: 'assistant', content: 'Done.' },
      ];
      await storage.writeTranscript!('resource-compact', history, { cwd: workspace.cwd });
      const captured: RuntimeMessage[][] = [];
      const model = new ScriptedModel(async (request: ModelRequest) => {
        captured.push(structuredClone(request.messages));
        if (mode === 'provider-retry' && captured.length === 1)
          throw new Error('413 prompt too long');
        return streamEvents(done);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        context: {
          mode: mode === 'automatic' ? 'compact' : 'observe',
          maxInputTokens: 20_000,
          compactAt: 10_000,
          compact: { keepLastMessages: 3, summaryMode: 'local', targetInputTokens: 9000 },
        },
        adapters: {
          model,
          storage,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'resource-compact',
        resume: true,
      });
      try {
        const events =
          mode === 'manual' ? [] : await collect(session.send('Use the retained reference.'));
        const boundary =
          mode === 'manual'
            ? await session.compact({ keepLastMessages: 3, summaryMode: 'local' })
            : events.find((event) => event.type === 'compact_boundary');
        expect(boundary).toMatchObject({ metadata: { compacted: true } });
        const stored = await session.getMessages();
        expect(stored.some((message) => message.id === 'tool_old-source')).toBe(false);
        expect(stored.find((message) => message.id === 'tool_retained-source')!.content).toBe(
          bodyA,
        );
        if (mode === 'manual') await collect(session.send('Use the retained reference.'));
        expect(captured).toHaveLength(mode === 'provider-retry' ? 2 : 1);
        expect(resourceBodies(captured.at(-1)!)).toEqual([bodyA]);
      } finally {
        await session.dispose();
        await runtime.dispose();
        await workspace.cleanup();
      }
    },
  );
});
