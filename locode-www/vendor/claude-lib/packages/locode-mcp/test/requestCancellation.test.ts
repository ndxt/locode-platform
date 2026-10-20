import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeBackendClient } from '../src/client.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { workspaceCommitFailure } from '../src/workspaceCommitFailure.js';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test('an already stopped request never dispatches', async () => {
  let calls = 0;
  const owner = new AbortController();
  owner.abort(new DOMException('stopped', 'AbortError'));
  const client = new LocodeBackendClient({
    fetchImpl: async () => {
      calls++;
      return new Response();
    },
  });
  await assert.rejects(client.withRequestSignal(owner.signal).request('/test'), {
    name: 'AbortError',
  });
  assert.equal(calls, 0);
});

test('stopping one invocation aborts its actual fetch without cancelling a concurrent invocation', async () => {
  const signals: AbortSignal[] = [];
  const client = new LocodeBackendClient({
    fetchImpl: async (_url, init) => {
      signals.push(init!.signal!);
      return await new Promise<Response>((_resolve, reject) =>
        init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason), { once: true }),
      );
    },
  });
  const a = new AbortController();
  const b = new AbortController();
  const pendingA = assert.rejects(client.withRequestSignal(a.signal).request('/a'), {
    name: 'AbortError',
  });
  const pendingB = assert.rejects(client.withRequestSignal(b.signal).request('/b'), {
    name: 'AbortError',
  });
  a.abort(new DOMException('A stopped', 'AbortError'));
  await pendingA;
  assert.equal(signals[0]!.aborted, true);
  assert.equal(signals[1]!.aborted, false);
  b.abort(new DOMException('B stopped', 'AbortError'));
  await pendingB;
});

test('the deadline includes a response body that never finishes', async () => {
  let transportSignal!: AbortSignal;
  const client = new LocodeBackendClient({
    requestTimeoutMs: 20,
    fetchImpl: async (_url, init) => {
      transportSignal = init!.signal!;
      return { ok: true, status: 200, text: () => new Promise<string>(() => {}) } as Response;
    },
  });
  await assert.rejects(client.request('/body'), { name: 'TimeoutError' });
  assert.equal(transportSignal.aborted, true);
});

test('cancelled application-context reads are not shared with another invocation', async () => {
  let calls = 0;
  const service = new LocodeArtifactService({
    applicationId: 'app',
    requestTimeoutMs: 250,
    fetchImpl: async (_url, init) => {
      calls++;
      return await new Promise<Response>((_resolve, reject) =>
        init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason), { once: true }),
      );
    },
  });
  const a = new AbortController();
  const b = new AbortController();
  const pendingA = assert.rejects(
    service.withRequestSignal(a.signal).getContext(),
    (error) => error === a.signal.reason,
  );
  const pendingB = assert.rejects(
    service.withRequestSignal(b.signal).getContext(),
    (error) => error === b.signal.reason,
  );
  await tick();
  a.abort(new DOMException('A stopped', 'AbortError'));
  await pendingA;
  assert.equal(b.signal.aborted, false);
  b.abort(new DOMException('B stopped', 'AbortError'));
  await pendingB;
  assert.equal(calls, 4, 'each invocation owns its application and module reads');
});

test('a synchronous host abort and rejected fetch are both handled', async () => {
  const owner = new AbortController();
  const reason = new DOMException('host stopped', 'AbortError');
  const unhandled: unknown[] = [];
  const onUnhandled = (error: unknown) => unhandled.push(error);
  process.on('unhandledRejection', onUnhandled);
  try {
    const client = new LocodeBackendClient({
      fetchImpl: async () => {
        owner.abort(reason);
        throw reason;
      },
    });
    await assert.rejects(
      client.withRequestSignal(owner.signal).request('/host'),
      (error) => error === reason,
    );
    await tick();
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('runtime host cancellation reaches ordinary native subservice reads', async () => {
  const owner = new AbortController();
  let transportSignal!: AbortSignal;
  const service = new LocodeArtifactService({
    applicationId: 'app',
    fetchImpl: async (_url, init) => {
      transportSignal = init!.signal!;
      return await new Promise<Response>((_resolve, reject) =>
        transportSignal.addEventListener('abort', () => reject(transportSignal.reason), {
          once: true,
        }),
      );
    },
  });
  const result = executeLocodeArtifactTool(
    service,
    'mcp__locode_flow__list_instances',
    {},
    undefined,
    { sessionId: 'session', signal: owner.signal },
  );
  await tick();
  owner.abort(new DOMException('stopped', 'AbortError'));
  await assert.rejects(result, { name: 'AbortError' });
  assert.equal(transportSignal.aborted, true);
});

test('write transport aborts and deadlines retain unknown outcomes and original receipt identity', async () => {
  for (const name of ['AbortError', 'TimeoutError']) {
    let posts = 0;
    const client = new LocodeBackendClient({
      requestTimeoutMs: 20,
      fetchImpl: async () => {
        posts++;
        return await new Promise<Response>(() => {});
      },
    });
    const owner = new AbortController();
    const request = client.withRequestSignal(owner.signal).request('/workspace/commit', {
      method: 'POST',
      body: { operationId: 'original-operation' },
    });
    if (name === 'AbortError') owner.abort(new DOMException('stopped', 'AbortError'));
    const failure = await request.catch((error: unknown) => error);
    assert.equal((failure as Error).name, name);
    const diagnostic = workspaceCommitFailure(failure, 'original-stage', 'app', {
      operationId: 'original-operation',
      transactionId: 'original-transaction',
      baseRevision: '5',
      operations: [],
    }).diagnostic;
    assert.equal(diagnostic.outcome, 'unknown');
    assert.equal(diagnostic.recovery, 'read-before-retry');
    assert.equal(diagnostic.operationId, 'original-operation');
    assert.equal(diagnostic.stageId, 'original-stage');
    assert.equal(posts, 1);
  }
});
