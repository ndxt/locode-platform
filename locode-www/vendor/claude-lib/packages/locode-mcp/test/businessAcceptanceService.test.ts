import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeBusinessAcceptanceService } from '../src/businessAcceptanceService.js';
import type {
  BusinessProgressApprovalExpectation,
  BusinessProgressApprovalReadback,
  BusinessProgressArtifactPublication,
  BusinessProgressArtifactPublicationReview,
  BusinessProgressDatabasePublication,
  BusinessProgressEvidenceBinding,
  BusinessProgressSavedTestRun,
} from '@local/claude-code-agent-core/browser';

function binding(): BusinessProgressEvidenceBinding {
  return {
    applicationId: 'app-1',
    generation: '3',
    target: '/workspace/order.api.json',
    identity: { fileId: 'api-1', fileType: 'api' },
    fingerprint: 'api-v1',
    requirements: { 'REQ-1': 'req-v1' },
    dependencies: { 'db-target': 'db-v1' },
    requirementSource: { fileId: 'requirements-1', fingerprint: 'requirements-v1' },
  };
}

function fixture(expected = binding()) {
  let reads = 0;
  let times = 0;
  const current = structuredClone(expected);
  const service = new LocodeBusinessAcceptanceService({
    readFreshBinding: async (target) => {
      assert.equal(target, expected.target);
      reads++;
      return structuredClone(current);
    },
    now: () => (++times === 1 ? 1000 : 2000),
  });
  return { service, expected, current, reads: () => reads };
}

function runtimeRun(): BusinessProgressSavedTestRun {
  return {
    status: 'completed',
    runId: 100,
    requiredCaseIds: ['case-1'],
    cases: [
      {
        caseId: 'case-1',
        applicationId: 'app-1',
        targetFileId: 'api-1',
        targetFileType: 'api',
        kind: 'api',
        executor: 'api-remote',
        outcome: 'completed',
        executedTargetFileIds: ['api-1'],
        runId: 100,
        startedAt: 1100,
        completedAt: 1900,
        expectedAssertions: 1,
        result: {
          status: 'passed',
          duration: 800,
          requestLogs: [{ status: 200 }],
          assertionResults: [{ name: 'Persisted result readback', passed: true }],
        },
      },
    ],
  };
}

test('runs the provided native executor once and binds evidence to two fresh host reads', async () => {
  const f = fixture();
  let calls = 0;
  const actual = runtimeRun();
  const result = await f.service.executeSavedRuntimeTests(f.expected, async () => {
    calls++;
    return actual;
  });
  assert.equal(calls, 1);
  assert.equal(f.reads(), 2);
  assert.equal(result.result, actual);
  assert.equal(result.acceptance.state, 'verified');
  assert.equal(result.evidence?.source, 'test-run');
  assert.equal(result.evidence?.evidenceId, '100');
  assert.equal(result.callbackInvoked, true);
  assert.equal(result.automaticRetryAllowed, false);
  assert.deepEqual(result.observation?.nativeIdentity, f.expected.identity);
});

test('one multi-target host invocation proves each fresh target independently and records changed metadata revisions', async () => {
  const first = binding();
  first.storageRevision = { nodeRevision: '1', contentRevision: '1' };
  const second = structuredClone(first);
  second.target = '/workspace/other.api.json';
  second.identity.fileId = 'api-2';
  second.fingerprint = 'api-2-v1';
  const current = new Map([first, second].map((item) => [item.target, structuredClone(item)]));
  const reads: string[] = [];
  let time = 0;
  const service = new LocodeBusinessAcceptanceService({
    readFreshBinding: async (target) => {
      reads.push(target);
      return structuredClone(current.get(target)!);
    },
    now: () => (++time === 1 ? 1000 : 2000),
  });
  const one = runtimeRun();
  const two = runtimeRun();
  two.cases[0]!.targetFileId = 'api-2';
  two.cases[0]!.executedTargetFileIds = ['api-2'];
  let executions = 0;
  const result = await service.executeSavedRuntimeTestBatch(
    [first, second],
    async () => {
      executions++;
      for (const value of current.values())
        value.storageRevision = { nodeRevision: '2', contentRevision: '2' };
      return { one, two };
    },
    (actual, expected) => (expected.target === first.target ? actual.one : actual.two),
  );
  assert.equal(executions, 1);
  assert.equal(reads.length, 4);
  assert.deepEqual(
    result.targets.map((item) => item.acceptance.evidence?.state),
    ['passed', 'passed'],
  );
  assert.deepEqual(result.targets[0]!.acceptance.observation?.storageBefore, first.storageRevision);
  assert.deepEqual(result.targets[0]!.acceptance.observation?.storageAfter, {
    nodeRevision: '2',
    contentRevision: '2',
  });
});

