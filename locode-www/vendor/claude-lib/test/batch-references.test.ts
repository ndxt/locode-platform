import { expect, it } from 'vitest';
import {
  verifyBatchTargets,
  persistBatch,
  restoreBatch,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';

const page = 'resource://page',
  api = 'resource://api',
  other = 'resource://other';
function fixture() {
  const batch: BatchProgress = {
    id: 'references',
    objective: 'Verify real references',
    scopes: [
      { id: 'references', objective: 'Verify real references', targets: [page, api, other] },
    ],
    items: [page, api, other].map((path) => ({
      path,
      status: 'in_progress',
      reviewed: true,
      checks:
        path === page
          ? [
              {
                pointer: '/apiId',
                equalsFrom: { target: api, source: 'identity', pointer: '/fileId' },
              },
            ]
          : [{ pointer: '/ok', equals: true }],
      dependencies: path === page ? [api] : [],
    })),
  };
  const data = new Map<string, Record<string, unknown>>([
    [page, { apiId: 'real-api', required: false }],
    [api, { ok: true, required: false }],
    [other, { ok: true }],
  ]);
  const identities = new Map([
    [page, { fileId: 'real-page' }],
    [api, { fileId: 'real-api' }],
    [other, { fileId: 'real-other' }],
  ]);
  const calls: string[] = [];
  const received: unknown[] = [];
  const tools = [
    {
      taskVerification: {
        targetKind: 'resource',
        supports: () => true,
        read: async (path: string, _services: unknown, checks: unknown) => {
          calls.push(path);
          received.push({ path, checks });
          if (!data.has(path)) throw new Error('offline');
          return {
            expected: {},
            actual: data.get(path),
            identity: identities.get(path),
            valid: true,
            details: [],
          };
        },
      },
    },
  ] as unknown as RuntimeTool[];
  return {
    batch,
    data,
    identities,
    calls,
    received,
    tools,
    services: { abortSignal: new AbortController().signal } as never,
  };
}

it('compares a downstream reference to the independently returned backend identity', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.batch.items[0]!.status).toBe('completed');
  expect(f.batch.items[1]!.verification?.identity).toEqual({ fileId: 'real-api' });
  expect(f.received.find((v: any) => v.path === page)).toEqual({
    path: page,
    checks: [{ pointer: '/apiId', equals: 'real-api' }],
  });
  f.data.set(page, { apiId: 'display-name-is-not-an-id' });
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.batch.items[0]!.verification?.checksPassed).toBe(false);
});

it('same content at a different native identity reopens that artifact and its dependents only', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  const old = structuredClone(f.batch.items[1]!.verification);
  f.identities.set(api, { fileId: 'replacement-api' });
  await verifyBatchTargets(f.batch, f.tools, f.services, { requestedPaths: [api] });
  expect(f.batch.items.map((i) => i.status)).toEqual(['in_progress', 'in_progress', 'completed']);
  expect(f.batch.items[1]!.verification?.fingerprint).not.toBe(old!.fingerprint);
  expect(f.batch.items[1]!.lastSuccessfulVerification).toEqual(old);
  expect(f.batch.items[1]!.reviewed).toBe(false);
});

it.each([undefined, null, 0, 'false'])(
  'does not equate false to another or absent value (%s)',
  async (value) => {
    const f = fixture();
    f.batch.items[0]!.checks = [
      { pointer: '/required', equalsFrom: { target: api, pointer: '/required' } },
    ];
    f.data.set(api, value === undefined ? { ok: true } : { ok: true, required: value });
    await verifyBatchTargets(f.batch, f.tools, f.services);
    expect(f.batch.items[0]!.verification?.checksPassed).toBe(false);
  },
);

