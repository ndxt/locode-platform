import test from 'node:test';
import assert from 'node:assert/strict';
import { createPiAgentRuntime } from '../src/index.ts';
import { verifyActualSchemaIssueMetrics } from '../../../vendor/claude-lib/test/tool-input-count-scenario.ts';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from '../../../vendor/claude-lib/test/browserHarness.ts';

test('Pi keeps the real issue totals through child metrics, safe trace and tool errors', () =>
  verifyActualSchemaIssueMetrics((options) => createPiAgentRuntime(options)));

test('Pi exposes every issue without ending a run after a schema rejection', async () => {
  const properties = Object.fromEntries(
    Array.from({ length: 6 }, (_, index) => [`field${index}`, { type: 'number' }]),
  );
  let calls = 0;
  let executions = 0;
  const model = new ScriptedBrowserModel(async () => {
    calls++;
    if (calls > 1)
      return browserStreamEvents([
        { type: 'text_delta', text: 'The invalid input was not executed.' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    return browserStreamEvents([
      { type: 'message_start', messageId: `count-${calls}` },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `call-${calls}`,
        name: 'Write',
        inputDelta: JSON.stringify(
          Object.fromEntries(Object.keys(properties).map((key) => [key, 'private-value'])),
        ),
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]);
  });
  const workspace = createMemoryWorkspaceAdapter();
  const runtime = await createPiAgentRuntime({
    adapters: { model, workspace, permissions: browserAutoPermission() },
    toolRegistry: {
      createTools: () => [
        {
          name: 'Write',
          description: 'Observe diagnostics.',
          inputSchema: { type: 'object', properties },
          effects: { workspace: 'none' },
          async *execute() {
            yield* [];
            executions++;
            return { content: 'must not execute' };
          },
        },
      ],
    },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('write'));
    const error = events.find((event) => event.type === 'tool_result' && event.isError);
    assert.equal(calls, 2);
    assert.equal(executions, 0);
    assert.equal(
      error?.type === 'tool_result' ? error.errorCode : undefined,
      'TOOL_INPUT_SCHEMA_INVALID',
    );
    for (const name of Object.keys(properties))
      assert.match(
        error?.type === 'tool_result' ? String(error.result) : '',
        new RegExp(`/${name} must be number`),
      );
    assert.equal(
      events.some((event) => event.type === 'runtime_error'),
      false,
    );
    assert.ok(!JSON.stringify(error).includes('private-value'));
  } finally {
    await runtime.dispose();
  }
});
