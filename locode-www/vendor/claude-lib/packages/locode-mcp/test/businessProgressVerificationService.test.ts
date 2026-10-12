import test from 'node:test';
import assert from 'node:assert/strict';
import type { LocodeArtifactService } from '../src/artifactService.js';
import { artifactDiffDigest } from '../src/artifactDiff.js';
import {
  LocodeBusinessProgressService,
  parseBusinessPlan,
  renderBusinessPlan,
  type LocodeBusinessPlanSnapshot,
} from '../src/businessProgressService.js';
import {
  LocodeBusinessProgressVerificationService,
  type LocodeBusinessProgressVerificationManifest,
  type LocodeBusinessProgressVerifyInput,
} from '../src/businessProgressVerificationService.js';
import {
  businessProgressToBatch,
  listBusinessProgress,
  projectBusinessProgress,
} from '@local/claude-code-agent-core/browser';
import type { LocodeArtifactInput, LocodeStageResult } from '../src/types.js';

async function fixture(root = '/workspace') {
  const paths = {
    source: `${root}/requirements.md`,
    dependency: `${root}/dependency.md`,
    output: `${root}/output.md`,
  };
  const requirements = () =>
    '# Requirements\n```task-requirements\n' +
    JSON.stringify({
      requirements: [
        {
          id: 'REQ-1',
          criterion: 'The selected output is approved and matches its dependency.',
          checks: [{ target: paths.output, pointer: '', contains: 'approved' }],
        },
      ],
    }) +
    '\n```\n';
  const bodies = new Map([
    ['req1', requirements()],
    ['dep1', 'approved ready'],
    ['out1', 'approved ready'],
  ]);
  const plan: LocodeBusinessPlanSnapshot = {
    name: 'Development plan',
    source: '# Development plan\nKeep these human notes.\n',
    identity: {
      applicationId: 'app1',
      planDocId: 'plan1',
      generation: '3',
      nodeRevision: '4',
      contentRevision: '4',
    },
  };
  const staged: LocodeArtifactInput[][] = [];
  let beforePlanRead: (() => void) | undefined;
  const plans = new LocodeBusinessProgressService({
    applicationId: 'app1',
    listPlans: async () => [structuredClone(plan)],
    readPlan: async () => {
      beforePlanRead?.();
      return structuredClone(plan);
    },
    stageArtifacts: async (artifacts) => {
      staged.push(structuredClone(artifacts));
      return {
        stageId: 'verification-stage',
        validation: { ok: true, issues: [] },
      } as unknown as LocodeStageResult;
    },
  });
  const baseline = async () => ({
    planDocId: plan.identity.planDocId,
    expectedGeneration: plan.identity.generation,
    expectedNodeRevision: plan.identity.nodeRevision,
    expectedContentRevision: plan.identity.contentRevision,
    expectedDigest: await artifactDiffDigest(plan.source),
  });
  await plans.stage({
    ...(await baseline()),
    requirementsSource: paths.source,
    scope: {
      id: 'phase1',
      objective: 'Verify the reviewed output',
      targets: [
        { path: paths.source, checks: [{ pointer: '', contains: 'REQ-1' }] },
        { path: paths.dependency, checks: [{ pointer: '', contains: 'ready' }] },
        {
          path: paths.output,
          checks: [{ pointer: '', equalsFrom: { target: paths.dependency, pointer: '' } }],
          dependencies: [paths.dependency],
        },
      ],
    },
  });
  plan.source = staged.pop()![0]!.source!;
  plan.identity.nodeRevision = plan.identity.contentRevision = '5';
  const manifest: LocodeBusinessProgressVerificationManifest = {
    applicationId: 'app1',
    generation: '3',
    nodes: [
      {
        id: 'req-node',
        remoteId: 'req1',
        type: 'file',
        fileType: 'md',
        name: 'requirements',
        parentId: null,
        nodeRevision: '2',
        contentRevision: '2',
      },
      {
        id: 'dep-node',
        remoteId: 'dep1',
        type: 'file',
        fileType: 'md',
        name: 'dependency',
        parentId: null,
        nodeRevision: '2',
        contentRevision: '2',
      },
      {
        id: 'out-node',
        remoteId: 'out1',
        type: 'file',
        fileType: 'md',
        name: 'output',
        parentId: null,
        nodeRevision: '2',
        contentRevision: '2',
      },
    ],
  };
  const reads: string[] = [];
  const modules = new Map<string, string>();
  if (root !== '/workspace') {
    for (const node of manifest.nodes) node.parentId = 'application-directory';
    manifest.nodes.push({
      id: 'application-directory',
      type: 'directory',
      name: root.slice(1),
      parentId: null,
    });
  }
  let beforeRead: ((id: string) => void) | undefined;
  const artifacts = {
    applicationId: 'app1',
    observedProjectGeneration: () => manifest.generation,
    readFile: async (input: { fileId?: string; fileType?: string; path?: string }) => {
      // Fails if the production Markdown verifier falls back to cached display paths.
      assert.equal(input.path, undefined);
      assert.equal(input.fileType, 'md');
      assert.ok(input.fileId);
      reads.push(input.fileId);
      beforeRead?.(input.fileId);
      if (!bodies.has(input.fileId)) throw new Error('Native read denied or unavailable.');
      return {
        ref: {
          fileId: input.fileId,
          fileType: 'md',
          name: input.fileId,
          ...(modules.has(input.fileId) ? { moduleId: modules.get(input.fileId) } : {}),
        },
        source: bodies.get(input.fileId)!,
      };
    },
  } as unknown as LocodeArtifactService;
  const service = new LocodeBusinessProgressVerificationService({
    applicationId: 'app1',
    plans,
    artifacts,
    readManifest: async () => structuredClone(manifest),
  });
  const input = async () => ({ ...(await baseline()), targetPaths: [paths.output] });
  const reviewed = async () => {
    const value = await input();
    const review = await service.review(value);
    return { ...value, reviewedTargets: review.reviewedTargets };
  };
  return {
    service,
    plans,
    plan,
    bodies,
    manifest,
    staged,
    baseline,
    input,
    reviewed,
    paths,
    reads,
    artifacts,
    modules,
    onPlanRead: (callback: () => void) => {
      beforePlanRead = callback;
    },
    onRead: (callback: (id: string) => void) => {
      beforeRead = callback;
    },
  };
}

