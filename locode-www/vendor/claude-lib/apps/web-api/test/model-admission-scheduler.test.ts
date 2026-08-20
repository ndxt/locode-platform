import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ModelAdmissionScheduler,
  resolveModelAdmissionEnvironment,
  type ModelAdmissionRequest,
  type ModelSchedulerStatusEvent,
} from '../src/modelAdmissionScheduler.js';

const remotePool = {
  provider: 'openai',
  baseURL: 'https://api.example.test/v1?token=must-not-leak',
  credential: 'secret-api-key',
  organization: 'org-a',
  modelFamily: 'gpt-4.1-mini-2026-08-01',
} as const;

test('remote pools start at two while local pools serialize requests', async () => {
  const scheduler = new ModelAdmissionScheduler();
  const remoteA = await scheduler.acquire(request('remote-a', remotePool));
  const remoteB = await scheduler.acquire(request('remote-b', remotePool));
  assert.equal(remoteA.limit, 2);
  assert.equal(remoteB.active, 2);

  const thirdController = new AbortController();
  let thirdResolved = false;
  const third = scheduler
    .acquire(
      request('remote-c', remotePool, {
        signal: thirdController.signal,
      }),
    )
    .then((lease) => {
      thirdResolved = true;
      return lease;
    });
  await Promise.resolve();
  assert.equal(thirdResolved, false);
  remoteA.release({ success: true, status: 200 });
  const remoteC = await third;
  assert.equal(remoteC.active, 2);
  remoteB.release({ success: true, status: 200 });
  remoteC.release({ success: true, status: 200 });

  const localPool = { ...remotePool, baseURL: 'http://127.0.0.1:11434/v1' };
  const localA = await scheduler.acquire(request('local-a', localPool));
  let localBResolved = false;
  const localBPromise = scheduler.acquire(request('local-b', localPool)).then((lease) => {
    localBResolved = true;
    return lease;
  });
  await Promise.resolve();
  assert.equal(localA.endpointKind, 'local');
  assert.equal(localA.limit, 1);
  assert.equal(localBResolved, false);
  localA.release({ success: true, status: 200 });
  const localB = await localBPromise;
  localB.release({ success: true, status: 200 });
});

test('foreground work wins the next shared slot and roots rotate fairly', async () => {
  const scheduler = new ModelAdmissionScheduler({
    remoteInitialConcurrency: 2,
    remoteMaxConcurrency: 2,
  });
  const activeA = await scheduler.acquire(request('active-a', remotePool, { rootRunId: 'root-a' }));
  const activeB = await scheduler.acquire(request('active-b', remotePool, { rootRunId: 'root-b' }));
  const order: string[] = [];
  const background = scheduler
    .acquire(
      request('background', remotePool, {
        rootRunId: 'root-worker',
        priority: 'background',
      }),
    )
    .then((lease) => {
      order.push('background');
      return lease;
    });
  const foreground = scheduler
    .acquire(
      request('foreground', remotePool, {
        rootRunId: 'root-main',
      }),
    )
    .then((lease) => {
      order.push('foreground');
      return lease;
    });
  activeA.release({ success: true, status: 200 });
  const foregroundLease = await foreground;
  assert.deepEqual(order, ['foreground']);
  activeB.release({ success: true, status: 200 });
  const backgroundLease = await background;
  foregroundLease.release({ success: true, status: 200 });
  backgroundLease.release({ success: true, status: 200 });

  const fairScheduler = new ModelAdmissionScheduler({
    remoteInitialConcurrency: 1,
    remoteMaxConcurrency: 1,
  });
  const seed = await fairScheduler.acquire(request('seed', remotePool, { rootRunId: 'root-seed' }));
  const fairOrder: string[] = [];
  const rootA1 = fairScheduler
    .acquire(
      request('root-a-1', remotePool, {
        rootRunId: 'root-a',
      }),
    )
    .then((lease) => {
      fairOrder.push('a1');
      return lease;
    });
  const rootA2 = fairScheduler
    .acquire(
      request('root-a-2', remotePool, {
        rootRunId: 'root-a',
      }),
    )
    .then((lease) => {
      fairOrder.push('a2');
      return lease;
    });
  const rootB = fairScheduler
    .acquire(
      request('root-b', remotePool, {
        rootRunId: 'root-b',
      }),
    )
    .then((lease) => {
      fairOrder.push('b');
      return lease;
    });
  seed.release({ success: true, status: 200 });
  const leaseA1 = await rootA1;
  leaseA1.release({ success: true, status: 200 });
  const leaseB = await rootB;
  assert.deepEqual(fairOrder, ['a1', 'b']);
  leaseB.release({ success: true, status: 200 });
  const leaseA2 = await rootA2;
  leaseA2.release({ success: true, status: 200 });
});

