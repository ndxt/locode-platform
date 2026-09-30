import assert from 'node:assert/strict';
import type { AgentRuntime, CreateRuntimeOptions } from '../packages/core/src/runtime/types.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

export async function verifyFileReadProjection(
  createRuntime: (options: CreateRuntimeOptions) => AgentRuntime | Promise<AgentRuntime>,
) {
  const body = 'EXACT_READ_SOURCE_WITH_FIELDS '.repeat(1500);
  const storage = createMemoryStorageAdapter();
  const workspace = createMemoryWorkspaceAdapter();
  let turn = 0,
    reads = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    turn++;
    if (turn === 3) {
      const results = request.messages.filter((m) => m.role === 'tool');
      assert.equal(results.length, 2);
      assert.equal(results[0]!.content, body);
      assert.equal(JSON.parse(results[1]!.content).duplicateBodyOf, 'read-1');
      assert.equal(JSON.parse(results[1]!.content).read.version, 'native-v1');
      assert.ok(!results[1]!.content.includes('EXACT_READ_SOURCE_WITH_FIELDS'));
    }
    return browserStreamEvents(
      turn <= 2
        ? [
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: `read-${turn}`,
              name: 'Read',
              inputDelta: JSON.stringify({ file_path: '/same.md' }),
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]
        : [
            { type: 'text_delta', text: 'Complete' },
            { type: 'message_stop', stopReason: 'stop' },
          ],
    );
  });
  const tool: RuntimeTool = {
    name: 'Read',
    description: 'Read saved full source',
    inputSchema: {
      type: 'object',
      properties: { file_path: { type: 'string' } },
      required: ['file_path'],
    },
    effects: { workspace: 'read' },
    async *execute() {
      yield* [];
      reads++;
      return {
        content: body,
        data: {
          filePath: '/same.md',
          startLine: 1,
          numLines: 1,
          totalLines: 1,
          version: 'native-v1',
        },
      };
    },
  };
  const runtime = await createRuntime({
    adapters: { storage, workspace, model, permissions: browserAutoPermission() },
    toolRegistry: { createTools: () => [tool] },
    maxTurns: 5,
  });
  try {
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'read-projection',
    });
    const events = await collectBrowserEvents(
      session.send('Read the same file twice, then finish'),
    );
    assert.equal(events.findLast((e) => e.type === 'result')?.isError, false);
    assert.equal(reads, 2);
    assert.equal(model.requests.length, 3);
    const transcript = await storage.readTranscript?.('read-projection');
    assert.equal(
      transcript?.filter((m) => m.role === 'tool' && m.content === body).length,
      2,
    );
  } finally {
    await runtime.dispose();
  }
}