function changePlan(
  f: Awaited<ReturnType<typeof fixture>>,
  change: (batch: ReturnType<typeof businessProgressToBatch>) => void,
) {
  const batch = businessProgressToBatch(parseBusinessPlan(f.plan)!);
  change(batch);
  f.plan.source = renderBusinessPlan(
    f.plan.source,
    projectBusinessProgress(batch, { identity: f.plan.identity }),
  );
}

test('public planning-only native record bootstraps through reviewed closure and independent reads, staging only', async () => {
  const f = await fixture();
  const initial = parseBusinessPlan(f.plan)!;
  assert.ok(
    initial.targets.every(
      (target) => target.status === 'pending' && !target.identity && !target.verification,
    ),
  );
  const original = f.plan.source;
  const input = await f.input();
  const review = await f.service.review(input);
  assert.deepEqual(review.closurePaths, [f.paths.source, f.paths.dependency, f.paths.output]);
  assert.equal(review.reviewedTargets.length, 3);
  assert.ok(
    review.reviewedTargets.every(
      (target) => !('content' in target) && !('source' in target) && !('checks' in target),
    ),
  );
  assert.equal(f.staged.length, 0);
  f.reads.length = 0;
  const result = await f.service.verify({ ...input, reviewedTargets: review.reviewedTargets });
  assert.equal(result.persisted, false);
  assert.equal(result.freshAcceptanceVerified, false);
  assert.equal(result.commitProtection, 'plan-only-cas');
  assert.equal(f.plan.source, original);
  assert.equal(f.staged.length, 1);
  const saved = parseBusinessPlan({ ...f.plan, source: f.staged[0]![0]!.source! })!;
  assert.ok(saved.targets.every((target) => target.status === 'completed'));
  assert.ok(
    saved.targets.every(
      (target) =>
        target.layers.saved === 'passed' &&
        target.layers.structural === 'passed' &&
        target.layers.criteria === 'passed',
    ),
  );
  assert.ok(
    saved.targets.every(
      (target) =>
        target.layers.runtime === 'unverified' && target.layers.published === 'unverified',
    ),
  );
  assert.equal(
    saved.targets.find((target) => target.path === f.paths.output)!.identity!.fileId,
    'out1',
  );
  assert.deepEqual(saved.requirements!.knownIds, ['REQ-1']);
  assert.equal(saved.requirements!.sourceReady, true);
  assert.deepEqual(f.reads, [
    'req1',
    'dep1',
    'out1',
    'req1',
    'dep1',
    'out1',
    'req1',
    'dep1',
    'out1',
  ]);
});

