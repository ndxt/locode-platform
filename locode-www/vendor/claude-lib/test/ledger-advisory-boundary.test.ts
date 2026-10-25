import { describe, expect, it } from 'vitest';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/runtime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { batchCheckpointKey } from '../packages/core/src/runtime/batchProgress.js';
import { createToolPool } from '../packages/core/src/tools/createToolPool.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

for (const engine of ['Max', 'Mini'] as const) {
  describe(`${engine} progress records are not execution gates`, () => {
    it('loads a retained malformed batch only for an explicit batch request and keeps normal work usable', async () => {
      const storage = createMemoryStorageAdapter();
      const sessionId = `retained-${engine}`;
      const key = batchCheckpointKey(sessionId);
      const original = {
        version: 1,
        batch: { id: 'history', objective: 'Original record', items: [] },
      };
      await storage.writeAgentMetadata(key, original);
      const read = storage.readAgentMetadata.bind(storage);
      let batchReads = 0;
      storage.readAgentMetadata = async (name) => {
        if (name === key) batchReads++;
        return read(name);
      };
      const workspace = createMemoryWorkspaceAdapter({ 'a.txt': 'before' });
      let requests = 0;
      const model = new ScriptedBrowserModel((request) => {
        requests++;
        const calls =
          requests === 1
            ? [
                { name: 'Read', input: { file_path: 'a.txt' } },
                {
                  name: 'TodoWrite',
                  input: { todos: [{ content: 'Optional note', status: 'in_progress' }] },
                },
              ]
            : requests === 2
              ? [{ name: 'TodoWrite', input: { list: { kind: 'targets' } } }]
              : requests === 3
                ? [{ name: 'Write', input: { file_path: 'a.txt', content: 'after' } }]
                : [];
        if (requests <= 2) expect(batchReads).toBe(0);
        if (requests === 3) {
          expect(batchReads).toBe(1);
          expect(
            request.messages.some(
              (message) =>
                message.role === 'tool' && message.content.includes('Cannot read batch progress:'),
            ),
          ).toBe(true);
        }
        return browserStreamEvents([
          ...calls.map((call, index) => ({
            type: 'tool_use_delta' as const,
            index,
            toolUseId: `call-${requests}-${index}`,
            name: call.name,
            inputDelta: JSON.stringify(call.input),
          })),
          ...(calls.length
            ? []
            : [{ type: 'text_delta' as const, text: 'The requested file is saved.' }]),
          { type: 'message_stop', stopReason: calls.length ? 'tool_calls' : 'end_turn' },
        ]);
      });
      const options = {
        maxTurns: 8,
        adapters: { model, storage, workspace, permissions: browserAutoPermission() },
      };
      const runtime =
        engine === 'Max' ? new ClaudeCodeRuntime(options) : await createPiAgentRuntime(options);
      try {
        const session = await runtime.createSession({ cwd: '/workspace', sessionId, resume: true });
        const events = await collectBrowserEvents(
          session.send('Save the requested file; progress notes are optional.'),
        );
        expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
        expect(requests).toBe(4);
        expect((await workspace.readTextWithMetadata('a.txt')).content).toBe('after');
        expect(await read(key)).toEqual(original);
      } finally {
        await runtime.dispose();
      }
    });
    it('can finish an executed task without adding ledger checks or a separate review status', async () => {
      let requests = 0;
      let executions = 0;
      let readbacks = 0;
      const model = new ScriptedBrowserModel(() => {
        requests++;
        if (requests > 3) throw new Error('A progress record forced an unnecessary model request.');
        return browserStreamEvents(
          requests === 1
            ? [
                {
                  type: 'tool_use_delta',
                  index: 0,
                  toolUseId: 'record',
                  name: 'TodoWrite',
                  inputDelta: JSON.stringify({
                    batch: {
                      id: 'current',
                      objective: 'Execute the existing API',
                      targets: ['api.json'],
                    },
                    updates: [{ path: 'api.json', status: 'in_progress' }],
                  }),
                },
                {
                  type: 'tool_use_delta',
                  index: 1,
                  toolUseId: 'discover',
                  name: 'ToolSearch',
                  inputDelta: JSON.stringify({
                    query: 'RunExistingApi',
                    names: ['RunExistingApi'],
                  }),
                },
                { type: 'message_stop', stopReason: 'tool_calls' },
              ]
            : requests === 2
              ? [
                  {
                    type: 'tool_use_delta',
                    index: 0,
                    toolUseId: 'run',
                    name: 'RunExistingApi',
                    inputDelta: '{}',
                  },
                  { type: 'message_stop', stopReason: 'tool_calls' },
                ]
              : [
                  { type: 'text_delta', text: 'The requested operation finished.' },
                  { type: 'message_stop', stopReason: 'end_turn' },
                ],
        );
      });
      const run: RuntimeTool = {
        name: 'RunExistingApi',
        description: 'Execute the prepared native fixture.',
        deferLoading: true,
        inputSchema: { type: 'object', additionalProperties: false },
        effects: { workspace: 'none', external: 'read' },
        async *execute() {
          yield* [];
          executions++;
          return { content: 'Native fixture completed.' };
        },
        taskVerification: {
          supports: (path) => path === 'api.json',
          read: async () => {
            readbacks++;
            return { expected: { id: 'api' }, actual: { id: 'api' }, valid: true, details: [] };
          },
        },
      };
      const options = {
        maxTurns: 6,
        adapters: {
          model,
          storage: createMemoryStorageAdapter(),
          workspace: createMemoryWorkspaceAdapter(),
          permissions: browserAutoPermission(),
        },
        toolRegistry: {
          createTools: (options: Parameters<typeof createToolPool>[0]) => [
            ...createToolPool(options),
            run,
          ],
        },
      };
      const runtime =
        engine === 'Max' ? new ClaudeCodeRuntime(options) : await createPiAgentRuntime(options);
      try {
        const session = await runtime.createSession({ cwd: '/workspace' });
        const events = await collectBrowserEvents(
          session.send('Execute the already prepared operation.'),
        );
        expect(requests).toBe(3);
        expect(executions).toBe(1);
        expect(readbacks).toBe(0);
        expect(events.some((event) => event.type === 'result' && event.isError)).toBe(false);
        expect(
          (await session.getMessages()).some((message) =>
            message.content.includes('Runtime completion check:'),
          ),
        ).toBe(false);
      } finally {
        await runtime.dispose();
      }
    });
  });
}
