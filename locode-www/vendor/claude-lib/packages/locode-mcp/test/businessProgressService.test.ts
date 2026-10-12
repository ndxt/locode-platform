import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LocodeBusinessProgressService,
  parseBusinessPlan,
  renderBusinessPlan,
} from '../src/businessProgressService.js';
import { artifactDiffDigest } from '../src/artifactDiff.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import {
  LOCODE_PROGRESS_READ_TOOL_NAME,
  LOCODE_PROGRESS_STAGE_TOOL_NAME,
} from '../src/toolDefinitions.js';
import { projectBusinessProgress } from '@local/claude-code-agent-core/browser';
import { businessProgressToBatch } from '@local/claude-code-agent-core/browser';
import type { LocodeArtifactInput, LocodeStageResult } from '../src/types.js';

function fixture() {
  const snapshot = {
    name: '开发计划',
    source: '# 开发计划\n\n保留开发人员手写的说明。\n',
    identity: {
      applicationId: 'app1',
      planDocId: 'plan1',
      generation: '3',
      nodeRevision: '10',
      contentRevision: '8',
    },
  };
  const staged: LocodeArtifactInput[][] = [];
  let reads = 0;
  const service = new LocodeBusinessProgressService({
    applicationId: 'app1',
    listPlans: async () => [
      snapshot,
      { ...snapshot, name: '其他计划', identity: { ...snapshot.identity, planDocId: 'plan2' } },
    ],
    readPlan: async () => {
      reads++;
      return structuredClone(snapshot);
    },
    stageArtifacts: async (artifacts) => {
      staged.push(structuredClone(artifacts));
      return {
        stageId: 'stage1',
        validation: { ok: true, issues: [] },
      } as unknown as LocodeStageResult;
    },
  });
  const baseline = async () => ({
    planDocId: 'plan1',
    expectedGeneration: snapshot.identity.generation,
    expectedNodeRevision: snapshot.identity.nodeRevision,
    expectedContentRevision: snapshot.identity.contentRevision,
    expectedDigest: await artifactDiffDigest(snapshot.source),
  });
  const initialize = async () => {
    await service.stage({
      ...(await baseline()),
      scope: {
        id: 'phase1',
        objective: '交付主从业务',
        targets: [
          { path: '/workspace/list.page.json', checks: [{ pointer: '/title', equals: '清单' }] },
        ],
      },
    });
    snapshot.source = staged.at(-1)![0]!.source!;
    snapshot.identity.nodeRevision = snapshot.identity.contentRevision = '11';
  };
  return { service, snapshot, staged, baseline, initialize, reads: () => reads };
}

test('host checkpoint accepts an audited predicate correction without allowing bare check removal', async () => {
  const f = fixture();
  await f.initialize();
  const batch = businessProgressToBatch(parseBusinessPlan(f.snapshot)!);
  const previous = batch.items[0]!.checks[0]!;
  const replacement = { pointer: '/title', equals: '已审核清单' };
  batch.items[0]!.checks = [replacement];
  batch.items[0]!.checkRevisions = [
    { at: 30, reason: 'Developer corrected the acceptance title', previous, replacement },
  ];
  await f.service.stageFromBatch(await f.baseline(), batch);
  assert.equal(f.staged.length, 2);
  const projected = parseBusinessPlan({ ...f.snapshot, source: f.staged[1]![0]!.source! })!;
  assert.equal(
    projected.targets[0]!.checkRevisions![0]!.reason,
    'Developer corrected the acceptance title',
  );
});

test('progress read binds the latest native revision while the inline checkpoint keeps its read baseline', async () => {
  const f = fixture();
  await f.initialize();

  const match = /^```locode-progress\s*\r?\n([\s\S]*?)^```/gm.exec(f.snapshot.source);
  assert.ok(match);
  const inline = JSON.parse(match[1]!);
  assert.equal(inline.identity.nodeRevision, '10');
  assert.equal(inline.identity.contentRevision, '8');

  const parsed = parseBusinessPlan(f.snapshot)!;
  assert.deepEqual(parsed.identity, f.snapshot.identity);

  const read = await f.service.read({ planDocId: 'plan1' });
  assert.deepEqual(read.identity, f.snapshot.identity);
});

test('shared progress cannot serve as its own acceptance evidence', async () => {
  const f = fixture();
  await assert.rejects(
    f.service.stage({
      ...(await f.baseline()),
      scope: {
        id: 'self',
        objective: 'Self verification',
        targets: [{ path: '/workspace/plan1.md', checks: [{ pointer: '', contains: 'passed' }] }],
      },
    }),
    /cannot serve as its own/,
  );
  assert.equal(f.staged.length, 0);
});

test('plan discovery pages summaries and never selects one of multiple plans', async () => {
  const f = fixture();
  const result = await f.service.read({ limit: 1 });
  assert.equal(result.selectionRequired, true);
  assert.equal(result.total, 2);
  assert.equal(result.nextOffset, 1);
  assert.equal(f.reads(), 0);
  await assert.rejects(f.service.read({ scopeId: 'phase1' }), /Select a plan/);
});

