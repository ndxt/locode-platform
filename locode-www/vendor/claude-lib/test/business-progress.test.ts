import { expect, it } from 'vitest';
import type { BatchProgress } from '../packages/core/src/runtime/batchProgress.js';
import { persistBatch, restoreBatch } from '../packages/core/src/runtime/batchProgress.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import {
  listBusinessProgress,
  businessProgressToBatch,
  projectBusinessProgress,
  validateBusinessProgress,
  type BusinessProgressEvidence,
  type BusinessProgressIdentity,
} from '../packages/core/src/runtime/businessProgress.js';

const source = '/workspace/requirements.md';
const api = '/workspace/orders.api.json';
const page = '/workspace/orders.page.json';
const identity: BusinessProgressIdentity = {
  applicationId: 'app',
  planDocId: 'plan-document',
  generation: '9007199254740993',
  nodeRevision: '21',
  contentRevision: '20',
};

it('projects readable plan progress without exposing local execution allocations or losing their ledger', () => {
  const batch = fixture();
  batch.requirements!.selectedIds = ['REQ-1', 'REQ-2'];
  batch.requirements!.allocations = batch.requirements!.rows.map((row) => ({
    id: row.id,
    checks: row.checks,
  }));
  const before = structuredClone(batch);
  const progress = validateBusinessProgress(projectBusinessProgress(batch, { identity }));
  expect(progress.requirements!.knownIds).toEqual(['REQ-1', 'REQ-2']);
  expect(progress.requirements).not.toHaveProperty('allocations');
  expect(progress.requirements).not.toHaveProperty('selectedIds');
  expect(batch).toEqual(before);
});

it('preserves explicit predicate corrections across business projection without private verification details', () => {
  const batch = fixture();
  const item = batch.items[1]!;
  const previous = { pointer: '/mode', equals: 'obsolete-predicate' };
  const replacement = { pointer: '/mode', equals: 'current-predicate' };
  item.checks = [replacement];
  item.checkRevisions = [
    {
      at: 20,
      reason: 'Confirmed actual contract name',
      previous,
      replacement,
      verification: item.verification,
    },
  ];
  const progress = projectBusinessProgress(batch, { identity });
  const restored = businessProgressToBatch(validateBusinessProgress(progress));
  expect(restored.items[1]!.checkRevisions).toMatchObject([
    {
      at: 20,
      reason: 'Confirmed actual contract name',
      previous,
      replacement,
      verification: { details: [] },
    },
  ]);
  expect(JSON.stringify(progress.targets[1]!.checkRevisions)).not.toContain('private-token');
  expect(JSON.stringify(progress.targets[1]!.checkRevisions)).not.toContain('private-history');
});

function fixture(): BatchProgress {
  const batch: BatchProgress = {
    id: 'implementation',
    objective: 'Implement all confirmed requirements',
    scopes: [
      { id: 'analysis', objective: 'Confirm requirements', targets: [source] },
      {
        id: 'implementation',
        objective: 'Implement all confirmed requirements',
        targets: [api, page],
      },
    ],
    requirements: {
      source,
      knownIds: ['REQ-1', 'REQ-2'],
      sourceFingerprint: 'source-v1',
      rows: [
        {
          id: 'REQ-1',
          criterion: 'Save orders',
          revision: 'req-1-v1',
          checks: [{ target: api, pointer: '/save', equals: true }],
        },
        {
          id: 'REQ-2',
          criterion: 'Display orders',
          revision: 'req-2-v1',
          checks: [{ target: page, pointer: '/list', equals: true }],
        },
      ],
    },
    items: [source, api, page].map((path) => ({
      path,
      status: 'completed',
      checks: path === source ? [{ pointer: '', contains: '### REQ-1' }] : [],
      reviewed: true,
      ...(path === page ? { dependencies: [api] } : {}),
      expected: { password: 'private-frozen-body', messages: ['private-history'] },
      verification: {
        saved: true,
        valid: true,
        checksPassed: true,
        readback: 'matched',
        fingerprint: path === source ? 'source-v1' : path === api ? 'api-v1' : 'page-v1',
        identity: {
          fileId:
            path === source
              ? 'requirement-document'
              : path === api
                ? 'api-resource'
                : 'page-resource',
          fileType: path === source ? 'md' : path === api ? 'api' : 'page',
          applicationId: 'app',
          accessToken: 'private-token',
          sessionId: 'private-session',
        },
        ...(path === api ? { requirements: { 'REQ-1': 'req-1-v1' } } : {}),
        ...(path === page
          ? { requirements: { 'REQ-2': 'req-2-v1' }, dependencies: { [api]: 'api-v1' } }
          : {}),
        checkedAt: 1000,
        details: ['private-executor-output'],
      },
    })),
    checkpoint: { reason: 'private-execution-boundary', requestedAt: 1001 },
    verificationRetryAt: 3000,
  };
  return batch;
}

