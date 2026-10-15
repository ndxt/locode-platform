import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MODEL_STREAM_INCOMPLETE_CODE,
  createMemoryStorageAdapter,
  createStructuredModelError,
  type AgentTraceEvent,
  type ModelAdapter,
} from '@local/claude-code-agent-runtime/browser';
import {
  browserAutoPermission,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
} from '../../../vendor/claude-lib/test/browserHarness.ts';
import { createPiAgentRuntime } from '../src/index.ts';

for (const outcome of ['aborted', 'incomplete', 'error'] as const) {
  test(`Pi ${outcome} terminal trace preserves the actual result for history restoration`, async () => {
    const traces: AgentTraceEvent[] = [];
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const model: ModelAdapter = {
      async *stream(request) {
        yield { type: 'message_start', messageId: `terminal-${outcome}` };
        if (outcome === 'aborted') {
          markStarted();
          await new Promise<void>((_resolve, reject) => {
            const abort = () => reject(new DOMException('aborted', 'AbortError'));
            if (request.signal?.aborted) abort();
            else request.signal?.addEventListener('abort', abort, { once: true });
          });
        } else if (outcome === 'incomplete') {
          yield { type: 'text_delta', text: 'Retain the partial answer.' };
          throw createStructuredModelError({
            code: MODEL_STREAM_INCOMPLETE_CODE,
            message: 'Fixture stream ended before its protocol terminal.',
            source: 'protocol',
            retryable: false,
          });
        } else {
          throw new Error('Fixture model failure.');
        }
      },
    };
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createPiAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
        trace: { emit: (event) => traces.push(event) },
      },
    });
    try {
      const session = await runtime.createSession({ cwd: workspace.cwd() });
      const traceId = `trace_terminal_${outcome}`;
      const runId = `run_terminal_${outcome}`;
      const pending = collectBrowserEvents(
        session.send({
          text: 'Fixture terminal evidence.',
          trace: { traceId, runId, rootRunId: runId, level: 'metadata' },
        }),
      );
      if (outcome === 'aborted') {
        await started;
        session.interrupt('Fixture interrupt.');
      }
      const events = await pending;
      const result = events.find((event) => event.type === 'result');
      assert.ok(result?.type === 'result');
      assert.equal(result.isError, true);
      assert.equal(result.stopReason, outcome);
      const terminal = traces.find(
        (event) =>
          event.source === 'pi-runtime' &&
          event.category === 'run' &&
          event.name === (outcome === 'error' ? 'failed' : outcome),
      );
      assert.ok(terminal);
      assert.equal(terminal.context.traceId, result.traceId);
      assert.equal(terminal.context.runId, result.runId);
      assert.equal(terminal.context.runId, runId);
      assert.equal(terminal.data?.stopReason, result.stopReason);
      assert.deepEqual(terminal.data?.errors, result.errors);
      assert.ok(result.errors?.length);
      if (outcome === 'aborted') {
        assert.deepEqual(result.errors, ['ShenBi Mini interrupted.']);
        assert.notDeepEqual(result.errors, ['Stopped by user.']);
      }
    } finally {
      await runtime.dispose();
    }
  });
}