test('planning stage preserves native baselines and source text without persisting the plan', async () => {
  const f = fixture();
  const before = f.snapshot.source;
  await f.initialize();
  assert.match(f.staged[0]![0]!.source!, /保留开发人员手写/);
  assert.equal(f.staged[0]![0]!.expectedNodeRevision, '10');
  assert.equal(f.staged[0]![0]!.expectedContentRevision, '8');
  assert.equal(f.staged[0]![0]!.docType, 'plan');
  const result = await f.service.read({ planDocId: 'plan1' });
  assert.equal(result.identity!.contentRevision, '11');
  assert.equal(result.targetTotal, 1);
  assert.equal(result.freshAcceptanceVerified, false);
  assert.notEqual(result.digest, await artifactDiffDigest(before));
});

test('adding another phase and blockers keeps old scopes and the complete target denominator', async () => {
  const f = fixture();
  await f.initialize();
  await f.service.stage({
    ...(await f.baseline()),
    scope: {
      id: 'phase2',
      objective: '补齐审批',
      targets: [
        {
          path: '/workspace/approval.flow.json',
          checks: [{ pointer: '/nodes', contains: 'approve' }],
        },
      ],
    },
    updates: [{ path: '/workspace/list.page.json', status: 'blocked', blocker: '等待业务确认' }],
  });
  f.snapshot.source = f.staged.at(-1)![0]!.source!;
  const progress = parseBusinessPlan(f.snapshot)!;
  assert.equal(progress.scopes.length, 2);
  assert.equal(progress.targets.length, 2);
  const read = await f.service.read({ planDocId: 'plan1', scopeId: 'phase2', limit: 1 });
  assert.equal(read.page!.total, 2);
  assert.equal(read.page!.matchedTotal, 1);
  assert.equal(progress.targets[0]!.blocker, '等待业务确认');
});

test('every stale generation/version/content baseline rejects before artifact staging', async () => {
  const f = fixture();
  await f.initialize();
  const count = f.staged.length;
  for (const key of [
    'expectedGeneration',
    'expectedNodeRevision',
    'expectedContentRevision',
    'expectedDigest',
  ] as const)
    await assert.rejects(
      f.service.stage({
        ...(await f.baseline()),
        [key]: 'stale',
        updates: [{ path: '/workspace/list.page.json', status: 'in_progress' }],
      }),
      /Plan changed/,
    );
  assert.equal(f.staged.length, count);
});

test('public progress updates reject completed claims and proof or identity injection before reading', async () => {
  const f = fixture();
  await f.initialize();
  const reads = f.reads();
  for (const field of [
    { status: 'completed' },
    { verification: { saved: true } },
    { evidence: [] },
    { identity: { fileId: 'wrong' } },
  ])
    await assert.rejects(
      f.service.stage({
        ...(await f.baseline()),
        updates: [{ path: '/workspace/list.page.json', ...field }],
      } as never),
      /planning|evidence|completion/,
    );
  assert.equal(f.reads(), reads);
});

test('shortening an old phase and replacing target checks do not shrink acceptance obligations', async () => {
  const f = fixture();
  await f.initialize();
  const count = f.staged.length;
  await assert.rejects(
    f.service.stage({
      ...(await f.baseline()),
      scope: {
        id: 'phase1',
        objective: '交付主从业务',
        targets: [{ path: '/workspace/replacement.page.json', checks: [] }],
      },
    }),
    /cannot be replaced/,
  );
  await assert.rejects(
    f.service.stage({
      ...(await f.baseline()),
      scope: {
        id: 'phase2',
        objective: '再次检查',
        targets: [{ path: '/workspace/list.page.json', checks: [] }],
      },
    }),
    /retain its acceptance/,
  );
  assert.equal(f.staged.length, count);
});

test('additive checks reopen stale host acceptance and cannot add an undeclared dependency', async () => {
  const f = fixture();
  const batch = {
    id: 'phase1',
    objective: '交付',
    scopes: [{ id: 'phase1', objective: '交付', targets: ['target'] }],
    items: [
      {
        path: 'target',
        status: 'completed' as const,
        checks: [{ pointer: '/title', equals: '清单' }],
        verification: {
          saved: true,
          valid: true,
          checksPassed: true,
          readback: 'matched' as const,
          checkedAt: 1,
          fingerprint: 'fp1',
          details: [],
        },
      },
    ],
  };
  f.snapshot.source = renderBusinessPlan(
    f.snapshot.source,
    projectBusinessProgress(batch, { identity: f.snapshot.identity }),
  );
  await f.service.stage({
    ...(await f.baseline()),
    updates: [{ path: 'target', addChecks: [{ pointer: '/status', equals: 'active' }] }],
  });
  const updated = parseBusinessPlan({ ...f.snapshot, source: f.staged.at(-1)![0]!.source! })!;
  assert.equal(updated.targets[0]!.status, 'in_progress');
  assert.equal(updated.targets[0]!.layers.criteria, 'stale');
  assert.equal(updated.targets[0]!.historicalVerification!.fingerprint, 'fp1');
  await assert.rejects(
    f.service.stage({
      ...(await f.baseline()),
      updates: [{ path: 'target', addDependencies: ['unregistered'] }],
    }),
    /dependency/,
  );
});