test('verification refuses proof/replacement content before native reads and exact closure cannot shrink', async () => {
  const f = await fixture();
  const input = await f.reviewed();
  f.reads.length = 0;
  await assert.rejects(
    f.service.verify({ ...input, proof: true } as unknown as LocodeBusinessProgressVerifyInput),
    /forbidden/,
  );
  await assert.rejects(
    f.service.verify({
      ...input,
      reviewedTargets: input.reviewedTargets.map((target) => ({
        ...target,
        content: 'replacement',
      })),
    } as unknown as LocodeBusinessProgressVerifyInput),
    /forbidden/,
  );
  await assert.rejects(
    f.service.verify({ ...input, reviewedTargets: input.reviewedTargets.slice(1) }),
    /exactly/,
  );
  await assert.rejects(
    f.service.verify({
      ...input,
      reviewedTargets: [...input.reviewedTargets, input.reviewedTargets[0]!],
    }),
    /exactly/,
  );
  assert.equal(f.reads.length, 0);
  assert.equal(f.staged.length, 0);
});

test('reviewed whole body, native identity and revision changes require review again', async (t) => {
  for (const change of ['body', 'revision', 'remote-id', 'generation'] as const) {
    await t.test(change, async () => {
      const f = await fixture();
      const input = await f.reviewed();
      if (change === 'body') f.bodies.set('out1', 'changed unapproved body');
      if (change === 'revision') f.manifest.nodes[2]!.contentRevision = '3';
      if (change === 'remote-id') {
        f.manifest.nodes[2]!.remoteId = 'out2';
        f.bodies.set('out2', 'approved ready');
      }
      if (change === 'generation') f.manifest.generation = '4';
      await assert.rejects(f.service.verify(input), /changed/);
      assert.equal(f.staged.length, 0);
    });
  }
});