function runtimeEvidence(): BusinessProgressEvidence {
  return {
    target: page,
    layer: 'runtime',
    source: 'test-run',
    evidenceId: 'test-run-1',
    fingerprint: 'page-v1',
    checkedAt: 2000,
    state: 'passed',
    requirements: { 'REQ-2': 'req-2-v1' },
    dependencies: { [api]: 'api-v1' },
  };
}

it('projects this host run receipt from the same ledger and marks restored receipts as history', async () => {
  const batch = fixture();
  batch.businessEvidence = [runtimeEvidence()];
  const progress = projectBusinessProgress(batch, { identity });
  expect(progress.targets[2]!.layers.runtime).toBe('passed');
  expect(progress.targets[2]!.evidence[0]!.historical).toBeUndefined();
  const storage = createMemoryStorageAdapter();
  await persistBatch(storage, 'business-proof', batch);
  expect(batch.businessEvidence[0]!.historical).toBeUndefined();
  const restored = (await restoreBatch(storage, 'business-proof'))!;
  expect(restored.businessEvidence![0]).toMatchObject({
    evidenceId: 'test-run-1',
    historical: true,
  });
  expect(projectBusinessProgress(restored, { identity }).targets[2]!.layers.runtime).toBe('stale');
  const imported = businessProgressToBatch(progress);
  expect(imported.businessEvidence![0]).toMatchObject({
    evidenceId: 'test-run-1',
    historical: true,
  });
  expect(projectBusinessProgress(imported, { identity }).targets[2]!.layers.runtime).toBe('stale');
  expect(JSON.stringify(createTodoWriteTool().inputSchema)).not.toContain('businessEvidence');
  expect(JSON.stringify(createTodoWriteTool().inputSchema)).not.toContain('historical');
});

it('retains host runtime receipt but invalidates its layer when implementation or obligation bindings change', () => {
  for (const change of [
    (batch: BatchProgress) => {
      batch.items[2]!.verification!.fingerprint = 'page-v2';
    },
    (batch: BatchProgress) => {
      batch.items[2]!.verification!.requirements = { 'REQ-2': 'new-obligation' };
    },
    (batch: BatchProgress) => {
      batch.items[2]!.verification!.dependencies = { [api]: 'api-v2' };
    },
  ]) {
    const batch = fixture();
    batch.businessEvidence = [runtimeEvidence()];
    change(batch);
    const progress = projectBusinessProgress(batch, { identity });
    expect(progress.targets[2]!.layers.runtime).toBe('stale');
    expect(progress.targets[2]!.evidence[0]!.evidenceId).toBe('test-run-1');
  }
});

it('exports platform business identities and excludes frozen bodies, history, credentials and executor state', () => {
  const progress = projectBusinessProgress(fixture(), { identity });
  const serialized = JSON.stringify(progress);
  expect(progress.identity.generation).toBe('9007199254740993');
  expect(progress.targets[1]!.identity).toEqual({
    applicationId: 'app',
    fileId: 'api-resource',
    fileType: 'api',
  });
  for (const privateValue of [
    'private-frozen-body',
    'private-history',
    'private-token',
    'private-session',
    'private-executor-output',
    'private-execution-boundary',
    'verificationRetryAt',
    'expected',
  ])
    expect(serialized).not.toContain(privateValue);
  expect(validateBusinessProgress(JSON.parse(serialized))).toEqual(progress);
});

