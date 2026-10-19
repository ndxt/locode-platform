import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import {
  verifyBatchItems,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import { requirementSourceReady } from '../packages/core/src/runtime/batchRequirements.js';
import { projectBusinessProgress } from '../packages/core/src/runtime/businessProgress.js';
import type { RuntimeTool, TaskVerificationServices } from '../packages/core/src/tools/types.js';
import { artifactDiffDigest } from '../packages/locode-mcp/src/artifactDiff.js';
import {
  createBusinessPlanContentProjection,
  renderBusinessPlan,
} from '../packages/locode-mcp/src/businessProgressService.js';
import { parseMarkdownPlan } from '../packages/locode-mcp/src/planMarkdown.js';
import { createLocodeRuntimeToolRegistry } from '../packages/locode-bridge/src/runtimeHost.js';
import { LocodeBusinessProgressStore } from '../packages/locode-bridge/src/locodeBusinessProgressStore.js';

const path = 'docs/plan.md';
const owner = { applicationId: 'app-1', topUnit: 'tenant-1', userCode: 'developer' };
const human =
  '# Plan\n\n## Goal\nBuild orders.\n\n## Tasks\n### T01 Build orders\n' +
  'Result: Save orders.\n- T01-A01 The orders API is saved.\n- 进度：进行中\n';

async function fixture(requirements = false) {
  const storage = createMemoryStorageAdapter();
  let snapshot = {
    identity: {
      applicationId: owner.applicationId,
      planDocId: 'plan-1',
      generation: '2',
      nodeRevision: '3',
      contentRevision: '4',
    },
    name: 'Plan',
    source: human,
  };
  const batch: BatchProgress = {
    id: 'T01',
    objective: 'Build orders',
    scopes: [{ id: 'T01', objective: 'Build orders', targets: [path, 'orders.api.json'] }],
    items: [
      {
        path,
        status: 'in_progress',
        reviewed: true,
        checks: [{ pointer: '', contains: 'Build orders.' }],
      },
      {
        path: 'orders.api.json',
        status: 'in_progress',
        reviewed: true,
        checks: [{ pointer: '/name', equals: 'orders' }],
      },
    ],
    ...(requirements
      ? {
          requirements: {
            source: path,
            knownIds: [],
            rows: [],
            allocations: [
              {
                id: 'T01-A01',
                checks: [{ target: 'orders.api.json', pointer: '/name', equals: 'orders' }],
              },
            ],
          },
        }
      : {}),
  };
  let staged = '';
  let local = human;
  let activeSessionId = 'session-1';
  let docType = 'plan';
  const service = {
    applicationId: owner.applicationId,
    observedProjectGeneration: () => snapshot.identity.generation,
    readFile: vi.fn(async () => ({
      ref: { fileId: snapshot.identity.planDocId, fileType: 'md', raw: { docType } },
      source: snapshot.source,
    })),
    readBusinessProgressRecord: vi.fn(async () => ({
      snapshot: structuredClone(snapshot),
      plan: await parseMarkdownPlan(snapshot.source),
      digest: await artifactDiffDigest(snapshot.source),
    })),
    stageBusinessProgressFromBatch: vi.fn(async (_baseline, ledger, evidence, _signal, taskIds) => {
      staged = renderBusinessPlan(
        snapshot.source,
        projectBusinessProgress(ledger, { identity: snapshot.identity, evidence }),
        taskIds,
      );
      return {
        ok: true,
        stageId: 'stage-' + service.stageBusinessProgressFromBatch.mock.calls.length,
      };
    }),
    commitStage: vi.fn(async () => {
      snapshot = {
        ...snapshot,
        source: staged,
        identity: {
          ...snapshot.identity,
          nodeRevision: String(Number(snapshot.identity.nodeRevision) + 1),
          contentRevision: String(Number(snapshot.identity.contentRevision) + 1),
        },
      };
      return { committed: [{ fileId: 'plan-1' }] };
    }),
    recoverArtifactStageReceipt: vi.fn(async () => {
      throw new Error('Original plan write receipt remains unknown.');
    }),
    readArtifactStageDispatchState: vi.fn(async () => 'uncertain'),
  };
  const store = new LocodeBusinessProgressStore({ storage, service: service as never, owner });
  const persist = () =>
    store.storage.writeAgentMetadata(
      'batch-progress-session-1',
      { version: 1, batch },
      'session-1',
    );
  await store.bind(
    'session-1',
    {
      planDocId: 'plan-1',
      selectedTaskIds: ['T01'],
      expectedGeneration: '2',
      expectedNodeRevision: snapshot.identity.nodeRevision,
      expectedContentRevision: snapshot.identity.contentRevision,
      expectedDigest: await artifactDiffDigest(snapshot.source),
    },
    batch,
  );
  await persist();
  local = snapshot.source;
  batch.items[0]!.expected = local;
  await persist();
  const registry = createLocodeRuntimeToolRegistry({
    locodeArtifactService: service as never,
    progressStore: store,
    currentSessionId: () => activeSessionId,
    resolveArtifactReference: async () => ({ fileId: 'plan-1' }),
  });
  const tools = registry.createTools({ planMode: { enabled: false } } as never);
  const verifier = tools.find((tool) => tool.name === 'mcp__locode_artifact__validate')!;
  const apiVerifier = {
    name: 'api-test-verifier',
    taskVerification: {
      supports: (target: string) => target === 'orders.api.json',
      read: async () => ({
        expected: { name: 'orders' },
        actual: { name: 'orders' },
        valid: true,
        details: [],
      }),
    },
  } as RuntimeTool;
  const services = {
    sessionId: 'session-1',
    abortSignal: new AbortController().signal,
    currentDirectory: '/workspace',
    workspace: {
      cwd: () => '/workspace',
      resolvePath: async () => '/workspace/' + path,
      readTextWithMetadata: async () => ({ exists: true, content: local, version: 'local-1' }),
    },
  } as TaskVerificationServices;
  const identity = () => ({
    applicationId: owner.applicationId,
    fileId: 'plan-1',
    fileType: 'md',
    generation: snapshot.identity.generation,
  });
  return {
    storage,
    store,
    batch,
    service,
    verifier,
    services,
    identity,
    persist,
    tools: [apiVerifier, verifier],
    snapshot: () => snapshot,
    local: (source: string) => {
      local = source;
    },
    change: (source: string) => {
      snapshot = { ...snapshot, source };
    },
    active: (id: string) => {
      activeSessionId = id;
    },
    docType: (type: string) => {
      docType = type;
    },
    verify: () => verifyBatchItems(batch, [apiVerifier, verifier], services),
  };
}

afterEach(() => vi.restoreAllMocks());

describe('trusted bound-plan generated progress comparison', () => {
  it('recognizes only the exact separator added by the first host append', async () => {
    const f = await fixture();
    f.batch.items[0]!.expected = human;
    f.local(human);
    await f.verify();
    expect(f.batch.items[0]!.verification).toMatchObject({ saved: true, readback: 'matched' });
    expect(f.batch.items[0]!.expected).toBe(human);
    f.local(human + ' ');
    await f.verify();
    expect(f.batch.items[0]!.verification).toMatchObject({ saved: false, readback: 'mismatch' });
  });

  it('keeps exact frozen bytes while repeated durable projections preserve saved evidence and fingerprint', async () => {
    const f = await fixture();
    const frozen = f.batch.items[0]!.expected;
    await f.verify();
    const fingerprint = f.batch.items[0]!.verification!.fingerprint;
    for (let n = 0; n < 3; n++) {
      await f.persist();
      await f.verify();
      expect(f.batch.items[0]!.verification).toMatchObject({
        saved: true,
        valid: true,
        checksPassed: true,
        readback: 'matched',
        fingerprint,
      });
      expect(f.batch.items[0]!.expected).toBe(frozen);
    }
    expect(f.snapshot().source).not.toBe(frozen);
    expect(await f.store.status('session-1')).toMatchObject({ state: 'synchronized' });
  });

  it('keeps requirement source freshness, frozen denominator and dependent evidence through self projections', async () => {
    const f = await fixture(true);
    await f.verify();
    expect(requirementSourceReady(f.batch)).toBe(true);
    const requirements = structuredClone(f.batch.requirements);
    const fingerprint = f.batch.items[0]!.verification!.fingerprint;
    await f.persist();
    await f.verify();
    expect(requirementSourceReady(f.batch)).toBe(true);
    expect(f.batch.requirements).toEqual(requirements);
    expect(f.batch.items[0]!.verification!.fingerprint).toBe(fingerprint);
    expect(f.batch.items[1]!.status).toBe('completed');
  });

  it('runs acceptance predicates against the raw native machine region', async () => {
    const f = await fixture();
    f.batch.items[0]!.checks.push({ pointer: '', contains: '<!-- locode-plan-progress -->' });
    await f.persist();
    await f.verify();
    expect(f.batch.items[0]!.verification).toMatchObject({ saved: true, checksPassed: true });
    f.batch.items[0]!.checks.push({ pointer: '', equals: f.snapshot().source });
    await f.persist();
    await f.verify();
    expect(f.batch.items[0]!.verification).toMatchObject({ saved: true, checksPassed: false });
  });

  it('retains strict comparison for manual progress prose even when task/context intent is unchanged', async () => {
    const f = await fixture(true);
    await f.verify();
    await f.persist();
    f.change(f.snapshot().source.replace('- 进度：进行中', '- 进度：人工更新'));
    await f.verify();
    expect(f.batch.items[0]!.verification).toMatchObject({ saved: false, readback: 'mismatch' });
    expect(requirementSourceReady(f.batch)).toBe(false);
  });

  it('never authorizes a changed task or manual constraint as generated progress', async () => {
    const f = await fixture();
    for (const source of [
      f.snapshot().source.replace('Result: Save orders.', 'Result: Delete orders.'),
      f.snapshot().source.replace('Build orders.\n', 'Build orders.\nDo not publish.\n'),
    ])
      expect(
        await f.store.planContentProjection('session-1', f.identity(), source),
      ).toBeUndefined();
  });

  it.each(['applicationId', 'fileId', 'generation', 'fileType'])(
    'requires the native %s to match the original bound plan',
    async (field) => {
      const f = await fixture();
      expect(
        await f.store.planContentProjection(
          'session-1',
          { ...f.identity(), [field]: 'other' },
          f.snapshot().source,
        ),
      ).toBeUndefined();
    },
  );

  it.each(['conflict', 'pending', 'unknown'])(
    'does not normalize or replay receipts in %s state',
    async (state) => {
      const f = await fixture();
      const value = await f.storage.readAgentMetadata('locode-plan-binding-session-1');
      const saved = structuredClone(value!);
      Object.assign(saved.binding as object, {
        state,
        pendingPlanSync: { stageId: 'original-unknown', projectionDigest: 'old' },
      });
      await f.storage.writeAgentMetadata('locode-plan-binding-session-1', saved, 'session-1');
      const commits = f.service.commitStage.mock.calls.length;
      expect(
        await f.store.planContentProjection('session-1', f.identity(), f.snapshot().source),
      ).toBeUndefined();
      expect(f.service.commitStage).toHaveBeenCalledTimes(commits);
      expect(f.service.recoverArtifactStageReceipt).not.toHaveBeenCalled();
    },
  );

  it('requires the durable ledger to match the last committed projection', async () => {
    const f = await fixture();
    const changed = structuredClone(f.batch);
    changed.items[0]!.status = 'blocked';
    await f.storage.writeAgentMetadata(
      'batch-progress-session-1',
      { version: 1, batch: changed },
      'session-1',
    );
    expect(
      await f.store.planContentProjection('session-1', f.identity(), f.snapshot().source),
    ).toBeUndefined();
  });

  it('does not borrow another active session or a child session binding', async () => {
    const f = await fixture();
    const read = f.verifier.taskVerification!.read;
    const original = f.store.planContentProjection.bind(f.store);
    const attest = vi.spyOn(f.store, 'planContentProjection');
    expect(
      (await read(path, { ...f.services, sessionId: 'child-1' })).contentProjection,
    ).toBeUndefined();
    expect(attest).not.toHaveBeenCalled();
    attest.mockImplementation(async (...args) => {
      const projection = await original(...args);
      f.active('session-2');
      return projection;
    });
    expect((await read(path, f.services)).contentProjection).toBeUndefined();
  });

  it('does not ignore hand-edited, arbitrary or duplicate machine markers', async () => {
    const f = await fixture();
    const source = f.snapshot().source;
    const tampered = source.replace('## 执行进展', '## Human constraints');
    expect(
      await f.store.planContentProjection('session-1', f.identity(), tampered),
    ).toBeUndefined();
    const projected = await f.store.planContentProjection('session-1', f.identity(), source);
    expect(() =>
      projected!.normalize(
        '<!-- locode-plan-progress -->\nSecret task\n<!-- /locode-plan-progress -->\n',
      ),
    ).toThrow();
    expect(() =>
      projected!.normalize(source + source.slice(source.indexOf('<!-- locode-plan-progress -->'))),
    ).toThrow(/duplicate/);
    expect(
      projected!.normalize(
        '```md\n<!-- locode-plan-progress -->\nKeep this text.\n<!-- /locode-plan-progress -->\n```\n',
      ),
    ).toContain('Keep this text.');
  });

  it('does not relax ordinary Markdown without a trusted host callback', async () => {
    const f = await fixture();
    await f.verify();
    await f.persist();
    const registry = createLocodeRuntimeToolRegistry({
      locodeArtifactService: f.service as never,
      resolveArtifactReference: async () => ({ fileId: 'plan-1' }),
    });
    const tool = registry
      .createTools({ planMode: { enabled: false } } as never)
      .find((item) => item.name === 'mcp__locode_artifact__validate')!;
    await verifyBatchItems(f.batch, [tool], f.services, [f.batch.items[0]!]);
    expect(f.batch.items[0]!.verification).toMatchObject({ saved: false, readback: 'mismatch' });
  });

  it('keeps full-text verification after the same native document is changed to an ordinary type', async () => {
    const f = await fixture();
    await f.verify();
    await f.persist();
    f.docType('requirement');
    expect(
      (await f.verifier.taskVerification!.read(path, f.services)).contentProjection,
    ).toBeUndefined();
    await f.verify();
    expect(f.batch.items[0]!.verification).toMatchObject({ saved: false, readback: 'mismatch' });
  });

  it('rejects malformed native generated regions instead of treating them as a normalizer grant', async () => {
    const f = await fixture();
    const source = f.snapshot().source;
    expect(() =>
      createBusinessPlanContentProjection(source + '\n<!-- locode-plan-progress -->\n', source),
    ).toThrow();
    expect(
      createBusinessPlanContentProjection('```md\n' + source + '```\n', source),
    ).toBeUndefined();
  });
});