test('missing before binding and changed after binding withhold only their proof and never prevent or replay the authorized batch', async () => {
  for (const missing of [true, false]) {
    const f = fixture();
    if (missing) f.current.fingerprint = 'new-implementation';
    let executions = 0;
    const result = await f.service.executeSavedRuntimeTestBatch(
      [f.expected],
      async () => {
        executions++;
        if (!missing) f.current.dependencies['db-target'] = 'changed-database';
        return runtimeRun();
      },
      (actual) => actual,
    );
    assert.equal(executions, 1);
    assert.equal(result.targets[0]!.acceptance.callbackInvoked, true);
    assert.equal(result.targets[0]!.acceptance.automaticRetryAllowed, false);
    assert.equal(result.targets[0]!.acceptance.evidence, undefined);
    assert.equal(result.targets[0]!.acceptance.acceptance.state, 'unverified');
  }
});

test('a multi-target transport error propagates without rerunning or producing partial acceptance', async () => {
  const f = fixture();
  let executions = 0;
  await assert.rejects(
    f.service.executeSavedRuntimeTestBatch(
      [f.expected],
      async () => {
        executions++;
        throw new Error('business response may be lost after delivery');
      },
      () => runtimeRun(),
    ),
    /business response/,
  );
  assert.equal(executions, 1);
  assert.equal(f.reads(), 1);
});

test('rejects stale target, source, requirement and dependency versions before invoking any callback', async () => {
  for (const mutate of [
    (value: BusinessProgressEvidenceBinding) => (value.fingerprint = 'api-v2'),
    (value: BusinessProgressEvidenceBinding) => (value.generation = '4'),
    (value: BusinessProgressEvidenceBinding) => (value.requirements['REQ-1'] = 'req-v2'),
    (value: BusinessProgressEvidenceBinding) => (value.dependencies['db-target'] = 'db-v2'),
    (value: BusinessProgressEvidenceBinding) =>
      (value.requirementSource!.fingerprint = 'requirements-v2'),
  ]) {
    const f = fixture();
    mutate(f.current);
    let calls = 0;
    const result = await f.service.executeSavedRuntimeTests(f.expected, async () => {
      calls++;
      return runtimeRun();
    });
    assert.equal(calls, 0);
    assert.equal(result.callbackInvoked, false);
    assert.equal(result.acceptance.state, 'unverified');
    assert.equal(result.evidence, undefined);
    assert.match(result.acceptance.reason!, /changed before execution/);
  }
});

test('rejects changed versions after a single execution without replaying or claiming current acceptance', async () => {
  const f = fixture();
  let calls = 0;
  const actual = runtimeRun();
  const result = await f.service.executeSavedRuntimeTests(f.expected, async () => {
    calls++;
    f.current.dependencies['db-target'] = 'db-v2';
    return actual;
  });
  assert.equal(calls, 1);
  assert.equal(result.result, actual);
  assert.equal(result.acceptance.state, 'unverified');
  assert.equal(result.evidence, undefined);
  assert.equal(result.observation, undefined);
  assert.equal(result.automaticRetryAllowed, false);
});

test('a callback transport error may already have written and never causes an automatic second invocation', async () => {
  const f = fixture();
  let calls = 0;
  const result = await f.service.executeSavedRuntimeTests(f.expected, async () => {
    calls++;
    throw new Error('transport lost after a possible business write');
  });
  assert.equal(calls, 1);
  assert.equal(f.reads(), 1);
  assert.equal(result.acceptance.state, 'unknown');
  assert.equal(result.callbackInvoked, true);
  assert.equal(result.automaticRetryAllowed, false);
  assert.equal(result.evidence, undefined);
  assert.equal(result.result, undefined);
});