it('keeps a missing requirement in the complete denominator instead of reporting reduced completion', () => {
  const batch = fixture();
  batch.requirements!.rows = batch.requirements!.rows.slice(0, 1);
  const progress = projectBusinessProgress(batch, { identity });
  const requirements = listBusinessProgress(progress, {
    kind: 'requirements',
    limit: 1,
    offset: 1,
  });
  expect(progress.requirements!.knownIds).toEqual(['REQ-1', 'REQ-2']);
  expect(requirements.total).toBe(2);
  expect(requirements.items).toEqual([
    expect.objectContaining({
      id: 'REQ-2',
      status: 'unresolved',
      reason: 'Missing from the current source; retained in denominator.',
    }),
  ]);
  expect(progress.targets.find((item) => item.path === page)!.layers.criteria).toBe('stale');
});

it('retains native database table identities in each distinct verification layer', () => {
  for (const layer of ['draft', 'metadata', 'physical']) {
    const batch = fixture();
    batch.items[1]!.verification!.identity = { resourceId: 'db-1', tableId: 'table-1', layer };
    const progress = projectBusinessProgress(batch, { identity });
    expect(progress.targets[1]!.identity).toEqual({
      resourceId: 'db-1',
      tableId: 'table-1',
      layer,
    });
    expect(validateBusinessProgress(progress)).toEqual(progress);
  }
});

it('converts validated business progress through the existing minimal ledger clone', () => {
  const progress = projectBusinessProgress(fixture(), { identity });
  const batch = businessProgressToBatch(progress);
  expect(batch.requirements!.knownIds).toEqual(progress.requirements!.knownIds);
  expect(batch.items[1]!.verification!.identity).toEqual(progress.targets[1]!.identity);
  expect(batch.items[1]!.verification!.details).toEqual([]);
  batch.requirements!.knownIds.push('new-requirement');
  batch.items[0]!.checks.length = 0;
  expect(progress.requirements!.knownIds).toEqual(['REQ-1', 'REQ-2']);
  expect(progress.targets[0]!.checks).toHaveLength(1);
  const invalid = structuredClone(progress);
  invalid.targets[1]!.dependencies = [page];
  expect(() => businessProgressToBatch(invalid)).toThrow(/cycle/);
});

it('retains historical proof across subsequent shared plan edits without validating the changed version', () => {
  const previous = projectBusinessProgress(fixture(), {
    identity,
    currentFingerprints: { [api]: 'api-v2' },
    evidence: [runtimeEvidence()],
  });
  const roundtrip = projectBusinessProgress(businessProgressToBatch(previous), {
    identity,
    evidence: previous.targets.flatMap((target) => target.evidence),
  });
  expect(roundtrip.targets[1]!.historicalVerification).toEqual(
    previous.targets[1]!.historicalVerification,
  );
  expect(roundtrip.targets[2]!.historicalVerification).toEqual(
    previous.targets[2]!.historicalVerification,
  );
  expect(roundtrip.targets[1]!.layers.criteria).toBe('stale');
  expect(roundtrip.targets[2]!.layers.runtime).toBe('stale');
});

it('rejects cyclic or dangling dependencies through the existing batch scope validator', () => {
  const cyclic = fixture();
  cyclic.items[1]!.dependencies = [page];
  expect(() => projectBusinessProgress(cyclic, { identity })).toThrow(/cycle/);
  const invalid = projectBusinessProgress(fixture(), { identity });
  invalid.targets[1]!.dependencies = ['/workspace/unregistered.api.json'];
  expect(() => validateBusinessProgress(invalid)).toThrow(/dependency identity/);
});

it('retains static readback and criteria evidence without claiming publication or runtime acceptance', () => {
  const progress = projectBusinessProgress(fixture(), { identity });
  expect(progress.targets[2]!.status).toBe('completed');
  expect(progress.targets[2]!.layers).toEqual({
    saved: 'passed',
    structural: 'passed',
    criteria: 'passed',
    published: 'unverified',
    runtime: 'unverified',
  });
  const claimed = structuredClone(progress);
  claimed.targets[2]!.layers.runtime = 'passed';
  expect(() => validateBusinessProgress(claimed)).toThrow(/not supported by its evidence/);
});