test('a fresh explicit review replaces old native bindings in one verification while retaining history and untouched scope', async (t) => {
  for (const change of ['native-id', 'module', 'requirements'] as const) {
    await t.test(change, async () => {
      const f = await fixture();
      const unselected = '/workspace/unselected.md';
      await f.plans.stage({
        ...(await f.baseline()),
        scope: {
          id: 'future',
          objective: 'Unselected future work',
          targets: [{ path: unselected, checks: [{ pointer: '', contains: 'ready' }] }],
        },
      });
      f.plan.source = f.staged.pop()![0]!.source!;
      const source = JSON.parse(
        /```task-requirements\n([\s\S]*?)\n```/.exec(f.bodies.get('req1')!)![1]!,
      );
      source.requirements.push({ id: 'REQ-FUTURE', criterion: 'Still unallocated', checks: [] });
      const writeSource = () =>
        f.bodies.set(
          'req1',
          '# REQ-1\n```task-requirements\n' + JSON.stringify(source) + '\n```\n',
        );
      writeSource();
      await f.service.verify(await f.reviewed());
      f.plan.source = f.staged.pop()![0]!.source!;
      f.plan.identity.nodeRevision = f.plan.identity.contentRevision = '6';
      const previous = parseBusinessPlan(f.plan)!;
      assert.equal(
        previous.targets.find((target) => target.path === f.paths.output)!.status,
        'completed',
      );

      if (change === 'native-id') {
        f.manifest.nodes[2]!.remoteId = 'out2';
        f.manifest.nodes[2]!.nodeRevision = f.manifest.nodes[2]!.contentRevision = '3';
        f.bodies.set('out2', 'approved ready');
      }
      if (change === 'module') {
        f.modules.set('out1', 'module2');
        f.manifest.nodes[2]!.nodeRevision = '3';
      }
      if (change === 'requirements') {
        source.requirements[0].criterion = 'The revised current output remains ready.';
        source.requirements[0].checks = [
          { target: f.paths.output, pointer: '', contains: 'ready' },
        ];
        writeSource();
        f.manifest.nodes[0]!.contentRevision = '3';
      }

      await f.service.verify(await f.reviewed());
      assert.equal(f.staged.length, 1);
      const saved = parseBusinessPlan({ ...f.plan, source: f.staged[0]![0]!.source! })!;
      const output = saved.targets.find((target) => target.path === f.paths.output)!;
      assert.equal(output.status, 'completed');
      for (const path of [f.paths.source, f.paths.dependency, f.paths.output]) {
        const target = saved.targets.find((item) => item.path === path)!;
        assert.equal(target.status, 'completed');
        assert.equal(target.layers.criteria, 'passed');
        assert.equal(target.layers.runtime, 'unverified');
        assert.deepEqual(
          target.historicalVerification,
          previous.targets.find((item) => item.path === path)!.verification,
        );
      }
      assert.equal(output.identity!.fileId, change === 'native-id' ? 'out2' : 'out1');
      if (change === 'module') assert.equal(output.identity!.moduleId, 'module2');
      if (change === 'requirements')
        assert.notEqual(
          output.verification!.requirements!['REQ-1'],
          previous.targets.find((target) => target.path === f.paths.output)!.verification!
            .requirements!['REQ-1'],
        );
      assert.deepEqual(
        saved.targets.find((target) => target.path === unselected),
        previous.targets.find((target) => target.path === unselected),
      );
      assert.deepEqual(saved.requirements!.knownIds, ['REQ-1', 'REQ-FUTURE']);
      assert.deepEqual(saved.requirements!.rows.find((row) => row.id === 'REQ-FUTURE')!.checks, []);
      const coverage = listBusinessProgress(saved, { kind: 'requirements' }).items as Array<{
        id: string;
        status: string;
      }>;
      assert.equal(coverage.find((row) => row.id === 'REQ-FUTURE')!.status, 'unresolved');
    });
  }
});

test('a changed project generation still cannot reuse a prior-generation native plan', async () => {
  const f = await fixture();
  await f.service.verify(await f.reviewed());
  f.plan.source = f.staged.pop()![0]!.source!;
  f.manifest.generation = f.plan.identity.generation = '4';
  await assert.rejects(f.service.review(await f.input()), /different.*generation/);
  assert.equal(f.staged.length, 0);
});

test('fresh dependency mismatch retains old history without making current criteria pass', async () => {
  const f = await fixture();
  await f.service.verify(await f.reviewed());
  f.plan.source = f.staged.pop()![0]!.source!;
  const previous = parseBusinessPlan(f.plan)!;
  f.bodies.set('dep1', 'approved ready with a changed dependency');
  f.manifest.nodes[1]!.contentRevision = '3';
  await f.service.verify(await f.reviewed());
  const saved = parseBusinessPlan({ ...f.plan, source: f.staged[0]![0]!.source! })!;
  const output = saved.targets.find((target) => target.path === f.paths.output)!;
  assert.equal(output.status, 'in_progress');
  assert.equal(output.verification!.checksPassed, false);
  assert.equal(output.layers.criteria, 'failed');
  assert.deepEqual(
    output.historicalVerification,
    previous.targets.find((target) => target.path === f.paths.output)!.verification,
  );
});

