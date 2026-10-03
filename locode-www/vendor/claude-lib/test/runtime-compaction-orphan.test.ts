import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ModelAdapter } from '../packages/core/src/adapters/types.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import type { RuntimeMessage } from '../packages/core/src/protocol/events.js';
import { createClaudeCodeAgentRuntime } from '../packages/core/src/runtime/createRuntime.js';
import type { AgentSession } from '../packages/core/src/runtime/types.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import {
  autoPermission,
  collect,
  createTempWorkspace,
  ScriptedModel,
  streamEvents,
} from './helpers.js';

const oldPending: RuntimeMessage[] = [
  {
    id: 'interrupted-edit',
    role: 'assistant',
    content: 'The write has no final receipt; read back before deciding its outcome.',
    toolCalls: [
      { id: 'old-read', name: 'Read', input: { file_path: 'draft.txt' } },
      {
        id: 'old-edit',
        name: 'Edit',
        input: { file_path: 'draft.txt', old_string: 'original', new_string: 'unapproved' },
      },
    ],
  },
  {
    id: 'interrupted-partial-receipt',
    role: 'tool',
    name: 'Read',
    toolCallId: 'old-read',
    content: 'original',
    metadata: { data: { version: 'old-version' } },
  },
];

const skill: RuntimeMessage = {
  id: 'active-skill',
  role: 'user',
  content: 'Preserve frozen intent, source bindings, and unknown write outcomes.',
  metadata: { runtime: 'skill', skill: 'save-and-read-back', isMeta: true },
};

const completed: RuntimeMessage[] = [
  { id: 'later-task', role: 'user', content: 'Inspect the later file independently.' },
  {
    id: 'completed-calls',
    role: 'assistant',
    content: '',
    toolCalls: [
      { id: 'large-read-1', name: 'Read', input: { file_path: 'large-one.txt' } },
      { id: 'large-read-2', name: 'Read', input: { file_path: 'large-two.txt' } },
    ],
  },
  {
    id: 'large-result-2',
    role: 'tool',
    name: 'Read',
    toolCallId: 'large-read-2',
    content: 'later complete read two '.repeat(15_000),
  },
  {
    id: 'large-result-1',
    role: 'tool',
    name: 'Read',
    toolCallId: 'large-read-1',
    content: 'later complete read one '.repeat(15_000),
  },
];

const goal: RuntimeMessage = {
  id: 'current-goal',
  role: 'user',
  content: 'Continue the current task while retaining its source and saved ledger.',
};

const freshPending: RuntimeMessage[] = [
  {
    id: 'fresh-pending',
    role: 'assistant',
    content: 'Two current reads remain in progress.',
    toolCalls: [
      { id: 'fresh-read-1', name: 'Read', input: { file_path: 'fresh-one.txt' } },
      { id: 'fresh-read-2', name: 'Read', input: { file_path: 'fresh-two.txt' } },
    ],
  },
  {
    id: 'fresh-partial-result',
    role: 'tool',
    name: 'Read',
    toolCallId: 'fresh-read-1',
    content: 'The current partial receipt must remain intact.',
  },
];

async function withSession(
  messages: RuntimeMessage[],
  failSummary: boolean,
  run: (input: { session: AgentSession; model: ScriptedModel; cwd: string }) => Promise<void>,
) {
  const workspace = await createTempWorkspace({ 'draft.txt': 'original' });
  const storage = createMemoryStorageAdapter();
  const model: ScriptedModel & ModelAdapter = new ScriptedModel(async (request) =>
    streamEvents(
      request.metadata?.querySource === 'compact_summary'
        ? failSummary
          ? [{ type: 'error', error: new Error('Summary unavailable') }]
          : [
              {
                type: 'text_delta',
                text: 'Later reads completed. The interrupted earlier write remains unknown; preserve source and frozen intent.',
              },
              { type: 'message_stop', stopReason: 'stop' },
            ]
        : [
            { type: 'text_delta', text: 'Ready to continue.' },
            { type: 'message_stop', stopReason: 'stop' },
          ],
    ),
  );
  model.countTokens = async ({ text }) => Math.ceil(text.length / 4);
  await storage.writeTranscript?.('historical-orphan', structuredClone(messages), {
    cwd: workspace.cwd,
  });
  const runtime = await createClaudeCodeAgentRuntime({
    context: { maxInputTokens: 100_000, compactAt: 80_000, mode: 'compact' },
    adapters: {
      model,
      workspace: createNodeWorkspaceAdapter(workspace.cwd),
      permissions: autoPermission(),
      storage,
    },
  });
  const session = await runtime.createSession({
    sessionId: 'historical-orphan',
    cwd: workspace.cwd,
    resume: true,
  });
  try {
    await run({ session, model, cwd: workspace.cwd });
  } finally {
    await session.dispose();
    await runtime.dispose();
    await workspace.cleanup();
  }
}

