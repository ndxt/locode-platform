import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import type { AgentStreamEvent } from '../packages/core/src/protocol/events.js';
import type { ModelStreamEvent } from '../packages/core/src/adapters/types.js';
import { createToolPool } from '../packages/core/src/tools/createToolPool.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { buildSystemPrompt } from '../packages/core/src/vendor/claude-code-core/systemPrompt.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import {
  createTestContainer,
  createTempWorkspace,
  ScriptedModel,
  streamEvents,
} from './helpers.js';

const question = {
  question: 'Which unconfirmed output contract should be used?',
  header: 'Output',
  options: [
    { label: 'Engine fields (Recommended)', description: 'Return the engine result directly.' },
    { label: 'Enriched fields', description: 'Read business data to add more fields.' },
  ],
};

function call(name: string, input: unknown): ModelStreamEvent[] {
  return [
    { type: 'message_start', messageId: `message-${name}` },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: `call-${name}`,
      name,
      inputDelta: JSON.stringify(input),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ];
}

it('offers the question protocol only when the question tool is available', async () => {
  const workspace = await createTempWorkspace();
  try {
    const tools = createToolPool(createTestContainer({ cwd: workspace.cwd }));
    const input = { cwd: workspace.cwd, tools, agents: [], skills: [] };
    expect(buildSystemPrompt(input)).toContain(
      'wait for its answer before any dependent tool call',
    );
    expect(buildSystemPrompt(input)).toContain('ordinary implementation choices already delegated');
    expect(
      buildSystemPrompt({
        ...input,
        tools: tools.filter((tool) => tool.name !== 'AskUserQuestion'),
      }),
    ).not.toContain('call AskUserQuestion with concrete options');
    expect(tools.find((tool) => tool.name === 'AskUserQuestion')?.deferLoading).not.toBe(true);
  } finally {
    await workspace.cleanup();
  }
});

it.each([false, true])(
  'waits for a structured answer before the next model request and dependent write (session grant: %s)',
  async (hasSessionGrant) => {
    const workspace = await createTempWorkspace();
    const storage = createMemoryStorageAdapter();
    const sessionId = `question-${hasSessionGrant}`;
    if (hasSessionGrant) {
      await storage.writeAgentMetadata(
        `permission-grants-${sessionId}`,
        { version: 1, scopes: ['*'] },
        sessionId,
      );
    }
    const script = [
      call('TodoWrite', {
        batch: { id: 'choice', objective: 'Choose and save one output', targets: ['choice.txt'] },
      }),
      [
        { type: 'message_start', messageId: 'text-question' },
        {
          type: 'text_delta',
          text: 'Please choose engine fields or enriched fields before I write.',
        },
        { type: 'message_stop', stopReason: 'end_turn' },
      ] satisfies ModelStreamEvent[],
      call('AskUserQuestion', { questions: [question] }),
      call('Write', { file_path: 'choice.txt', content: 'engine-fields' }),
      call('TodoWrite', {
        updates: [
          {
            path: 'choice.txt',
            status: 'verify',
            checks: [{ pointer: '', equals: 'engine-fields' }],
          },
        ],
      }),
      [{ type: 'message_stop', stopReason: 'stop' }] satisfies ModelStreamEvent[],
    ];
    let index = 0;
    const model = new ScriptedModel(async () => streamEvents(script[index++] ?? []));
    const decide = vi.fn(async () => ({ behavior: 'allow' as const }));
    const verifier: RuntimeTool = {
      name: 'VerifyChoice',
      description: 'Read the saved test output.',
      inputSchema: { type: 'object' },
      effects: { workspace: 'read' },
      taskVerification: {
        supports: (path) => path === 'choice.txt',
        prepare: async () => 'engine-fields',
        read: async () => {
          const actual = await readFile(`${workspace.cwd}/choice.txt`, 'utf8').catch(
            (error: NodeJS.ErrnoException) => {
              if (error.code === 'ENOENT') return '';
              throw error;
            },
          );
          return {
            expected: 'engine-fields',
            actual,
            valid: actual === 'engine-fields',
            details: [],
          };
        },
      },
      // eslint-disable-next-line require-yield
      async *execute() {
        return { content: 'Verification is requested through TodoWrite.' };
      },
    };
    const runtime = new ClaudeCodeRuntime({
      adapters: {
        model,
        storage,
        workspace: createNodeWorkspaceAdapter(workspace.cwd),
        permissions: { decide },
      },
      toolRegistry: { createTools: (context) => [...createToolPool(context), verifier] },
      maxTurns: 8,
    });
    try {
      const session = await runtime.createSession({ cwd: workspace.cwd, sessionId, resume: true });
      const stream = session
        .send('Complete the output. The unresolved output contract needs my decision.')
        [Symbol.asyncIterator]();
      const events: AgentStreamEvent[] = [];
      let request: Extract<AgentStreamEvent, { type: 'permission_request' }> | undefined;
      while (!request) {
        const next = await stream.next();
        if (next.done)
          throw new Error(`Question request was not emitted: ${JSON.stringify(events)}`);
        events.push(next.value);
        if (next.value.type === 'permission_request' && next.value.toolName === 'AskUserQuestion')
          request = next.value;
      }
      expect(model.requests).toHaveLength(3);
      expect(model.requests[0]!.tools.some((tool) => tool.name === 'AskUserQuestion')).toBe(true);
      const continuation = model.requests[2]!.messages.find(
        (message) => message.metadata?.runtime === 'batch_continuation',
      );
      expect(continuation?.content).toContain('wait for its answer before dependent work');
      expect(continuation?.content).toContain('ordinary decisions already delegated');
      expect(continuation?.content).toContain(
        'text-only request to choose does not create an interactive question',
      );
      await expect(readFile(`${workspace.cwd}/choice.txt`, 'utf8')).rejects.toMatchObject({
        code: 'ENOENT',
      });
      const pending = stream.next();
      let advanced = false;
      void pending.then(() => {
        advanced = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 25));
      expect(advanced).toBe(false);
      expect(model.requests).toHaveLength(3);
      expect(decide).not.toHaveBeenCalled();
      await expect(readFile(`${workspace.cwd}/choice.txt`, 'utf8')).rejects.toMatchObject({
        code: 'ENOENT',
      });

      await session.resolvePermission(request.requestId, {
        behavior: 'allow',
        updatedInput: {
          ...(request.input as object),
          answers: { [question.question]: question.options[0]!.label },
        },
      });
      const resolved = await pending;
      expect(resolved.value).toMatchObject({
        type: 'permission_resolved',
        requestId: request.requestId,
      });
      while (true) {
        const next = await stream.next();
        if (next.done) break;
        events.push(next.value);
      }
      expect(model.requests).toHaveLength(6);
      expect(
        model.requests[3]!.messages.some(
          (message) =>
            message.role === 'tool' && message.content.includes(question.options[0]!.label),
        ),
      ).toBe(true);
      expect(await readFile(`${workspace.cwd}/choice.txt`, 'utf8')).toBe('engine-fields');
      expect(
        events.some(
          (event) => event.type === 'tool_result' && event.toolName === 'Write' && !event.isError,
        ),
      ).toBe(true);
      expect(events.findLast((event) => event.type === 'result')).toMatchObject({
        stopReason: 'task_verified',
        isError: false,
      });
    } finally {
      await runtime.dispose();
      await workspace.cleanup();
    }
  },
);
