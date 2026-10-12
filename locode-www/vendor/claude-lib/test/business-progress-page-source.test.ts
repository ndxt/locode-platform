import { expect, it } from 'vitest';
import {
  cloneBusinessProgressRuntimeCase,
  createBusinessProgressPageHostCapture,
  savedTestRunEvidence,
  type BusinessProgressEvidenceBinding,
  type BusinessProgressHostReceipt,
  type BusinessProgressSavedTestRun,
  type BusinessProgressMountedPageObservation,
} from '../packages/core/src/runtime/businessProgressEvidence.js';

function fixture(patch: Partial<BusinessProgressMountedPageObservation> = {}) {
  const expected: BusinessProgressEvidenceBinding = {
    applicationId: 'app',
    generation: '9',
    target: '/workspace/orders.page.json',
    identity: { applicationId: 'app', generation: '9', fileId: 'page', fileType: 'page' },
    fingerprint: 'identity+implementation',
    requirements: { REQ: 'requirement' },
    dependencies: {},
    requirementSource: { fileId: 'requirement', fingerprint: 'requirements-source' },
  };
  const host: BusinessProgressHostReceipt = {
    origin: 'platform-host',
    sourceId: '4',
    startedAt: 10,
    completedAt: 100,
    before: {
      ...structuredClone(expected),
      runtimeSource: { fingerprint: 'body', caseFingerprints: { case: 'definition' } },
    },
    after: {
      ...structuredClone(expected),
      runtimeSource: { fingerprint: 'body', caseFingerprints: { case: 'definition' } },
    },
  };
  const run: BusinessProgressSavedTestRun = {
    status: 'completed',
    runId: 4,
    requiredCaseIds: ['case'],
    cases: [
      {
        caseId: 'case',
        applicationId: 'app',
        targetFileId: 'page',
        targetFileType: 'page',
        kind: 'page',
        executor: 'page-host',
        outcome: 'completed',
        executedTargetFileIds: ['page'],
        runId: 4,
        startedAt: 20,
        completedAt: 90,
        expectedAssertions: 1,
        pageSteps: 1,
        result: {
          status: 'passed',
          duration: 70,
          assertionResults: [{ name: 'Actual state', passed: true }],
          requestLogs: [],
        },
      },
    ],
  };
  const capture = createBusinessProgressPageHostCapture();
  const actualResult = {};
  capture.observe(actualResult, {
    applicationId: 'app',
    generation: '9',
    nativeFileId: 'page',
    fileType: 'page',
    sourceFingerprint: 'body',
    definitionFingerprint: 'definition',
    runId: 4,
    startedAt: 25,
    completedAt: 85,
    ...patch,
  });
  capture.capture(actualResult, run.cases[0]!);
  return { expected, host, run, capture, actualResult };
}

it('requires both fresh body/case fingerprints and preserves only the exact current host receipt through store cloning', () => {
  const f = fixture();
  expect(savedTestRunEvidence(f.expected, f.host, f.run).state).toBe('passed');
  f.run.cases[0] = cloneBusinessProgressRuntimeCase(f.run.cases[0]!);
  expect(savedTestRunEvidence(f.expected, f.host, f.run).state).toBe('passed');
  const historical = JSON.parse(JSON.stringify(f.run));
  expect(() => savedTestRunEvidence(f.expected, f.host, historical)).toThrow(/trusted mounted/);
  f.run.cases[0] = structuredClone(f.run.cases[0]!);
  expect(() => savedTestRunEvidence(f.expected, f.host, f.run)).toThrow(/trusted mounted/);
});

it('does not create or upgrade provenance from an unobserved passed object or a tampered receipt', () => {
  const f = fixture();
  const forged = structuredClone(f.run.cases[0]!);
  f.capture.capture({}, forged);
  expect(forged.outcome).toBe('unavailable');
  forged.outcome = 'completed';
  f.run.cases[0] = cloneBusinessProgressRuntimeCase(forged);
  expect(() => savedTestRunEvidence(f.expected, f.host, f.run)).toThrow(/trusted mounted/);
  const current = fixture();
  current.run.cases[0]!.result.duration = 1;
  current.run.cases[0] = cloneBusinessProgressRuntimeCase(current.run.cases[0]!);
  expect(() => savedTestRunEvidence(current.expected, current.host, current.run)).toThrow(
    /trusted mounted/,
  );
});

it.each([
  { generation: '10' },
  { nativeFileId: 'other' },
  { applicationId: 'other' },
  { fileType: 'mobile' as const },
  { runId: 3 },
  { startedAt: 1 },
  { completedAt: 101 },
])('rejects cross-owner/epoch/run/interval observations %j', (patch) => {
  const f = fixture(patch);
  expect(() => savedTestRunEvidence(f.expected, f.host, f.run)).toThrow(
    /owner|generation|interval|run/,
  );
});

it.each(['before', 'after'] as const)(
  'rejects different or missing fresh %s implementation/case source, without shrinking selection',
  (side) => {
    for (const type of ['body', 'case', 'missing', 'selection']) {
      const f = fixture();
      if (type === 'body') f.host[side].runtimeSource!.fingerprint = 'different-body';
      if (type === 'case')
        f.host[side].runtimeSource!.caseFingerprints.case = 'different-definition';
      if (type === 'missing') delete f.host[side].runtimeSource;
      if (type === 'selection')
        f.host[side].runtimeSource!.caseFingerprints.unexecuted = 'other-definition';
      expect(() => savedTestRunEvidence(f.expected, f.host, f.run)).toThrow(
        /implementation|selection/,
      );
    }
  },
);

it.each(['before', 'after'] as const)(
  'requires the actually loaded Gateway definition to match every fresh %s native dependency',
  (side) => {
    for (const mismatch of ['none', 'changed', 'missing']) {
      const f = fixture({ gatewayFingerprints: { gateway: 'actual-gateway-body' } });
      f.expected.dependencies = { '/workspace/call.api.json': 'gateway-native-version' };
      f.expected.dependencyFileIds = { '/workspace/call.api.json': 'gateway' };
      for (const position of ['before', 'after'] as const) {
        f.host[position].dependencies = structuredClone(f.expected.dependencies);
        f.host[position].dependencyFileIds = structuredClone(f.expected.dependencyFileIds);
        f.host[position].runtimeSource!.dependencyFingerprints = {
          gateway: 'actual-gateway-body',
        };
      }
      f.run.cases[0]!.executedTargetFileIds.push('gateway');
      f.capture.capture(f.actualResult, f.run.cases[0]!);
      if (mismatch === 'changed')
        f.host[side].runtimeSource!.dependencyFingerprints!.gateway = 'different-native-route';
      if (mismatch === 'missing') delete f.host[side].runtimeSource!.dependencyFingerprints;
      if (mismatch === 'none')
        expect(savedTestRunEvidence(f.expected, f.host, f.run).state).toBe('passed');
      else expect(() => savedTestRunEvidence(f.expected, f.host, f.run)).toThrow(/loaded Gateway/);
    }
  },
);