test('missing before readback prevents execution, while missing after readback preserves the unknown native result', async () => {
  for (const failedRead of [1, 2]) {
    let reads = 0;
    let calls = 0;
    const expected = binding();
    const service = new LocodeBusinessAcceptanceService({
      readFreshBinding: async () => {
        if (++reads === failedRead) throw new Error('native read unavailable');
        return expected;
      },
      now: () => 1000,
    });
    const actual = runtimeRun();
    const result = await service.executeSavedRuntimeTests(expected, async () => {
      calls++;
      return actual;
    });
    assert.equal(calls, failedRead === 1 ? 0 : 1);
    assert.equal(result.acceptance.state, failedRead === 1 ? 'unverified' : 'unknown');
    assert.equal(result.result, failedRead === 1 ? undefined : actual);
    assert.equal(result.evidence, undefined);
  }
});

test('preserves completed native failures while denying unknown/skipped/static or old lastRun evidence', async () => {
  for (const mutate of [
    (value: BusinessProgressSavedTestRun) => (value.status = 'timeout'),
    (value: BusinessProgressSavedTestRun) => (value.cases[0]!.outcome = 'unknown'),
    (value: BusinessProgressSavedTestRun) => (value.cases[0]!.executor = 'api-sandbox'),
    (value: BusinessProgressSavedTestRun) => (value.cases[0]!.kind = 'api-static'),
    (value: BusinessProgressSavedTestRun) => (value.cases[0]!.result.status = 'skipped'),
    (value: BusinessProgressSavedTestRun) => (value.cases[0]!.runId = 99),
  ]) {
    const f = fixture();
    const actual = runtimeRun();
    mutate(actual);
    const result = await f.service.executeSavedRuntimeTests(f.expected, async () => actual);
    assert.equal(result.result, actual);
    assert.notEqual(result.acceptance.state, 'verified');
    assert.equal(result.evidence, undefined);
    assert.equal(result.automaticRetryAllowed, false);
  }
  const f = fixture();
  const actual = runtimeRun();
  actual.cases[0]!.result.status = 'failed';
  actual.cases[0]!.result.assertionResults[0]!.passed = false;
  const result = await f.service.executeSavedRuntimeTests(f.expected, async () => actual);
  assert.equal(result.acceptance.state, 'unverified');
  assert.equal(result.evidence?.state, 'failed');
});

function artifactReview(): BusinessProgressArtifactPublicationReview {
  return {
    fileId: 'api-1',
    fileType: 'api',
    confirmPublish: true,
    expectedDraftDigest: 'native-draft-digest',
    expectedPublicationRevision: '10',
  };
}

function publication(): BusinessProgressArtifactPublication {
  return {
    ok: true,
    fileId: 'api-1',
    fileType: 'api',
    writeAttempted: true,
    requiresConfirmation: false,
    readback: 'observed',
    acknowledgment: 'observed',
    validation: { ok: true, issues: [] },
    runtimeAcceptance: 'unverified',
    status: {
      status: 'published',
      hasPublishedVersion: true,
      draftDigest: 'native-draft-digest',
      publishedDigest: 'native-draft-digest',
      contentRevision: '10',
    },
  };
}