test('a newly reviewed source still invalidates unselected targets whose requirement revisions changed', async () => {
  const f = await fixture();
  const unselected = '/workspace/unselected.md';
  await f.plans.stage({
    ...(await f.baseline()),
    scope: {
      id: 'other',
      objective: 'Separate registered work',
      targets: [{ path: unselected, checks: [{ pointer: '', contains: 'ready' }] }],
    },
  });
  f.plan.source = f.staged.pop()![0]!.source!;
  f.manifest.nodes.push({
    id: 'unselected-node',
    remoteId: 'unselected1',
    type: 'file',
    fileType: 'md',
    name: 'unselected',
    parentId: null,
    nodeRevision: '2',
    contentRevision: '2',
  });
  f.bodies.set('unselected1', 'approved ready');
  const source = JSON.parse(
    /```task-requirements\n([\s\S]*?)\n```/.exec(f.bodies.get('req1')!)![1]!,
  );
  source.requirements.push(
    {
      id: 'REQ-OTHER',
      criterion: 'Other reviewed target',
      checks: [{ target: unselected, pointer: '', contains: 'approved' }],
    },
    { id: 'REQ-FUTURE', criterion: 'Future unallocated work', checks: [] },
  );
  const writeSource = () =>
    f.bodies.set('req1', '# REQ-1\n```task-requirements\n' + JSON.stringify(source) + '\n```\n');
  writeSource();
  const both = { ...(await f.input()), targetPaths: [f.paths.output, unselected] };
  const review = await f.service.review(both);
  await f.service.verify({ ...both, reviewedTargets: review.reviewedTargets });
  f.plan.source = f.staged.pop()![0]!.source!;
  const previous = parseBusinessPlan(f.plan)!;
  assert.equal(previous.targets.find((target) => target.path === unselected)!.status, 'completed');
  source.requirements[1].criterion = 'The revised requirement needs another explicit review.';
  writeSource();
  f.manifest.nodes[0]!.contentRevision = '3';
  f.reads.length = 0;

  await f.service.verify(await f.reviewed());
  const saved = parseBusinessPlan({ ...f.plan, source: f.staged[0]![0]!.source! })!;
  assert.equal(saved.targets.find((target) => target.path === f.paths.output)!.status, 'completed');
  const target = saved.targets.find((item) => item.path === unselected)!;
  assert.equal(target.status, 'in_progress');
  assert.equal(target.verification, undefined);
  assert.equal(target.layers.criteria, 'stale');
  assert.deepEqual(
    target.historicalVerification,
    previous.targets.find((item) => item.path === unselected)!.verification,
  );
  assert.ok(!f.reads.includes('unselected1'));
  assert.deepEqual(saved.requirements!.knownIds, ['REQ-1', 'REQ-OTHER', 'REQ-FUTURE']);
  assert.equal(saved.targets.length, 4);
});

test('a dependency or requirement changed during independent verifier read is caught by the whole-closure fence', async (t) => {
  for (const id of ['dep1', 'req1']) {
    await t.test(id, async () => {
      const f = await fixture();
      const input = await f.reviewed();
      f.reads.length = 0;
      f.onRead((reading) => {
        // Capture of reviewed intent has finished; mutate an earlier member while
        // the separate verifier is reading a later target.
        if (reading === 'out1' && f.reads.length === 6)
          f.bodies.set(id, f.bodies.get(id)! + '\nchanged');
      });
      await assert.rejects(f.service.verify(input), /changed/);
      assert.equal(f.staged.length, 0);
    });
  }
});