it('never treats two absent reference values as an equality', async () => {
  const f = fixture();
  f.batch.items[0]!.checks = [
    { pointer: '/missing', equalsFrom: { target: api, pointer: '/missing' } },
  ];
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.batch.items[0]!.verification?.checksPassed).toBe(false);
  expect(f.batch.items[0]!.verification?.details.join(' ')).toMatch(/missing|unavailable/i);
});

it('incremental reference verification refreshes its upstream once instead of using historical values', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  f.calls.length = 0;
  f.batch.items[0]!.status = 'in_progress';
  await verifyBatchTargets(f.batch, f.tools, f.services, { finalSweep: false });
  expect(f.calls).toEqual([api, page]);
});

it('cannot use a cached value after the upstream read becomes unavailable', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  f.data.delete(api);
  f.calls.length = 0;
  await verifyBatchTargets(f.batch, f.tools, f.services, { requestedPaths: [page] });
  expect(f.calls).toEqual([api]);
  expect(f.batch.items[0]!.status).toBe('in_progress');
});

it('reference checks require declared upstream dependencies and cannot silently pass', async () => {
  const f = fixture();
  f.batch.items[0]!.dependencies = [];
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.batch.items[0]!.verification?.checksPassed).toBe(false);
  expect(f.batch.items[0]!.verification?.details.join(' ')).toMatch(/dependency/i);
});

it('restores native identity and reference bindings without storing another full upstream body', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  const storage = createMemoryStorageAdapter();
  await persistBatch(storage, 'session', f.batch);
  const restored = await restoreBatch(storage, 'session');
  expect(restored?.items[1]?.verification?.identity).toEqual({ fileId: 'real-api' });
  expect(restored?.items[0]?.verification?.dependencies?.[api]).toBe(
    f.batch.items[1]!.verification!.fingerprint,
  );
});

it('checks native identity against historical success after a failed intervening read', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  f.data.delete(api);
  await verifyBatchTargets(f.batch, f.tools, f.services, { requestedPaths: [api] });
  f.data.set(api, { ok: true, required: false });
  f.identities.set(api, { fileId: 'replacement' });
  f.batch.items[1]!.verificationRetry = undefined;
  await verifyBatchTargets(f.batch, f.tools, f.services, { requestedPaths: [api] });
  expect(f.batch.items[1]!.status).toBe('in_progress');
  expect(f.batch.items[1]!.reviewed).toBe(false);
});

it.each([false, null, ['pending', 'approved']])(
  'compares equal typed document values (%s)',
  async (value) => {
    const f = fixture();
    f.batch.items[0]!.checks = [
      { pointer: '/value', equalsFrom: { target: api, pointer: '/value' } },
    ];
    f.data.set(api, { ok: true, value });
    f.data.set(page, { value });
    await verifyBatchTargets(f.batch, f.tools, f.services);
    expect(f.batch.items[0]!.verification?.checksPassed).toBe(true);
    expect(f.batch.items[0]!.status).toBe('completed');
  },
);

it('enforces reference predicates discovered from the freshly read root plan in the same pass', async () => {
  const f = fixture(),
    plan = 'resource://plan';
  f.batch.scopes[0]!.targets.push(plan);
  f.batch.requirements = { source: plan, knownIds: [], rows: [] };
  f.batch.items.push({
    path: plan,
    status: 'in_progress',
    reviewed: true,
    checks: [{ pointer: '/name', equals: 'plan' }],
  });
  f.batch.items[0]!.checks = [];
  f.data.set(plan, {
    name: 'plan',
    requirements: [
      {
        id: 'REF-1',
        criterion: 'Page must call actual saved API',
        checks: [
          {
            target: page,
            pointer: '/apiId',
            equalsFrom: { target: api, source: 'identity', pointer: '/fileId' },
          },
        ],
      },
    ],
  });
  f.data.set(page, { apiId: 'wrong' });
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.batch.requirements.error).toBeUndefined();
  expect(f.calls).toEqual([plan, api, page, other]);
  expect(f.batch.items[0]!.verification?.checksPassed).toBe(false);
});
