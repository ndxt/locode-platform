import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { createClaudeCodeAgentRuntime } from '../packages/core/src/runtime/createRuntime.js';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/index.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

afterEach(() => vi.unstubAllGlobals());

// Test-local schemas compare grouping through the same reducer and verification
// path without adding production configuration or replacing independent readback.
describe.each(['claude', 'pi'] as const)('%s metadata update batching measurement', (engine) => {
  it.each([3, 10, 30])(
    'counts real runtime work for 30 targets with a test-local limit of %i',
    async (limit) => {
      const paths = Array.from({ length: 30 }, (_, n) => `resource://fixture/${n}`);
      const network = vi.fn(async () => {
        throw new Error('No network is allowed in this fixture.');
      });
      vi.stubGlobal('fetch', network);
      const groups = Array.from({ length: Math.ceil(paths.length / limit) }, (_, n) =>
        paths.slice(n * limit, (n + 1) * limit),
      );
      const todo = createTodoWriteTool();
      const inputSchema = structuredClone(todo.inputSchema) as {
        properties: { updates: { maxItems: number } };
      };
      inputSchema.properties.updates.maxItems = limit;
      const testTodo = { ...todo, inputSchema };
      let verificationReads = 0;
      const verifier: RuntimeTool = {
        name: 'FixtureReadback',
        description: '',
        inputSchema: {},
        taskVerification: {
          targetKind: 'resource',
          supports: (path) => paths.includes(path),
          async read(path) {
            verificationReads++;
            return { expected: { path }, actual: { path }, valid: true, details: [] };
          },
        },
        async *execute() {
          return { content: 'No model-side verifier invocation is needed.' };
        },
      };
      const storage = createMemoryStorageAdapter();
      const writeMetadata = storage.writeAgentMetadata.bind(storage);
      let ledgerWrites = 0;
      storage.writeAgentMetadata = async (key, value, sessionId) => {
        if (key.startsWith('batch-progress-')) ledgerWrites++;
        return writeMetadata(key, value, sessionId);
      };
      let group = 0;
      const model = new ScriptedBrowserModel(async () => {
        const selected = groups[group++];
        if (!selected)
          return browserStreamEvents([
            { type: 'text_delta', text: 'All registered targets verified.' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        const input = {
          ...(group === 1
            ? {
                batch: {
                  id: 'all',
                  objective: 'Verify thirty independent targets',
                  targets: paths,
                },
              }
            : {}),
          updates: selected.map((path) => ({
            path,
            status: 'verify',
            checks: [{ pointer: '/path', equals: path }],
          })),
        };
        return browserStreamEvents([
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: `todo-${group}`,
            name: 'TodoWrite',
            inputDelta: JSON.stringify(input),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const workspace = createMemoryWorkspaceAdapter();
      const runtime = await (
        engine === 'claude' ? createClaudeCodeAgentRuntime : createPiAgentRuntime
      )({
        adapters: { model, storage, workspace, permissions: browserAutoPermission() },
        toolRegistry: { createTools: () => [testTodo, verifier] },
        maxTurns: 100,
      });
      const sessionId = `updates-${engine}-${limit}`;
      try {
        const session = await runtime.createSession({ sessionId, cwd: workspace.cwd() });
        const events = await collectBrowserEvents(
          session.send('Verify the thirty registered targets in one authorized send.'),
        );
        expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
          stopReason: 'task_verified',
        });
        expect(model.requests).toHaveLength(groups.length + 1);
        const saved = await storage.readAgentMetadata(`batch-progress-${sessionId}`);
        const batch = saved!.batch as { items: Array<{ status: string }> };
        expect(batch.items).toHaveLength(30);
        expect(batch.items.every((item) => item.status === 'completed')).toBe(true);
        expect(verificationReads).toBe(60);
        expect(network).not.toHaveBeenCalled();
        console.info(
          'LEDGER_UPDATES_MEASUREMENT',
          JSON.stringify({
            engine,
            limit,
            targets: paths.length,
            modelRequests: model.requests.length,
            toolCalls: groups.length,
            verificationReads,
            ledgerWrites,
            serializedModelRequestCharacters: model.requests.reduce(
              (total, request) => total + JSON.stringify(request).length,
              0,
            ),
            networkRequests: network.mock.calls.length,
          }),
        );
      } finally {
        await runtime.dispose();
      }
    },
  );
});