describe('compaction after an interrupted historical tool group', () => {
  it.each([false, true])(
    'compacts later completed groups and preserves both unfinished groups (summary failure=%s)',
    async (failSummary) => {
      const original = [...oldPending, skill, ...completed, goal, ...freshPending];
      const before = structuredClone(original);
      await withSession(original, failSummary, async ({ session }) => {
        const boundary = await session.compact({ targetInputTokens: 60_000 });
        expect(boundary).toMatchObject({ metadata: { compacted: true, outcome: 'compacted' } });
        const metadata = boundary.type === 'compact_boundary' ? boundary.metadata : undefined;
        expect(metadata?.inputTokensAfter).toBeLessThanOrEqual(60_000);
        expect(metadata?.summarizedMessages).toBeGreaterThanOrEqual(completed.length);
        const after = await session.getMessages();
        for (const protectedMessage of [...oldPending, skill, goal, ...freshPending]) {
          expect(after.find((message) => message.id === protectedMessage.id)).toEqual(
            protectedMessage,
          );
        }
        for (const message of completed) {
          expect(after.some((retained) => retained.id === message.id)).toBe(false);
        }
        expect(after.filter((message) => message.toolCallId === 'old-edit')).toEqual([]);
        expect(original).toEqual(before);
      });
    },
  );

  it('resumes within budget without repeatedly summarizing one message or replaying the old write', async () => {
    await withSession(
      [...oldPending, skill, ...completed],
      false,
      async ({ session, model, cwd }) => {
        const events = await collect(session.send(goal.content));
        const boundary = events.find((event) => event.type === 'compact_boundary');
        expect(boundary).toMatchObject({ metadata: { compacted: true, outcome: 'compacted' } });
        expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
        expect(events.some((event) => event.type === 'tool_use_start')).toBe(false);
        expect(await readFile(join(cwd, 'draft.txt'), 'utf8')).toBe('original');
        const after = await session.getMessages();
        for (const message of oldPending) {
          expect(after.find((retained) => retained.id === message.id)).toEqual(message);
        }
        expect(after.filter((message) => message.toolCallId === 'old-edit')).toEqual([]);
        const second = await collect(session.send('Continue with the same constraints.'));
        expect(second.some((event) => event.type === 'compact_boundary')).toBe(false);
        expect(second.at(-1)).toMatchObject({ type: 'result', isError: false });
        expect(
          model.requests.filter((request) => request.metadata?.querySource === 'compact_summary'),
        ).toHaveLength(1);
      },
    );
  });

  it('does not treat an unrelated tool receipt as completion or let it swallow later history', async () => {
    const unrelated: RuntimeMessage = {
      id: 'unrelated-receipt',
      role: 'tool',
      name: 'Edit',
      toolCallId: 'different-edit',
      content: 'This receipt does not prove the old write completed.',
    };
    await withSession(
      [...oldPending, unrelated, ...completed, goal],
      false,
      async ({ session }) => {
        const boundary = await session.compact({ targetInputTokens: 60_000 });
        expect(boundary).toMatchObject({ metadata: { compacted: true } });
        const metadata = boundary.type === 'compact_boundary' ? boundary.metadata : undefined;
        expect(metadata?.inputTokensAfter).toBeLessThanOrEqual(60_000);
        const after = await session.getMessages();
        for (const message of [...oldPending, unrelated, goal]) {
          expect(after.find((retained) => retained.id === message.id)).toEqual(message);
        }
        expect(after.filter((message) => message.toolCallId === 'old-edit')).toEqual([]);
      },
    );
  });
});