it('binds host runtime evidence to the exact target, requirement and dependency versions', () => {
  const progress = projectBusinessProgress(fixture(), { identity, evidence: [runtimeEvidence()] });
  expect(progress.targets[2]!.layers.runtime).toBe('passed');
  const changedRequirementEvidence = runtimeEvidence();
  changedRequirementEvidence.requirements = { 'REQ-2': 'req-2-v0' };
  expect(
    projectBusinessProgress(fixture(), { identity, evidence: [changedRequirementEvidence] })
      .targets[2]!.layers.runtime,
  ).toBe('stale');
  const wrongSource = {
    ...runtimeEvidence(),
    source: 'platform-readback',
  } as BusinessProgressEvidence;
  expect(() => projectBusinessProgress(fixture(), { identity, evidence: [wrongSource] })).toThrow(
    /does not prove its layer/,
  );
});

it('invalidates target changes and their downstream evidence without changing the original ledger', () => {
  const batch = fixture();
  const before = structuredClone(batch);
  const progress = projectBusinessProgress(batch, {
    identity,
    currentFingerprints: { [api]: 'api-v2' },
    evidence: [runtimeEvidence()],
  });
  expect(progress.targets.map((target) => target.status)).toEqual([
    'completed',
    'in_progress',
    'in_progress',
  ]);
  expect(progress.targets[1]!.layers.saved).toBe('stale');
  expect(progress.targets[2]!.layers.runtime).toBe('stale');
  expect(progress.targets[2]!.dependencyWait).toEqual([api]);
  expect(progress.targets[2]!.historicalVerification!.fingerprint).toBe('page-v1');
  expect(batch).toEqual(before);
});

it('invalidates changed requirement source evidence while keeping all requirements and targets visible', () => {
  const progress = projectBusinessProgress(fixture(), {
    identity,
    currentFingerprints: { [source]: 'source-v2' },
    evidence: [runtimeEvidence()],
  });
  expect(progress.requirements!.sourceReady).toBe(false);
  expect(progress.targets.every((target) => target.status === 'in_progress')).toBe(true);
  expect(progress.targets[2]!.layers.runtime).toBe('stale');
  expect(listBusinessProgress(progress, { kind: 'requirements' }).items).toEqual([
    expect.objectContaining({ id: 'REQ-1', status: 'unresolved' }),
    expect.objectContaining({ id: 'REQ-2', status: 'unresolved' }),
  ]);
  expect(progress.targets).toHaveLength(3);
});

it('reuses requirement revision reconciliation rather than trusting an old checked target', () => {
  const batch = fixture();
  batch.requirements!.rows[0]!.revision = 'req-1-v2';
  const progress = projectBusinessProgress(batch, { identity });
  expect(progress.targets[1]!.status).toBe('in_progress');
  expect(progress.targets[1]!.layers.criteria).toBe('stale');
  expect(progress.targets[2]!.status).toBe('in_progress');
  expect(progress.requirements!.knownIds).toHaveLength(2);
});

it('keeps unavailable current reads unverified and never promotes historical success', () => {
  const batch = fixture();
  const progress = projectBusinessProgress(batch, {
    identity,
    currentFingerprints: { [page]: null },
    evidence: [runtimeEvidence()],
  });
  expect(progress.targets[2]!.verification).toBeUndefined();
  expect(progress.targets[2]!.layers.runtime).toBe('stale');
  const unsupported = fixture();
  unsupported.items[2]!.verification = undefined;
  const unknown = projectBusinessProgress(unsupported, { identity });
  expect(unknown.targets[2]!.status).toBe('in_progress');
  expect(unknown.targets[2]!.layers).toEqual({
    saved: 'unverified',
    structural: 'unverified',
    criteria: 'unverified',
    published: 'unverified',
    runtime: 'unverified',
  });
});