test('foreground weighting still gives background work one turn after a burst of four', async () => {
  const scheduler = new ModelAdmissionScheduler({
    remoteInitialConcurrency: 1,
    remoteMaxConcurrency: 1,
  });
  const seed = await scheduler.acquire(
    request('weighted-seed', remotePool, { priority: 'background' }),
  );
  const order: string[] = [];
  const foreground = Array.from({ length: 5 }, (_, index) =>
    scheduler
      .acquire(
        request(`weighted-foreground-${index}`, remotePool, {
          rootRunId: `root-foreground-${index}`,
        }),
      )
      .then((lease) => {
        order.push(`foreground-${index}`);
        return lease;
      }),
  );
  const background = scheduler
    .acquire(
      request('weighted-background', remotePool, {
        rootRunId: 'root-background',
        priority: 'background',
      }),
    )
    .then((lease) => {
      order.push('background');
      return lease;
    });

  seed.release({ success: true, status: 200 });
  for (let index = 0; index < 4; index += 1) {
    const lease = await foreground[index]!;
    lease.release({ success: true, status: 200 });
  }
  const backgroundLease = await background;
  assert.deepEqual(order, [
    'foreground-0',
    'foreground-1',
    'foreground-2',
    'foreground-3',
    'background',
  ]);
  backgroundLease.release({ success: true, status: 200 });
  const lastForeground = await foreground[4]!;
  lastForeground.release({ success: true, status: 200 });
});

test('queue overflow and queued cancellation use stable errors', async () => {
  const scheduler = new ModelAdmissionScheduler({
    endpointKind: 'local',
    queueLimit: 1,
  });
  const active = await scheduler.acquire(request('active', remotePool));
  const queuedController = new AbortController();
  const queued = scheduler.acquire(
    request('queued', remotePool, {
      signal: queuedController.signal,
    }),
  );
  await assert.rejects(
    scheduler.acquire(request('overflow', remotePool)),
    (error: Error & { code?: string }) => error.code === 'AGENT_MODEL_QUEUE_FULL',
  );
  const idlePoolLease = await scheduler.acquire(
    request('idle-pool', { ...remotePool, modelFamily: 'different-model-family' }),
  );
  idlePoolLease.release({ success: true, status: 200 });
  queuedController.abort();
  await assert.rejects(
    queued,
    (error: Error & { code?: string }) => error.code === 'AGENT_CANCELED',
  );
  active.release({ success: true, status: 200 });
});

test('Retry-After drives shared cooldown, AIMD, jitter, and root budgets', async () => {
  let now = Date.parse('2026-08-11T00:00:00.000Z');
  const sleeps: number[] = [];
  const scheduler = new ModelAdmissionScheduler({
    remoteInitialConcurrency: 4,
    remoteMaxConcurrency: 4,
    rootRetryLimit: 2,
    rootRetryWaitLimitMs: 5_000,
    now: () => now,
    random: () => 0.75,
    sleep: async (delayMs) => {
      sleeps.push(delayMs);
      now += delayMs;
    },
  });
  const lease = await scheduler.acquire(request('limited', remotePool));
  const headers = new Headers({
    'retry-after': '2',
    'x-ratelimit-remaining-requests': '0',
  });
  lease.release({ success: false, status: 429, headers });
  assert.equal(scheduler.snapshot()[0]?.limit, 2);

  const first = await scheduler.waitForRetry({
    ...request('limited', remotePool),
    status: 429,
    headers,
    baseDelayMs: 500,
    maxDelayMs: 8_000,
  });
  assert.equal(first.delayMs, 2_000);
  assert.equal(first.retryAfterMs, 2_000);
  assert.equal(first.dimension, 'requests');
  assert.deepEqual(sleeps, [2_000]);
  assert.equal(scheduler.snapshot()[0]?.limit, 2);

  for (let index = 0; index < 8; index += 1) {
    const success = await scheduler.acquire(
      request(`recovery-${index}`, remotePool, {
        rootRunId: `root-recovery-${index}`,
      }),
    );
    success.release({ success: true, status: 200 });
  }
  assert.equal(scheduler.snapshot()[0]?.limit, 3);

  await scheduler.waitForRetry({
    ...request('limited-2', remotePool, { rootRunId: 'root-limited' }),
    status: 500,
    baseDelayMs: 0,
    maxDelayMs: 0,
  });
  await assert.rejects(
    scheduler.waitForRetry({
      ...request('limited-3', remotePool, { rootRunId: 'root-limited' }),
      status: 500,
      baseDelayMs: 0,
      maxDelayMs: 0,
    }),
    (error: Error & { code?: string }) => error.code === 'AGENT_RATE_LIMIT_BUDGET_EXHAUSTED',
  );
});

