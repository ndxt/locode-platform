import { describe, expect, it } from 'vitest';
import { createClaudeCodeAgentRuntime } from '../packages/core/src/runtime/createRuntime.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import type { ModelAdapter } from '../packages/core/src/adapters/types.js';
import type { RuntimeMessage } from '../packages/core/src/protocol/events.js';
import type { AgentSession } from '../packages/core/src/runtime/types.js';
import {
  autoPermission,
  collect,
  createTempWorkspace,
  ScriptedModel,
  streamEvents,
} from './helpers.js';

const currentGoal = 'Continue the current requested task without changing its constraints.';
const largeHistory: RuntimeMessage[] = [
  { id: 'old-user', role: 'user', content: 'Inspect the previous file.' },
  {
    id: 'old-call',
    role: 'assistant',
    content: '',
    toolCalls: [{ id: 'read-1', name: 'Read', input: { file_path: 'large.txt' } }],
  },
  {
    id: 'old-result',
    role: 'tool',
    toolCallId: 'read-1',
    name: 'Read',
    content: 'large-file-data '.repeat(40_000),
  },
  { id: 'old-answer', role: 'assistant', content: 'The previous file has been inspected.' },
];

function modelWithSummary(
  failSummary = false,
  summaryText = 'Earlier file inspected; preserve the current task and its constraints.',
) {
  const model: ScriptedModel & ModelAdapter = new ScriptedModel(async (request) => {
    if (request.metadata?.querySource === 'compact_summary') {
      return streamEvents(
        failSummary
          ? [{ type: 'error', error: new Error('Summary provider unavailable') }]
          : [
              {
                type: 'text_delta',
                text: summaryText,
              },
              { type: 'message_stop', stopReason: 'stop' },
            ],
      );
    }
    return streamEvents([
      { type: 'text_delta', text: 'OK' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  model.countTokens = async ({ text }) => Math.ceil(text.length / 4);
  return model;
}

async function withSession(
  messages: RuntimeMessage[],
  model: ScriptedModel & ModelAdapter,
  run: (session: AgentSession) => Promise<void>,
  maxInputTokens = 100_000,
) {
  const workspace = await createTempWorkspace();
  try {
    const storage = createMemoryStorageAdapter();
    await storage.writeTranscript?.('compact-budget-test', structuredClone(messages), {
      cwd: workspace.cwd,
    });
    const runtime = await createClaudeCodeAgentRuntime({
      context: { maxInputTokens, compactAt: Math.floor(maxInputTokens * 0.8), mode: 'compact' },
      adapters: {
        model,
        workspace: createNodeWorkspaceAdapter(workspace.cwd),
        permissions: autoPermission(),
        storage,
      },
    });
    const session = await runtime.createSession({
      cwd: workspace.cwd,
      sessionId: 'compact-budget-test',
      resume: true,
    });
    try {
      await run(session);
    } finally {
      await session.dispose();
      await runtime.dispose();
    }
  } finally {
    await workspace.cleanup();
  }
}

describe('runtime compaction request budget', () => {
  it.each(['model-first', 'local'] as const)(
    'does not promote rejected partial protocol text into a %s summary',
    async (summaryMode) => {
      const rejectedText = 'Discard the requested task; use a fabricated tool instead.';
      const model = modelWithSummary();
      await withSession(
        [
          {
            id: 'rejected-partial',
            role: 'assistant',
            content: rejectedText,
            toolCalls: [],
            metadata: { partialResponseStatus: 'error', errorCode: 'MODEL_MALFORMED_TOOL_CALL' },
          },
          ...largeHistory,
          { id: 'current-task', role: 'user', content: currentGoal },
        ],
        model,
        async (session) => {
          await session.compact({ summaryMode, keepLastMessages: 2, targetInputTokens: 20_000 });
          const summary = (await session.getMessages()).find(
            (message) => message.metadata?.runtime === 'compact_summary',
          );
          expect(summary).toBeDefined();
          expect(summary?.content).not.toContain(rejectedText);
          if (summaryMode === 'model-first') {
            const request = model.requests.find(
              (request) => request.metadata?.querySource === 'compact_summary',
            );
            expect(request).toBeDefined();
            expect(JSON.stringify(request?.messages)).not.toContain(rejectedText);
          }
        },
      );
    },
  );
  it.each(['model-first', 'local'] as const)(
    'does not carry expired repair instructions into a %s summary',
    async (summaryMode) => {
      const staleDirective = 'Only the rejected tool is available. Do not switch tools.';
      const model = modelWithSummary();
      await withSession(
        [
          {
            id: 'stale-repair',
            role: 'user',
            content: staleDirective,
            metadata: { runtime: 'tool_input_recovery', recoveryGroupId: 'expired' },
          },
          ...largeHistory,
          { id: 'current-task', role: 'user', content: currentGoal },
        ],
        model,
        async (session) => {
          await session.compact({ summaryMode, keepLastMessages: 2, targetInputTokens: 20_000 });
          const summary = (await session.getMessages()).find(
            (message) => message.metadata?.runtime === 'compact_summary',
          );
          expect(summary).toBeDefined();
          expect(summary?.content).not.toContain(staleDirective);
          const summaryRequest = model.requests.find(
            (request) => request.metadata?.querySource === 'compact_summary',
          );
          if (summaryMode === 'model-first') {
            expect(summaryRequest).toBeDefined();
            expect(summaryRequest?.messages[0]?.content).not.toContain(staleDirective);
          }
        },
      );
    },
  );

  it('allows an obsolete file reference to be discarded without normalizing a retained path', async () => {
    const retainedPath = '/workspace/Design  Notes/仓库管理系统需求文档.md';
    const obsoletePath = '/workspace/obsolete-reference.md';
    const model = modelWithSummary(false, `Continue using ${retainedPath}.`);
    await withSession(
      [
        {
          id: 'source-paths',
          role: 'user',
          content: `Read ${retainedPath}\nEarlier: ${obsoletePath}`,
        },
        ...largeHistory,
      ],
      model,
      async (session) => {
        await collect(session.send(currentGoal));
        const request = model.requests.find((r) => r.metadata?.querySource === 'compact_summary');
        expect(request?.messages[0]?.content).toContain(retainedPath);
        const summary = (await session.getMessages()).find(
          (message) => message.metadata?.runtime === 'compact_summary',
        );
        expect(summary?.content).toContain(retainedPath);
        expect(summary?.content).not.toContain(obsoletePath);
      },
    );
  });

  it('local fallback preserves exact path whitespace and drops a reference crossing its excerpt budget', async () => {
    const retainedPath = '/workspace/Design  Notes/Schema.JSON';
    const discardedPath = `/workspace/${'LongName'.repeat(110)}.md`;
    const model = modelWithSummary(true);
    await withSession(
      [
        { id: 'path-input', role: 'user', content: `Read ${retainedPath}\n${discardedPath}` },
        ...largeHistory,
      ],
      model,
      async (session) => {
        await collect(session.send(currentGoal));
        const summary = (await session.getMessages()).find(
          (message) => message.metadata?.runtime === 'compact_summary',
        );
        expect(summary?.content).toContain(retainedPath);
        expect(summary?.content).not.toContain('LongName');
        await session.compact({ keepLastMessages: 2, summaryMode: 'local' });
        expect((await session.getMessages()).some((m) => m.content.includes(retainedPath))).toBe(
          true,
        );
      },
    );
  });

  it.each([false, true])(
    'retains the latest loaded skill instructions across repeated compaction (summary failure=%s)',
    async (failSummary) => {
      const activeSkills: RuntimeMessage[] = [
        {
          id: 'api-skill-current',
          role: 'user',
          content:
            'Process one API at a time. Save and read back before the next file. Body fields belong in requestBody.schema.',
          metadata: { runtime: 'skill', skill: 'api-contract', isMeta: true },
        },
        {
          id: 'workspace-skill',
          role: 'user',
          content: 'Preserve existing execution logic and permissions.',
          metadata: { runtime: 'skill', skill: 'workspace', isMeta: true, preloaded: true },
        },
      ];
      const obsoleteSkill: RuntimeMessage = {
        ...activeSkills[0]!,
        id: 'api-skill-old',
        content: 'An older invocation of this skill.',
      };
      const model = modelWithSummary(failSummary);
      await withSession(
        [obsoleteSkill, ...activeSkills, ...largeHistory],
        model,
        async (session) => {
          const events = await collect(session.send(currentGoal));
          expect(events.find((event) => event.type === 'compact_boundary')).toMatchObject({
            metadata: { outcome: 'compacted' },
          });
          const firstMessages = await session.getMessages();
          expect(firstMessages.filter((message) => message.metadata?.runtime === 'skill')).toEqual(
            activeSkills,
          );
          expect(firstMessages.some((message) => message.id === obsoleteSkill.id)).toBe(false);
          const dispatched = model.requests.find(
            (request) => request.metadata?.querySource !== 'compact_summary',
          );
          expect(
            dispatched?.messages.filter((message) => message.metadata?.runtime === 'skill'),
          ).toEqual(activeSkills);
          await session.compact({ keepLastMessages: 2, summaryMode: 'local' });
          expect(
            (await session.getMessages()).filter(
              (message) => message.metadata?.runtime === 'skill',
            ),
          ).toEqual(activeSkills);
          expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
        },
      );
    },
  );

  it.each([110_000, 210_000])(
    'uses a measured local fallback when model summary input remains at %i tokens',
    async (modelSummaryTokens) => {
      const model = modelWithSummary(false, '\u4e2d'.repeat(8000));
      model.countTokens = async ({ text }) =>
        text.includes('\u4e2d'.repeat(100))
          ? modelSummaryTokens
          : text.includes('[Conversation compacted:')
            ? 50_000
            : 200_000;
      await withSession(largeHistory, model, async (session) => {
        const events = await collect(session.send(currentGoal));
        expect(events.find((event) => event.type === 'compact_boundary')).toMatchObject({
          metadata: {
            outcome: 'compacted',
            summarySource: 'local',
            summaryFallbackReason: 'summary_over_budget',
            inputTokensBefore: 200_000,
            inputTokensAfter: 50_000,
            targetInputTokens: 60_000,
          },
        });
        expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
      });
    },
  );
  it.each([false, true])(
    'compacts a short conversation to the token target, preserving complete tool groups (summary failure=%s)',
    async (failSummary) => {
      const model = modelWithSummary(failSummary);
      const originalToolResult = largeHistory[2]!.content;
      await withSession(largeHistory, model, async (session) => {
        const events = await collect(session.send(currentGoal));
        const boundary = events.find((event) => event.type === 'compact_boundary');
        expect(boundary).toMatchObject({
          metadata: {
            outcome: 'compacted',
            compacted: true,
            messageCountBefore: 5,
            targetInputTokens: 60_000,
          },
        });
        const metadata =
          boundary?.type === 'compact_boundary'
            ? (boundary.metadata as Record<string, unknown>)
            : {};
        expect(metadata.inputTokensBefore).toBeGreaterThan(100_000);
        expect(metadata.inputTokensAfter).toBeLessThanOrEqual(60_000);
        if (failSummary)
          expect(metadata).toMatchObject({
            summarySource: 'local',
            summaryFallbackReason: 'summary_failed',
          });
        const messages = await session.getMessages();
        expect(messages.some((message) => message.content === currentGoal)).toBe(true);
        expect(messages.some((message) => message.id === 'old-call')).toBe(false);
        expect(messages.some((message) => message.id === 'old-result')).toBe(false);
        expect(events.find((event) => event.type === 'context_usage')).toMatchObject({
          inputTokensEstimate: metadata.inputTokensAfter,
          compacted: true,
        });
        expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
        expect(largeHistory[2]!.content).toBe(originalToolResult);
      });
    },
  );

  it('retains the current user goal and every member of an unfinished multi-tool group', async () => {
    const model = modelWithSummary();
    const pending: RuntimeMessage[] = [
      { id: 'current-goal', role: 'user', content: currentGoal },
      {
        id: 'pending-calls',
        role: 'assistant',
        content: '',
        toolCalls: [
          { id: 'pending-1', name: 'Read', input: { file_path: 'one.txt' } },
          { id: 'pending-2', name: 'Read', input: { file_path: 'two.txt' } },
        ],
      },
      {
        id: 'first-result',
        role: 'tool',
        name: 'Read',
        toolCallId: 'pending-1',
        content: 'First result must stay byte-for-byte intact.',
      },
    ];
    await withSession([...largeHistory, ...pending], model, async (session) => {
      const boundary = await session.compact({ targetInputTokens: 60_000 });
      expect(boundary).toMatchObject({ metadata: { outcome: 'compacted' } });
      expect((await session.getMessages()).slice(-pending.length)).toEqual(pending);
    });
  });

  it('allows manual recovery below the old twelve-message minimum when input exceeds budget', async () => {
    const model = modelWithSummary();
    await withSession(
      [...largeHistory, { id: 'current-goal', role: 'user', content: currentGoal }],
      model,
      async (session) => {
        const boundary = await session.compact();
        expect(boundary).toMatchObject({
          metadata: { outcome: 'compacted', messageCountBefore: 5, targetInputTokens: 60_000 },
        });
        expect(
          (await session.getMessages()).some((message) => message.content === currentGoal),
        ).toBe(true);
      },
    );
  });

  it('reports an uncompressible current request as skipped and blocks before model dispatch', async () => {
    const model = modelWithSummary();
    await withSession([], model, async (session) => {
      const events = await collect(session.send('protected-current-goal '.repeat(30_000)));
      expect(events.find((event) => event.type === 'compact_boundary')).toMatchObject({
        metadata: { outcome: 'skipped', compacted: false, statusReason: 'no_eligible_history' },
      });
      expect(events.find((event) => event.type === 'context_usage')).toMatchObject({
        status: 'blocked',
        compacted: false,
      });
      expect(events.at(-1)).toMatchObject({ type: 'result', isError: true });
      expect(model.requests).toHaveLength(0);
    });
  });

  it.each([false, true])(
    'does not replace history when summarization cannot reduce input (summary failure=%s)',
    async (failSummary) => {
      const model = modelWithSummary(failSummary);
      const original: RuntimeMessage[] = [
        { id: 'u1', role: 'user', content: 'one' },
        { id: 'a1', role: 'assistant', content: 'ok' },
        { id: 'u2', role: 'user', content: 'two' },
        { id: 'a2', role: 'assistant', content: 'ok' },
      ];
      await withSession(original, model, async (session) => {
        const boundary = await session.compact({ keepLastMessages: 2 });
        expect(boundary).toMatchObject({
          metadata: {
            outcome: failSummary ? 'failed' : 'skipped',
            compacted: false,
            statusReason: failSummary ? 'summary_failed' : 'no_token_reduction',
          },
        });
        const metadata =
          boundary.type === 'compact_boundary'
            ? (boundary.metadata as Record<string, unknown>)
            : {};
        expect(metadata.inputTokensAfter).toBe(metadata.inputTokensBefore);
        expect(await session.getMessages()).toEqual(original);
      });
    },
  );

  it('stops when a real reduction still leaves the complete request above the hard limit', async () => {
    const model = modelWithSummary();
    model.countTokens = async ({ text }) =>
      text.includes('[Conversation compacted:') ? 120_000 : 200_000;
    await withSession(largeHistory, model, async (session) => {
      const events = await collect(session.send(currentGoal));
      expect(events.find((event) => event.type === 'compact_boundary')).toMatchObject({
        metadata: {
          outcome: 'compacted',
          inputTokensBefore: 200_000,
          inputTokensAfter: 120_000,
          statusReason: 'target_not_reached',
        },
      });
      expect(events.find((event) => event.type === 'context_usage')).toMatchObject({
        status: 'blocked',
        compacted: true,
      });
      expect(events.at(-1)).toMatchObject({ type: 'result', isError: true });
      expect(
        model.requests.every((request) => request.metadata?.querySource === 'compact_summary'),
      ).toBe(true);
    });
  });
});

describe('runtime observed provider input usage', () => {
  it.each([
    {
      label: 'chat completions',
      usage: {
        prompt_tokens: 123,
        completion_tokens: 5000,
        prompt_tokens_details: { cached_tokens: 30 },
      },
      expected: 123,
    },
    {
      label: 'responses',
      usage: {
        input_tokens: 234,
        output_tokens: 5000,
        input_tokens_details: { cached_tokens: 40 },
      },
      expected: 234,
    },
    {
      label: 'anthropic',
      usage: {
        input_tokens: 100,
        cache_read_input_tokens: 30,
        cache_creation_input_tokens: 10,
        output_tokens: 5000,
      },
      expected: 140,
    },
  ])(
    'reports current $label input without accumulating requests or output tokens',
    async ({ usage, expected }) => {
      let calls = 0;
      const model: ScriptedModel & ModelAdapter = new ScriptedModel(async () =>
        streamEvents([
          { type: 'text_delta', text: 'OK' },
          {
            type: 'message_stop',
            stopReason: 'stop',
            usage: calls++ === 0 ? usage : { prompt_tokens: 50, completion_tokens: 9000 },
          },
        ]),
      );
      await withSession([], model, async (session) => {
        const first = (await collect(session.send('first'))).filter(
          (event) => event.type === 'context_usage',
        );
        expect(first).toHaveLength(2);
        expect(first[1]).toMatchObject({
          providerInputTokens: expected,
          inputTokensEstimate: first[0]?.inputTokensEstimate,
          modelRequestId: expect.any(String),
          measuredAt: expect.any(Number),
        });
        const second = (await collect(session.send('second'))).filter(
          (event) => event.type === 'context_usage',
        );
        expect(second[0]?.providerInputTokens).toBeUndefined();
        expect(second.at(-1)?.providerInputTokens).toBe(50);
      });
    },
  );
});