test('native snapshot roots with omitted parentId preserve exact paths and verification', async (t) => {
  for (const root of ['/workspace', '/application']) {
    await t.test(root, async () => {
      const f = await fixture(root);
      for (const node of f.manifest.nodes) {
        if (node.parentId === null) delete node.parentId;
      }
      const input = await f.input();
      const review = await f.service.review(input);
      assert.deepEqual(review.closurePaths, [f.paths.source, f.paths.dependency, f.paths.output]);
      const stage = await f.service.verify({ ...input, reviewedTargets: review.reviewedTargets });
      assert.equal(stage.commitProtection, 'plan-only-cas');
      assert.equal(stage.freshAcceptanceVerified, false);
      assert.equal(f.staged.length, 1);
    });
  }
});

test('native exact path matching rejects ambiguity, missing/foreign manifest and moving a target', async (t) => {
  for (const change of [
    'duplicate-path',
    'duplicate-remote',
    'move',
    'foreign-app',
    'missing-parent',
    'blank-parent',
    'invalid-parent',
    'undefined-parent',
  ]) {
    await t.test(change, async () => {
      const f = await fixture();
      if (change === 'duplicate-path')
        f.manifest.nodes.push({ ...f.manifest.nodes[2]!, id: 'second', remoteId: 'second' });
      if (change === 'duplicate-remote')
        f.manifest.nodes.push({ ...f.manifest.nodes[2]!, id: 'second', name: 'other' });
      if (change === 'move') f.manifest.nodes[2]!.name = 'moved';
      if (change === 'foreign-app') f.manifest.applicationId = 'other-app';
      if (change === 'missing-parent') f.manifest.nodes[2]!.parentId = 'missing';
      if (change === 'blank-parent') f.manifest.nodes[2]!.parentId = '';
      if (change === 'invalid-parent') f.manifest.nodes[2]!.parentId = false;
      if (change === 'undefined-parent') f.manifest.nodes[2]!.parentId = undefined;
      await assert.rejects(f.service.review(await f.input()), /unique|duplicate|changed|parent/);
      assert.equal(f.staged.length, 0);
    });
  }
});

test('a malformed requirement source or failed registered predicate never becomes acceptance', async (t) => {
  for (const change of ['requirements', 'predicate']) {
    await t.test(change, async () => {
      const f = await fixture();
      if (change === 'requirements')
        f.bodies.set('req1', 'REQ-1 without the required machine block');
      else f.bodies.set('out1', 'unapproved content that differs from dependency');
      const result = await f.service.verify(await f.reviewed());
      assert.equal(result.freshAcceptanceVerified, false);
      const saved = parseBusinessPlan({ ...f.plan, source: f.staged[0]![0]!.source! })!;
      assert.equal(saved.targets.length, 3);
      assert.notEqual(
        saved.targets.find((target) => target.path === f.paths.output)!.status,
        'completed',
      );
      assert.equal(
        saved.targets.find((target) => target.path === f.paths.output)!.layers.runtime,
        'unverified',
      );
      if (change === 'requirements') assert.match(saved.requirements!.error!, /task-requirements/);
    });
  }
});

test('plan CAS is rechecked after native verification, and abort dispatches no stage', async (t) => {
  await t.test('changed plan', async () => {
    const f = await fixture();
    const input = await f.reviewed();
    f.reads.length = 0;
    f.onRead(() => {
      if (f.reads.length === 8) f.plan.source += '\nConcurrent plan edit';
    });
    await assert.rejects(f.service.verify(input), /baseline|changed/i);
    assert.equal(f.staged.length, 0);
  });
  await t.test('aborted', async () => {
    const f = await fixture();
    const input = await f.reviewed();
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(f.service.verify(input, controller.signal), /abort/i);
    assert.equal(f.staged.length, 0);
  });
  await t.test('aborted during the final plan read', async () => {
    const f = await fixture();
    const input = await f.reviewed();
    const controller = new AbortController();
    let reads = 0;
    f.onPlanRead(() => {
      if (++reads === 2) controller.abort();
    });
    await assert.rejects(f.service.verify(input, controller.signal), /abort/i);
    assert.equal(reads, 2);
    assert.equal(f.staged.length, 0);
  });
});