test('pool identifiers never contain credentials, query strings, or raw endpoints', async () => {
  const scheduler = new ModelAdmissionScheduler();
  const lease = await scheduler.acquire(request('safe-pool', remotePool));
  assert.match(lease.poolId, /^model_pool_[a-f0-9]{24}$/);
  assert.equal(lease.poolId.includes('secret-api-key'), false);
  assert.equal(lease.poolId.includes('token'), false);
  assert.equal(lease.poolId.includes('example'), false);
  lease.release({ success: true, status: 200 });
  const differentQuery = await scheduler.acquire(
    request('safe-pool-query', {
      ...remotePool,
      baseURL: 'https://api.example.test/v1?token=different-secret',
    }),
  );
  assert.notEqual(differentQuery.poolId, lease.poolId);
  differentQuery.release({ success: true, status: 200 });
});

test('HTTP-date and Anthropic reset headers are parsed and retry waits are abortable', async () => {
  const now = Date.parse('2026-08-11T00:00:00.000Z');
  const sleeps: number[] = [];
  const scheduler = new ModelAdmissionScheduler({
    now: () => now,
    random: () => 0,
    sleep: async (delayMs) => {
      sleeps.push(delayMs);
    },
  });
  const httpDate = await scheduler.waitForRetry({
    ...request('http-date', remotePool, { rootRunId: 'root-http-date' }),
    status: 429,
    headers: new Headers({
      'retry-after': new Date(now + 5_000).toUTCString(),
    }),
    baseDelayMs: 500,
    maxDelayMs: 8_000,
  });
  const anthropicReset = await scheduler.waitForRetry({
    ...request('anthropic-reset', remotePool, { rootRunId: 'root-anthropic-reset' }),
    status: 429,
    headers: new Headers({
      'anthropic-ratelimit-tokens-reset': new Date(now + 7_000).toISOString(),
      'anthropic-ratelimit-tokens-remaining': '0',
    }),
    baseDelayMs: 500,
    maxDelayMs: 8_000,
  });
  const compoundReset = await scheduler.waitForRetry({
    ...request('compound-reset', remotePool, { rootRunId: 'root-compound-reset' }),
    status: 429,
    headers: new Headers({
      'x-ratelimit-reset-tokens': '1m2s',
      'x-ratelimit-remaining-tokens': '0',
    }),
    baseDelayMs: 500,
    maxDelayMs: 8_000,
  });
  assert.equal(httpDate.delayMs, 5_000);
  assert.equal(anthropicReset.delayMs, 7_000);
  assert.equal(anthropicReset.dimension, 'tokens');
  assert.equal(compoundReset.delayMs, 62_000);
  assert.deepEqual(sleeps, [5_000, 7_000, 62_000]);

  const aborting = new ModelAdmissionScheduler();
  const controller = new AbortController();
  const wait = aborting.waitForRetry({
    ...request('abort-retry', remotePool, {
      rootRunId: 'root-abort-retry',
      signal: controller.signal,
    }),
    status: 429,
    headers: new Headers({ 'retry-after': '30' }),
    baseDelayMs: 500,
    maxDelayMs: 8_000,
  });
  controller.abort();
  await assert.rejects(wait, (error: Error & { code?: string }) => error.code === 'AGENT_CANCELED');
});

test('environment values preserve hard retry, remote, and local safety caps', async () => {
  const defaults = resolveModelAdmissionEnvironment({});
  assert.equal(defaults.maxRetries, 2);
  const configured = resolveModelAdmissionEnvironment({
    AGENT_MODEL_ENDPOINT_KIND: 'local',
    AGENT_MODEL_LOCAL_MAX_CONCURRENCY: '9',
    AGENT_MODEL_REMOTE_MAX_CONCURRENCY: '9',
    AGENT_MODEL_QUEUE_LIMIT: '12',
    AGENT_MODEL_MAX_RETRIES: '9',
  });
  assert.equal(configured.maxRetries, 2);
  const localLease = await configured.scheduler.acquire(request('clamped-local', remotePool));
  assert.equal(localLease.limit, 1);
  localLease.release({ success: true, status: 200 });

  const remote = resolveModelAdmissionEnvironment({
    AGENT_MODEL_ENDPOINT_KIND: 'remote',
    AGENT_MODEL_REMOTE_MAX_CONCURRENCY: '9',
  });
  const remoteLease = await remote.scheduler.acquire(request('clamped-remote', remotePool));
  assert.equal(remote.scheduler.snapshot()[0]?.maxLimit, 4);
  remoteLease.release({ success: true, status: 200 });
});

