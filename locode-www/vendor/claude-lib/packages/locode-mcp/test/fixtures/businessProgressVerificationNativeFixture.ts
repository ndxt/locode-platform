import assert from 'node:assert/strict';
import type { LocodeArtifactService } from '../../src/artifactService.js';
import { artifactDiffDigest } from '../../src/artifactDiff.js';
import {
  LocodeBusinessProgressService,
  parseBusinessPlan,
  type LocodeBusinessPlanSnapshot,
} from '../../src/businessProgressService.js';
import {
  LocodeBusinessProgressVerificationService,
  type LocodeBusinessProgressReviewInput,
  type LocodeBusinessProgressVerificationManifest,
  type LocodeBusinessProgressVerifyInput,
} from '../../src/businessProgressVerificationService.js';
import type { LocodeArtifactInput, LocodeStageResult } from '../../src/types.js';

export type MockProgressFixtureMode = 'normal' | 'unknown-stage';
export interface MockProgressFixtureEvent {
  method: string;
  input?: unknown;
  artifacts?: LocodeArtifactInput[];
}

// Only native I/O and stage storage are mocked. Planning, closure capture,
// independent verification and projection use the production implementations.
// This is protocol regression evidence, not live platform acceptance.
export async function createMockNativeProgressFixture(
  mode: MockProgressFixtureMode = 'normal',
  emit?: (event: MockProgressFixtureEvent) => void,
) {
  const applicationId = 'protocol-fixture-app';
  const paths = {
    requirements: '/workspace/requirements.md',
    dependency: '/workspace/dependency.md',
    output: '/workspace/output.md',
  };
  const plan: LocodeBusinessPlanSnapshot = {
    name: 'Protocol fixture plan',
    source: '# Protocol fixture plan\nPreserve these human notes.\n',
    identity: {
      applicationId,
      planDocId: 'plan1',
      generation: '3',
      nodeRevision: '4',
      contentRevision: '4',
    },
  };
  const bodies = new Map([
    [
      'req1',
      '# Requirements\n```task-requirements\n' +
        JSON.stringify({
          requirements: [
            {
              id: 'REQ-1',
              criterion: 'Output is approved and matches its registered dependency.',
              checks: [{ target: paths.output, pointer: '', contains: 'approved' }],
            },
          ],
        }) +
        '\n```\n',
    ],
    ['dep1', 'approved ready'],
    ['out1', 'approved ready'],
  ]);
  const manifest: LocodeBusinessProgressVerificationManifest = {
    applicationId,
    generation: '3',
    nodes: ['requirements', 'dependency', 'output'].map((name, index) => ({
      id: `${name}-node`,
      remoteId: ['req1', 'dep1', 'out1'][index],
      type: 'file',
      fileType: 'md',
      name,
      parentId: null,
      nodeRevision: '2',
      contentRevision: '2',
    })),
  };
  const events: MockProgressFixtureEvent[] = [];
  const staged: LocodeArtifactInput[][] = [];
  let initialized = false;
  const record = (event: MockProgressFixtureEvent) => {
    if (!initialized) return;
    const copied = structuredClone(event);
    events.push(copied);
    emit?.(copied);
  };
  const plans = new LocodeBusinessProgressService({
    applicationId,
    listPlans: async () => [structuredClone(plan)],
    readPlan: async (id) => {
      assert.equal(id, plan.identity.planDocId);
      return structuredClone(plan);
    },
    stageArtifacts: async (artifacts) => {
      staged.push(structuredClone(artifacts));
      record({ method: 'stage', artifacts });
      if (initialized && mode === 'unknown-stage')
        throw new Error('Mock stage receipt unknown; retain protocol-stage-1 and read back.');
      return {
        ok: true,
        issues: [],
        stageId: 'protocol-stage-1',
        artifacts: artifacts.map((artifact, artifactIndex) => ({
          artifactIndex,
          fileType: artifact.fileType,
          fileId: artifact.fileId!,
          name: artifact.name!,
          operation: 'update' as const,
        })),
      } satisfies LocodeStageResult;
    },
  });
  const baseline = async () => ({
    planDocId: plan.identity.planDocId,
    expectedGeneration: plan.identity.generation,
    expectedNodeRevision: plan.identity.nodeRevision,
    expectedContentRevision: plan.identity.contentRevision,
    expectedDigest: await artifactDiffDigest(plan.source),
  });

  // Bootstrap exclusively through the public planning-only operation. The fake
  // native store persists that output; no ledger, verification or proof is seeded.
  await plans.stage({
    ...(await baseline()),
    requirementsSource: paths.requirements,
    scope: {
      id: 'phase1',
      objective: 'Verify one output with its complete registered closure',
      targets: [
        { path: paths.requirements, checks: [{ pointer: '', contains: 'REQ-1' }] },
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
  initialized = true;
  const initial = parseBusinessPlan(plan)!;
  assert.ok(
    initial.targets.every(
      (target) =>
        target.status === 'pending' &&
        !target.identity &&
        !target.verification &&
        target.evidence.length === 0,
    ),
  );

  const forbidden = (method: string) => async () => {
    record({ method });
    throw new Error(`Protocol observation must not dispatch ${method}.`);
  };
  const service = {
    applicationId,
    observedProjectGeneration: () => manifest.generation,
    readFile: async (input: { fileId?: string; fileType?: string; path?: string }) => {
      assert.equal(input.path, undefined, 'Read by exact native ID, never cached display path.');
      assert.equal(input.fileType, 'md');
      assert.ok(input.fileId && bodies.has(input.fileId));
      record({ method: 'native_read', input });
      return {
        ref: {
          fileId: input.fileId,
          fileType: 'md',
          name: input.fileId,
          raw: {
            applicationId,
            generation: manifest.generation,
            nodeRevision: '2',
            contentRevision: '2',
          },
        },
        source: bodies.get(input.fileId)!,
      };
    },
    readBusinessProgress: async (input: Parameters<LocodeBusinessProgressService['read']>[0]) => {
      record({ method: 'progress_read', input });
      return plans.read(input);
    },
    reviewBusinessProgress: async (
      input: LocodeBusinessProgressReviewInput,
      signal?: AbortSignal,
    ) => {
      record({ method: 'progress_review', input });
      return verification.review(input, signal);
    },
    verifyBusinessProgress: async (
      input: LocodeBusinessProgressVerifyInput,
      signal?: AbortSignal,
    ) => {
      record({ method: 'progress_verify', input });
      return verification.verify(input, signal);
    },
    recordMcpHeartbeat: async () => undefined,
    commitStage: forbidden('commit'),
    runGateway: forbidden('gateway_run'),
    runSavedTestCases: forbidden('saved_tests_run'),
  } as unknown as LocodeArtifactService;
  const verification = new LocodeBusinessProgressVerificationService({
    applicationId,
    plans,
    artifacts: service,
    readManifest: async () => structuredClone(manifest),
  });
  return { service, plan, paths, events, staged, baseline, initial };
}
