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

/** Real engine dispatch: identical read arguments may observe a newly written workspace. */
export async function verifyFailedReadAfterMutation(
  createRuntime: (options: CreateRuntimeOptions) => AgentRuntime | Promise<AgentRuntime>,
): Promise<void> {
  for (const readName of ['Read', 'Validate']) {
    for (const uncertainMutation of [false, true]) {
      const path = '/workspace/design.db.json';
      const calls = [
        readName,
        readName,
        readName,
        readName,
        'Write',
        readName,
        'UncertainWrite',
        'UncertainWrite',
        'UncertainWrite',
        'UncertainWrite',
        'Write',
        'UncertainWrite',
      ];
      const workspace = createMemoryWorkspaceAdapter({ [path]: 'invalid-v1' });
      let turn = 0;
      let reads = 0;
      let writes = 0;
      let uncertainWrites = 0;
      const model = new ScriptedBrowserModel(async () => {
        const name = calls[turn++];
        return browserStreamEvents(
          name
            ? [
                {
                  type: 'tool_use_delta',
                  index: 0,
                  toolUseId: `call-${turn}`,
                  name,
                  inputDelta: JSON.stringify(
                    name === 'Write' ? { path, content: `valid-v${turn}` } : { path },
                  ),
                },
                { type: 'message_stop', stopReason: 'tool_calls' },
              ]
            : [
                { type: 'text_delta', text: 'Done' },
                { type: 'message_stop', stopReason: 'end_turn' },
              ],
        );
      });
      const tools: RuntimeTool[] = [
        {
          name: readName,
          description: 'Read or validate current workspace content',
          inputSchema: { type: 'object' },
          effects: { workspace: 'read', external: 'read' },
          async *execute(_input, context) {
            yield* [];
            reads++;
            const actual = await context.services.workspace.readTextWithMetadata(path);
            return actual.content.startsWith('valid-')
              ? { content: actual.content }
              : { content: 'Invalid workspace structure', isError: true };
          },
        },
        {
          name: 'Write',
          description: 'Repair workspace content',
          inputSchema: { type: 'object' },
          effects: { workspace: 'write' },
          async *execute(input, context) {
            yield* [];
            writes++;
            const actual = await context.services.workspace.readTextWithMetadata(path);
            await context.services.workspace.writeTextAtomic(
              path,
              (input as { content: string }).content,
              { expectedVersion: actual.version },
            );
            return uncertainMutation
              ? { content: 'Write response lost; read back before retrying', isError: true }
              : { content: 'Saved repaired content' };
          },
        },
        {
          name: 'UncertainWrite',
          description: 'An external mutation with an unknown receipt',
          inputSchema: { type: 'object' },
          effects: { workspace: 'none', external: 'write' },
          async *execute() {
            yield* [];
            uncertainWrites++;
            return { content: 'Unknown receipt; use original readback', isError: true };
          },
        },
      ];
      const runtime = await createRuntime({
        adapters: {
          model,
          workspace,
          storage: createMemoryStorageAdapter(),
          permissions: browserAutoPermission(),
        },
        maxTurns: 16,
        toolRegistry: { createTools: () => tools },
      });
      try {
        const session = await runtime.createSession({ cwd: '/workspace' });
        const events = await collectBrowserEvents(
          session.send({
            text: 'Verify, repair, and independently read back without replaying unknown writes',
            executionPolicy: { allowedTools: tools.map((tool) => tool.name) },
          }),
        );
        const results = events.filter((event) => event.type === 'tool_result');
        assert.equal(reads, 4, `${readName}, uncertain=${uncertainMutation}`);
        assert.equal(writes, 2);
        assert.equal(uncertainWrites, 3);
        const result = (id: string) => results.find((event) => event.toolUseId === id);
        assert.equal(result('call-4')?.errorCode, 'TOOL_RETRY_BACKOFF');
        assert(result('call-6') && !result('call-6')?.isError, JSON.stringify(result('call-6')));
        assert.equal(result('call-6')?.result, 'valid-v5');
        assert.equal(result('call-10')?.errorCode, 'TOOL_RETRY_BACKOFF');
        assert.equal(result('call-12')?.errorCode, 'TOOL_RETRY_BACKOFF');
        assert.equal((await workspace.readTextWithMetadata(path)).content, 'valid-v11');
      } finally {
        await runtime.dispose();
      }
    }
  }
}