test('new requirement binding starts unverified and cannot replace the source', async () => {
  const f = fixture();
  await f.initialize();
  await f.service.stage({
    ...(await f.baseline()),
    requirementsSource: '/workspace/list.page.json',
  });
  f.snapshot.source = f.staged.at(-1)![0]!.source!;
  const progress = parseBusinessPlan(f.snapshot)!;
  assert.equal(progress.requirements!.sourceReady, false);
  assert.deepEqual(progress.requirements!.knownIds, []);
  await assert.rejects(
    f.service.stage({ ...(await f.baseline()), requirementsSource: 'other' }),
    /cannot be replaced/,
  );
});

test('host checkpoint cannot replace shared acceptance obligations with a smaller session batch', async () => {
  const f = fixture();
  await f.initialize();
  const batch = businessProgressToBatch(parseBusinessPlan(f.snapshot)!);
  batch.items[0]!.checks = [];
  const count = f.staged.length;
  await assert.rejects(
    f.service.stageFromBatch(await f.baseline(), batch),
    /retain registered acceptance/,
  );
  assert.equal(f.staged.length, count);
});

test('plan block mismatch, duplicate blocks and future versions are rejected', async () => {
  const f = fixture();
  await f.initialize();
  await assert.rejects(f.service.read({ planDocId: 'other' }), /does not match/);
  const original = f.snapshot.source;
  f.snapshot.source = original.replace('"generation": "3"', '"generation": "4"');
  await assert.rejects(f.service.read({ planDocId: 'plan1' }), /different.*generation/);
  f.snapshot.source = original.replace('"nodeRevision": "10"', '"nodeRevision": "100"');
  await assert.rejects(f.service.read({ planDocId: 'plan1' }), /future/);
  f.snapshot.source = original + '\n' + original;
  await assert.rejects(f.service.read({ planDocId: 'plan1' }), /exactly one/);
});

test('native progress reader fences content versions and project generation across readback', async () => {
  const calls: string[] = [];
  let generation = '3';
  let mutate = false;
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      calls.push(path);
      if (path.endsWith('/snapshot'))
        return Response.json({
          code: 0,
          data: {
            applicationId: 'app1',
            mode: 'v2',
            generation,
            revision: '11',
            fileTree: {
              version: 1,
              applicationId: 'app1',
              nodes: [
                {
                  type: 'file',
                  fileType: 'md',
                  docType: 'plan',
                  id: 'node1',
                  remoteId: 'plan1',
                  name: '开发计划',
                  nodeRevision: '10',
                  contentRevision: '8',
                },
              ],
            },
          },
        });
      assert.deepEqual(JSON.parse(String(init!.body)), [
        { remoteId: 'plan1', fileType: 'md', contentRevision: '8' },
      ]);
      if (mutate) generation = '4';
      return Response.json({
        code: 0,
        data: {
          applicationId: 'app1',
          items: [
            {
              status: 'ok',
              remoteId: 'plan1',
              fileType: 'md',
              nodeRevision: '10',
              contentRevision: '8',
              draft: {
                docId: 'plan1',
                applicationId: 'app1',
                docType: 'plan',
                docContent: '# 开发计划',
              },
            },
          ],
        },
      });
    },
  });
  const read = await service.readBusinessProgress({ planDocId: 'plan1' });
  assert.equal(read.initialized, false);
  assert.equal(read.identity!.contentRevision, '8');
  mutate = true;
  await assert.rejects(
    service.readBusinessProgress({ planDocId: 'plan1' }),
    /generation|changed|invalidated/i,
  );
  assert.equal(calls.filter((path) => path.endsWith('/contents:batch')).length, 2);
});

test('stdio and embedded progress tools share validation and the same service', async () => {
  const f = fixture();
  await f.initialize();
  const service = {
    applicationId: 'app1',
    readBusinessProgress: f.service.read.bind(f.service),
    stageBusinessProgress: f.service.stage.bind(f.service),
  } as unknown as LocodeArtifactService;
  const expected = await executeLocodeArtifactTool(service, LOCODE_PROGRESS_READ_TOOL_NAME, {
    applicationId: 'app1',
    planDocId: 'plan1',
  });
  const tool = createLocodeArtifactRuntimeTools(service).find(
    (entry) => entry.name === LOCODE_PROGRESS_READ_TOOL_NAME,
  )!;
  const iterator = tool.execute({ applicationId: 'app1', planDocId: 'plan1' }, {
    services: { sessionId: 's1' },
  } as never);
  let result = await iterator.next();
  while (!result.done) result = await iterator.next();
  assert.deepEqual(result.value!.data, expected);
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_PROGRESS_STAGE_TOOL_NAME, {
      ...(await f.baseline()),
      updates: [{ path: '/workspace/list.page.json', status: 'completed' }],
    }),
    /LOCODE_TOOL_INPUT_INVALID/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_PROGRESS_READ_TOOL_NAME, {
      applicationId: 'app2',
      planDocId: 'plan1',
    }),
    /does not match/,
  );
});
