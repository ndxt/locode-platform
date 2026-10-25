import { describe, expect, it } from 'vitest';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/runtime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

for (const engine of ['Max', 'Mini'] as const) {
  describe(`${engine} rejected input does not prescribe the next tool`, () => {
    it('uses the existing loop guard for genuinely repeated malformed calls without executing writes', async () => {
      const workspace = createMemoryWorkspaceAdapter({ 'a.txt': 'original' });
      const model = new ScriptedBrowserModel(() =>
        browserStreamEvents([
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: `bad-${model.requests.length}`,
            name: 'Write',
            inputDelta: '{"file_path":',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]),
      );
      const options = {
        maxTurns: 40,
        adapters: {
          model,
          storage: createMemoryStorageAdapter(),
          workspace,
          permissions: browserAutoPermission(),
        },
      };
      const runtime =
        engine === 'Max' ? new ClaudeCodeRuntime(options) : await createPiAgentRuntime(options);
      try {
        const session = await runtime.createSession({ cwd: '/workspace' });
        const events = await collectBrowserEvents(session.send('Inspect the file.'));
        expect(model.requests).toHaveLength(24);
        expect(events.at(-1)).toMatchObject({ type: 'result', isError: true });
        const messages = await session.getMessages();
        expect(
          messages.filter((message) => message.metadata?.runtime === 'tool_loop_diagnosis'),
        ).toHaveLength(1);
        expect(
          messages.some((message) => message.content.includes('Repeated tool failure detected.')),
        ).toBe(true);
        expect((await workspace.readTextWithMetadata('a.txt')).content).toBe('original');
      } finally {
        await runtime.dispose();
      }
    });
    it.each(['malformed', 'missing-identity'] as const)(
      'rejects %s writes and permits two independent reads on the next turn',
      async (rejection) => {
        let requests = 0;
        const workspace = createMemoryWorkspaceAdapter({ 'a.txt': 'original', 'b.txt': 'other' });
        const model = new ScriptedBrowserModel((request) => {
          requests++;
          if (requests <= 3) {
            return browserStreamEvents([
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: 'bad-write',
                ...(rejection === 'malformed' ? { name: 'Write' } : {}),
                inputDelta: '{"file_path":',
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ]);
          }
          if (requests === 4) {
            expect(request.tools.some((tool) => tool.name === 'Read')).toBe(true);
            expect(request.toolChoice).toBeUndefined();
            return browserStreamEvents([
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: 'read-a',
                name: 'Read',
                inputDelta: '{"file_path":"a.txt"}',
              },
              {
                type: 'tool_use_delta',
                index: 1,
                toolUseId: 'read-b',
                name: 'Read',
                inputDelta: '{"file_path":"b.txt"}',
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ]);
          }
          return browserStreamEvents([
            { type: 'text_delta', text: 'The two original files were inspected.' },
            { type: 'message_stop', stopReason: 'end_turn' },
          ]);
        });
        const options = {
          maxTurns: 8,
          adapters: {
            model,
            storage: createMemoryStorageAdapter(),
            workspace,
            permissions: browserAutoPermission(),
          },
        };
        const runtime =
          engine === 'Max' ? new ClaudeCodeRuntime(options) : await createPiAgentRuntime(options);
        try {
          const session = await runtime.createSession({ cwd: '/workspace' });
          const events = await collectBrowserEvents(
            session.send('Inspect both files after an invalid attempted write.'),
          );
          expect(events.some((event) => event.type === 'result' && event.isError)).toBe(false);
          expect(requests).toBe(5);
          expect((await workspace.readTextWithMetadata('a.txt')).content).toBe('original');
          const messages = await session.getMessages();
          const reads = messages
            .flatMap((message) => message.toolCalls ?? [])
            .filter((call) => call.name === 'Read');
          expect(reads).toHaveLength(2);
        } finally {
          await runtime.dispose();
        }
      },
    );
  });
}