test('current application-root paths verify without treating them as workspace aliases', async () => {
  const f = await fixture('/B15_20261010_UserD');
  await f.service.verify(await f.reviewed());
  const saved = parseBusinessPlan({ ...f.plan, source: f.staged[0]![0]!.source! })!;
  assert.equal(saved.targets.find((target) => target.path === f.paths.output)!.status, 'completed');
  assert.equal(
    saved.targets.find((target) => target.path === f.paths.output)!.identity!.fileId,
    'out1',
  );
});

test('two registered paths cannot count the same native file twice', async () => {
  const f = await fixture();
  await f.plans.stage({
    ...(await f.baseline()),
    scope: {
      id: 'alias',
      objective: 'A second display path',
      targets: [{ path: '/output.md', checks: [{ pointer: '', contains: 'approved' }] }],
    },
  });
  f.plan.source = f.staged.pop()![0]!.source!;
  await assert.rejects(
    f.service.review({ ...(await f.baseline()), targetPaths: [f.paths.output, '/output.md'] }),
    /alias/,
  );
  assert.equal(f.staged.length, 0);
});

test('capability-unavailable blocked target can be verified, while a genuine blocker or concern remains', async (t) => {
  for (const kind of ['unavailable', 'external-blocker', 'concern']) {
    await t.test(kind, async () => {
      const f = await fixture();
      if (kind === 'unavailable') {
        // A previously verified dependency closure permits a persisted unavailable
        // target observation without contradicting the native dependency ledger.
        await f.service.verify(await f.reviewed());
        f.plan.source = f.staged.pop()![0]!.source!;
      }
      changePlan(f, (batch) => {
        const target = batch.items.find((item) => item.path === f.paths.output)!;
        if (kind === 'concern') target.concern = 'Needs an explicit domain decision.';
        else {
          target.status = 'blocked';
          target.blocker =
            kind === 'unavailable'
              ? 'No host verifier yet.'
              : 'Waiting for the approved domain decision.';
        }
        if (kind === 'unavailable')
          target.verification = {
            ...target.verification,
            saved: false,
            valid: false,
            checksPassed: false,
            readback: 'unknown',
            unavailable: true,
            checkedAt: 1,
            details: [],
          };
      });
      await f.service.verify(await f.reviewed());
      const saved = parseBusinessPlan({ ...f.plan, source: f.staged[0]![0]!.source! })!;
      const target = saved.targets.find((item) => item.path === f.paths.output)!;
      if (kind === 'unavailable') {
        assert.equal(target.status, 'completed');
        assert.equal(target.blocker, undefined);
      } else {
        assert.notEqual(target.status, 'completed');
        assert.ok(target.blocker || target.concern);
      }
    });
  }
});