it('pages a filtered working set without shrinking the global denominator', () => {
  const progress = projectBusinessProgress(fixture(), { identity });
  const first = listBusinessProgress(progress, {
    kind: 'targets',
    scopeId: 'implementation',
    limit: 1,
  });
  expect(first).toMatchObject({ total: 3, matchedTotal: 2, hasMore: true, nextOffset: 1 });
  expect(first.items[0]).toHaveProperty('path', api);
  expect(
    listBusinessProgress(progress, {
      kind: 'targets',
      scopeId: 'implementation',
      offset: 1,
      limit: 1,
    }),
  ).toMatchObject({ total: 3, matchedTotal: 2, hasMore: false, nextOffset: null });
  expect(() => listBusinessProgress(progress, { kind: 'targets', scopeId: 'absent' })).toThrow(
    /unknown progress scope/,
  );
  expect(() => listBusinessProgress(progress, { kind: 'targets', offset: -1 })).toThrow(
    /invalid progress page/,
  );
  expect(() => listBusinessProgress(progress, { kind: 'targets', limit: 101 })).toThrow(
    /invalid progress page/,
  );
});

it('rejects lossy versions and unknown private input fields instead of normalizing them', () => {
  expect(() =>
    projectBusinessProgress(fixture(), {
      identity: { ...identity, generation: 9007199254740993 as unknown as string },
    }),
  ).toThrow(/decimal version string/);
  expect(() =>
    projectBusinessProgress(fixture(), { identity: { ...identity, contentRevision: '020' } }),
  ).toThrow(/decimal version string/);
  const progress = projectBusinessProgress(fixture(), { identity });
  expect(() => validateBusinessProgress({ ...progress, sessionHistory: [] })).toThrow(
    /unknown\/private/,
  );
  progress.targets[1]!.identity = { ...progress.targets[1]!.identity, password: 'secret' } as never;
  expect(() => validateBusinessProgress(progress)).toThrow(/unknown\/private/);
});

it('rejects stale saved-input bindings rather than silently accepting a mismatched projection', () => {
  const progress = projectBusinessProgress(fixture(), { identity });
  progress.targets[1]!.verification!.fingerprint = 'api-v2';
  expect(() => validateBusinessProgress(progress)).toThrow(
    /obsolete requirement or dependency version/,
  );
  expect(() =>
    projectBusinessProgress(fixture(), {
      identity,
      evidence: [{ ...runtimeEvidence(), target: '/outside/scope' }],
    }),
  ).toThrow(/outside the registered scope/);
});

it('does not export credentials hidden inside an acceptance value', () => {
  const batch = fixture();
  batch.items[1]!.checks = [
    { pointer: '/connection', equals: { credentials: { password: 'secret' } } },
  ];
  expect(() => projectBusinessProgress(batch, { identity })).toThrow(
    /private data cannot be an exported acceptance value/,
  );
});

it('rejects cross-application or substituted artifact identities', () => {
  const foreign = projectBusinessProgress(fixture(), { identity });
  foreign.targets[1]!.identity!.applicationId = 'other-application';
  expect(() => validateBusinessProgress(foreign)).toThrow(/another application/);
  const substituted = projectBusinessProgress(fixture(), { identity });
  substituted.targets[1]!.identity!.fileId = 'another-api-resource';
  expect(() => validateBusinessProgress(substituted)).toThrow(
    /differs from its current verification/,
  );
});

it('rejects forged dependency waits and completed declarations without observed checks', () => {
  const waiting = projectBusinessProgress(fixture(), { identity });
  waiting.targets[2]!.dependencyWait = [api];
  expect(() => validateBusinessProgress(waiting)).toThrow(/dependency wait is bound/);
  const unobserved = projectBusinessProgress(fixture(), { identity });
  unobserved.targets[1]!.verification = undefined;
  unobserved.targets[1]!.layers = {
    saved: 'unverified',
    structural: 'unverified',
    criteria: 'unverified',
    published: 'unverified',
    runtime: 'unverified',
  };
  expect(() => validateBusinessProgress(unobserved)).toThrow(/completed work requires/);
});

it('validates requirement-allocated reference checks against the same registered dependency scope', () => {
  const batch = fixture();
  batch.requirements!.rows[0]!.checks = [
    { target: api, pointer: '/moduleId', equalsFrom: { target: source, pointer: '/moduleId' } },
  ];
  expect(() => projectBusinessProgress(batch, { identity })).toThrow(
    /reference checks require registered dependencies/,
  );
});
