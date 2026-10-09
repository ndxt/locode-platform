import assert from 'node:assert/strict';
import test from 'node:test';
import type { AgentExecutionPolicy } from '@local/claude-code-agent-runtime/browser';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from '../../../vendor/claude-lib/test/browserHarness.ts';
import { createPiAgentRuntime } from '../src/index.ts';

for (const [name, executionPolicy] of Object.entries({
  completedRequests: { maxCompletedModelRequests: 15 },
  deadline: { maxRunMs: 600_000 },
  outputLimit: { stopOnOutputTokenLimit: true },
  both: { maxCompletedModelRequests: 15, maxRunMs: 600_000 },
  zero: { maxRunMs: 0 },
  null: { maxCompletedModelRequests: null },
})) {
  test(`Pi rejects unsupported ${name} budget before requesting a model and remains reusable`, async () => {
    let providerCalls = 0;
    const workspace = createMemoryWorkspaceAdapter();
    const model = new ScriptedBrowserModel(async () => {
      providerCalls++;
      return browserStreamEvents([
        { type: 'message_start', messageId: 'ordinary-answer' },
        { type: 'text_delta', text: 'ordinary send completed' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    });
    const runtime = await createPiAgentRuntime({
      adapters: { model, workspace, permissions: browserAutoPermission() },
    });
    try {
      const session = await runtime.createSession({ cwd: workspace.cwd() });
      const rejected = await collectBrowserEvents(
        session.send({
          text: 'this bounded send must not reach the provider',
          executionPolicy: executionPolicy as unknown as AgentExecutionPolicy,
        }),
      );
      assert.equal(providerCalls, 0);
      assert.equal((await session.getMessages()).length, 0);
      assert.deepEqual(
        rejected.map((event) => event.type),
        ['runtime_error', 'result'],
      );
      const error = rejected.find((event) => event.type === 'runtime_error');
      assert.equal(error?.code, 'unsupported_execution_policy');
      const failed = rejected.find((event) => event.type === 'result');
      assert.equal(failed?.isError, true);
      assert.equal(failed?.stopReason, 'unsupported_execution_policy');

      const resumed = await collectBrowserEvents(session.send('ordinary send after rejection'));
      assert.equal(providerCalls, 1);
      const result = resumed.find((event) => event.type === 'result');
      assert.equal(result?.isError, false);
      assert.equal(result?.text, 'ordinary send completed');
      assert.equal(
        (await session.getMessages()).some((message) => message.content.includes('must not reach')),
        false,
      );
    } finally {
      await runtime.dispose();
    }
  });
}

test('Pi preserves ordinary sends when optional budget values are undefined', async () => {
  let providerCalls = 0;
  const workspace = createMemoryWorkspaceAdapter();
  const model = new ScriptedBrowserModel(async () => {
    providerCalls++;
    return browserStreamEvents([
      { type: 'message_start', messageId: 'undefined-budget-answer' },
      { type: 'text_delta', text: 'ordinary send completed' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    adapters: { model, workspace, permissions: browserAutoPermission() },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(
      session.send({
        text: 'ordinary send',
        executionPolicy: { maxCompletedModelRequests: undefined, maxRunMs: undefined },
      }),
    );
    assert.equal(providerCalls, 1);
    assert.equal(
      events.some((event) => event.type === 'runtime_error'),
      false,
    );
    const result = events.find((event) => event.type === 'result');
    assert.equal(result?.isError, false);
    assert.equal(result?.text, 'ordinary send completed');
  } finally {
    await runtime.dispose();
  }
});
