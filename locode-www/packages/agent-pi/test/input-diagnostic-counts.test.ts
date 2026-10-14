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

test('Pi keeps the real issue totals through child metrics, safe trace and recovery metadata', () =>
  verifyActualSchemaIssueMetrics((options) => createPiAgentRuntime(options)));

test('Pi exposes bounded issue diagnostics with real totals in the final public runtime error', async () => {
  const properties = Object.fromEntries(
    Array.from({ length: 6 }, (_, index) => [`field${index}`, { type: 'number' }]),
  );
  let calls = 0;
  let executions = 0;
  const model = new ScriptedBrowserModel(async () => {
    calls++;
    return browserStreamEvents([
      { type: 'message_start', messageId: `count-${calls}` },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `call-${calls}`,
        name: 'StructuredWrite',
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
          name: 'StructuredWrite',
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
    const error = events.find((event) => event.type === 'runtime_error') as any;
    assert.equal(calls, 2);
    assert.equal(executions, 0);
    assert.equal(error.code, 'TOOL_INPUT_RECOVERY_EXHAUSTED');
    assert.equal(error.error.details.issueCount, 6);
    assert.equal(error.error.details.issuesTruncated, true);
    assert.equal(error.error.details.issues.length, 4);
    assert.ok(!JSON.stringify(error).includes('private-value'));
  } finally {
    await runtime.dispose();
  }
});