test('subscribers receive sanitized live queue and rate-limit status frames', async () => {
  const now = Date.parse('2026-08-11T00:00:00.000Z');
  const scheduler = new ModelAdmissionScheduler({
    now: () => now,
    random: () => 0,
    sleep: async () => undefined,
  });
  const events: ModelSchedulerStatusEvent[] = [];
  const unsubscribe = scheduler.subscribe('status-request', (event) => events.push(event));
  const lease = await scheduler.acquire(request('status-request', remotePool));
  lease.release({ success: false, status: 429, headers: new Headers({ 'retry-after': '2' }) });
  await scheduler.waitForRetry({
    ...request('status-request', remotePool, { attempt: 1 }),
    status: 429,
    headers: new Headers({
      'retry-after': '2',
      'x-ratelimit-remaining-tokens': '0',
    }),
    baseDelayMs: 500,
    maxDelayMs: 8_000,
  });
  unsubscribe();

  assert.deepEqual(
    events.map(({ phase, state, attempt }) => ({ phase, state, attempt })),
    [
      { phase: 'queued', state: 'queued', attempt: 0 },
      { phase: 'admitted', state: 'running', attempt: 0 },
      { phase: 'released', state: 'running', attempt: 0 },
      { phase: 'waiting_rate_limit', state: 'waiting_rate_limit', attempt: 1 },
      { phase: 'resumed', state: 'queued', attempt: 1 },
    ],
  );
  assert.equal(events[3]?.retryAt, '2026-08-11T00:00:02.000Z');
  assert.equal(events[3]?.limitingDimension, 'tokens');
  assert.match(events[0]?.poolId ?? '', /^model_pool_[a-f0-9]{24}$/);
  assert.equal(JSON.stringify(events).includes('secret-api-key'), false);
  assert.equal(JSON.stringify(events).includes('must-not-leak'), false);
});

test('already queued requests receive the shared pool cooldown countdown', async () => {
  const now = Date.parse('2026-08-11T00:00:00.000Z');
  const scheduler = new ModelAdmissionScheduler({
    remoteInitialConcurrency: 1,
    remoteMaxConcurrency: 1,
    now: () => now,
  });
  const active = await scheduler.acquire(request('cooldown-active', remotePool));
  const controller = new AbortController();
  const events: ModelSchedulerStatusEvent[] = [];
  scheduler.subscribe('cooldown-queued', (event) => events.push(event));
  const queued = scheduler.acquire(
    request('cooldown-queued', remotePool, { signal: controller.signal }),
  );
  await Promise.resolve();
  active.release({
    success: false,
    status: 429,
    headers: new Headers({
      'retry-after': '2',
      'x-ratelimit-remaining-requests': '0',
    }),
  });

  assert.deepEqual(
    events.map((event) => event.phase),
    ['queued', 'waiting_rate_limit'],
  );
  assert.equal(events[1]?.retryAt, '2026-08-11T00:00:02.000Z');
  assert.equal(events[1]?.limitingDimension, 'requests');
  controller.abort();
  await assert.rejects(
    queued,
    (error: Error & { code?: string }) => error.code === 'AGENT_CANCELED',
  );
});

test('overload without provider reset headers still applies a shared cooldown', async () => {
  const now = Date.parse('2026-08-11T00:00:00.000Z');
  const scheduler = new ModelAdmissionScheduler({
    remoteInitialConcurrency: 2,
    remoteMaxConcurrency: 4,
    now: () => now,
    random: () => 0,
  });
  const active = await scheduler.acquire(request('headerless-overload', remotePool));
  active.release({ success: false, status: 429, headers: new Headers() });

  const [pool] = scheduler.snapshot();
  assert.equal(pool?.limit, 1);
  assert.equal(pool?.cooldownUntil, now + 500);
});

test('generic transport backoff is not mislabeled as provider rate limiting', async () => {
  const scheduler = new ModelAdmissionScheduler({ random: () => 0, sleep: async () => undefined });
  const events: ModelSchedulerStatusEvent[] = [];
  scheduler.subscribe('network-retry', (event) => events.push(event));
  await scheduler.waitForRetry({
    ...request('network-retry', remotePool, { rootRunId: 'root-network-retry' }),
    status: 500,
    baseDelayMs: 500,
    maxDelayMs: 8_000,
  });

  assert.deepEqual(
    events.map(({ phase, state }) => ({ phase, state })),
    [
      { phase: 'retrying', state: 'queued' },
      { phase: 'resumed', state: 'queued' },
    ],
  );
});

function request(
  requestId: string,
  pool = remotePool,
  overrides: Partial<ModelAdmissionRequest> = {},
): ModelAdmissionRequest {
  return {
    pool,
    requestId,
    rootRunId: 'root-limited',
    priority: 'foreground',
    attempt: 0,
    signal: new AbortController().signal,
    ...overrides,
  };
}