test('fresh requirement references must be registered, and an unassigned target cannot self-verify criteria', async (t) => {
  for (const kind of [
    'unregistered-reference',
    'unassigned',
    'missing-known-row',
    'other-unassigned-row',
  ]) {
    await t.test(kind, async () => {
      const f = await fixture();
      const rows = [
        {
          id: 'REQ-1',
          criterion: 'Reviewed criteria',
          checks:
            kind === 'unassigned'
              ? []
              : [
                  kind === 'unregistered-reference'
                    ? {
                        target: f.paths.output,
                        pointer: '',
                        equalsFrom: { target: f.paths.source, pointer: '' },
                      }
                    : { target: f.paths.output, pointer: '', contains: 'approved' },
                ],
        },
      ];
      if (kind === 'other-unassigned-row')
        rows.push({ id: 'REQ-OTHER', criterion: 'Still unresolved future work', checks: [] });
      if (kind === 'missing-known-row') {
        changePlan(f, (batch) => {
          batch.requirements!.knownIds = ['OLD-REQ'];
        });
      }
      f.bodies.set(
        'req1',
        '# REQ-1\n```task-requirements\n' + JSON.stringify({ requirements: rows }) + '\n```\n',
      );
      const input = await f.reviewed();
      if (kind === 'unregistered-reference' || kind === 'missing-known-row') {
        await assert.rejects(f.service.verify(input), /registered dependency|fresh verification/);
        assert.equal(f.staged.length, 0);
        if (kind === 'missing-known-row')
          assert.deepEqual(parseBusinessPlan(f.plan)!.requirements!.knownIds, ['OLD-REQ']);
      } else {
        await f.service.verify(input);
        const saved = parseBusinessPlan({ ...f.plan, source: f.staged[0]![0]!.source! })!;
        assert.equal(saved.targets.length, 3);
        const target = saved.targets.find((item) => item.path === f.paths.output)!;
        if (kind === 'other-unassigned-row') {
          assert.equal(target.status, 'completed');
          assert.deepEqual(saved.requirements!.knownIds, ['REQ-1', 'REQ-OTHER']);
          assert.deepEqual(
            saved.requirements!.rows.find((row) => row.id === 'REQ-OTHER')!.checks,
            [],
          );
        } else {
          assert.equal(target.status, 'in_progress');
          assert.equal(target.verification!.checksPassed, false);
          assert.equal(target.historicalVerification, undefined);
          if (kind === 'missing-known-row')
            assert.deepEqual(saved.requirements!.knownIds, ['OLD-REQ', 'REQ-1']);
        }
      }
    });
  }
});

test('existing database URI verification uses complete registered structures and independently fences the reviewed digest', async () => {
  const f = await fixture();
  const path = 'locode-db://metadata/db1/table1';
  const database = {
    resourceId: 'db1',
    tableId: 'table1',
    layer: 'metadata',
    columns: [{ columnName: 'ID', fieldType: 'string' }],
    relations: [],
    tableProperties: { accessType: 'R' },
    unverified: [],
  };
  let dbReads = 0;
  f.artifacts.readDatabaseVerification = async () => {
    dbReads++;
    return structuredClone(database) as unknown as Awaited<
      ReturnType<LocodeArtifactService['readDatabaseVerification']>
    >;
  };
  await f.plans.stage({
    ...(await f.baseline()),
    scope: {
      id: 'database',
      objective: 'Verify complete metadata',
      targets: [
        {
          path,
          checks: [
            { pointer: '/columns', equals: database.columns },
            { pointer: '/relations', equals: [] },
            { pointer: '/tableProperties', equals: database.tableProperties },
          ],
        },
      ],
    },
  });
  f.plan.source = f.staged.pop()![0]!.source!;
  f.bodies.set(
    'req1',
    '# REQ-1 REQ-DB\n```task-requirements\n' +
      JSON.stringify({
        requirements: [
          {
            id: 'REQ-DB',
            criterion: 'Complete database metadata',
            checks: [{ target: path, pointer: '/columns', equals: database.columns }],
          },
        ],
      }) +
      '\n```\n',
  );
  const input = { ...(await f.baseline()), targetPaths: [path] };
  const review = await f.service.review(input);
  assert.equal(review.reviewedTargets[1]!.kind, 'database');
  assert.equal('nodeRevision' in review.reviewedTargets[1]!, false);
  await f.service.verify({ ...input, reviewedTargets: review.reviewedTargets });
  assert.equal(dbReads, 5);
  const saved = parseBusinessPlan({ ...f.plan, source: f.staged[0]![0]!.source! })!;
  assert.equal(saved.targets.find((target) => target.path === path)!.status, 'completed');
  assert.equal(saved.targets.find((target) => target.path === path)!.identity!.resourceId, 'db1');
  database.columns.push({ columnName: 'OTHER', fieldType: 'string' });
  await assert.rejects(
    f.service.verify({ ...input, reviewedTargets: review.reviewedTargets }),
    /changed/,
  );
  assert.equal(f.staged.length, 1);
});