test('generic publication creates an explicitly local host observation with native identity, never a fake platform operation ID', async () => {
  const f = fixture();
  const result = await f.service.observeArtifactPublication(
    f.expected,
    artifactReview(),
    async () => publication(),
  );
  assert.equal(result.acceptance.state, 'verified');
  assert.equal(result.evidence?.layer, 'published');
  assert.match(result.evidence!.evidenceId, /^host-publication-observation:\/\/api\//);
  assert.equal(result.observation?.origin, 'platform-host');
  assert.deepEqual(result.observation?.nativeIdentity, f.expected.identity);
  assert.equal(result.observation?.generation, '3');
  assert.equal(result.evidence?.fingerprint, 'api-v1');
});

test('publication preview/static validation creates no proof and unknown publication readback remains unknown', async () => {
  const f = fixture();
  const reviewed = artifactReview();
  reviewed.confirmPublish = false;
  const preview = publication();
  preview.status!.status = 'unpublished';
  preview.status!.hasPublishedVersion = false;
  preview.status!.publishedDigest = null;
  preview.requiresConfirmation = true;
  preview.writeAttempted = false;
  const result = await f.service.observeArtifactPublication(
    f.expected,
    reviewed,
    async () => preview,
  );
  assert.equal(result.acceptance.state, 'unverified');
  assert.equal(result.evidence, undefined);
  assert.equal(result.result, preview);
  const next = fixture();
  const unknown = publication();
  unknown.ok = false;
  unknown.readback = 'unknown';
  delete unknown.status;
  const uncertain = await next.service.observeArtifactPublication(
    next.expected,
    artifactReview(),
    async () => unknown,
  );
  assert.equal(uncertain.acceptance.state, 'unknown');
  assert.equal(uncertain.evidence, undefined);
});

test('matching fresh publication can reconcile a lost POST acknowledgment without a replay', async () => {
  const f = fixture();
  let calls = 0;
  const actual = publication();
  actual.acknowledgment = 'unknown';
  const result = await f.service.observeArtifactPublication(
    f.expected,
    artifactReview(),
    async () => {
      calls++;
      return actual;
    },
  );
  assert.equal(calls, 1);
  assert.equal(result.acceptance.state, 'verified');
  assert.equal(result.automaticRetryAllowed, false);
});

test('database publication reuses the actual native attempt ID and proves publication separately from behavior', async () => {
  const expected = binding();
  expected.target = 'locode-db://draft/db-1/draft-1';
  expected.identity = { resourceId: 'db-1', tableId: 'draft-1', layer: 'draft' };
  const f = fixture(expected);
  const actual: BusinessProgressDatabasePublication = {
    operation: 'publish_table',
    fingerprint: 'reviewed-preview-1',
    confirmed: true,
    requiresConfirmation: false,
    resourceId: 'db-1',
    tableId: 'draft-1',
    publishResult: {
      status: 'published',
      attemptId: 'native-attempt-1',
      resourceId: 'db-1',
      draftTableId: 'draft-1',
      metadataTableId: 'metadata-1',
      remaining: [],
      errors: [],
    },
  };
  const result = await f.service.observeDatabasePublication(
    expected,
    'reviewed-preview-1',
    async () => actual,
  );
  assert.equal(result.evidence?.evidenceId, 'native-attempt-1');
  assert.equal(result.evidence?.layer, 'published');
  assert.equal(result.acceptance.state, 'verified');
  assert.equal(result.evidence?.fingerprint, expected.fingerprint);
});

test('approval readback binds an actual native instance to node and business terminal states', async () => {
  const f = fixture();
  const reviewed: BusinessProgressApprovalExpectation = {
    flowCode: 'flow-1',
    flowVersion: 2,
    nodeCode: 'review',
    approvalResult: 'agree',
    reviewerUserCode: 'reviewer',
    applicantUserCode: 'applicant',
    recordKey: 'order-1',
    business: {
      resourceId: 'db-1',
      tableId: 'orders',
      keyProperty: 'id',
      stateProperty: 'state',
      terminalState: 'approved',
    },
  };
  const actual: BusinessProgressApprovalReadback = {
    flowInstId: 'instance-1',
    instance: {
      flowInstId: 'instance-1',
      applicationId: 'app-1',
      flowCode: 'flow-1',
      flowVersion: 2,
      flowOptId: 'order-1',
      userCode: 'applicant',
      instState: 'C',
    },
    node: {
      nodeInstId: 'node-1',
      flowInstId: 'instance-1',
      nodeCode: 'review',
      nodeState: 'C',
      nodeOptTag: 'agree',
      userCode: 'reviewer',
    },
    business: {
      resourceId: 'db-1',
      tableId: 'orders',
      record: { id: 'order-1', state: 'approved' },
    },
  };
  const result = await f.service.observeApproval(f.expected, reviewed, async () => actual);
  assert.equal(result.evidence?.evidenceId, 'instance-1');
  assert.equal(result.evidence?.layer, 'runtime');
  assert.equal(result.acceptance.state, 'verified');
});
