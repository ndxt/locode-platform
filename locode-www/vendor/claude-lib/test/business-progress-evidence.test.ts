import { expect, it } from 'vitest';
import {
  approvalReadbackEvidence,
  artifactPublicationEvidence,
  artifactPublicationEvidenceSourceId,
  databasePublicationEvidence,
  normalizeSavedTestArtifact,
  savedTestArtifactFingerprint,
  captureBusinessProgressRuntimeCase,
  savedTestRunEvidence,
  createBusinessProgressPageHostCapture,
  type BusinessProgressApprovalExpectation,
  type BusinessProgressApprovalReadback,
  type BusinessProgressArtifactPublication,
  type BusinessProgressArtifactPublicationReview,
  type BusinessProgressDatabasePublication,
  type BusinessProgressEvidenceBinding,
  type BusinessProgressHostReceipt,
  type BusinessProgressSavedTestRun,
} from '../packages/core/src/runtime/businessProgressEvidence.js';
import { fingerprint } from '../packages/core/src/runtime/batchValues.js';

it('uses the saved verifier fingerprint while excluding only canonical execution observations', async () => {
  const identity = { fileId: 'api-1', fileType: 'api' };
  const content = {
    nodes: [{ id: 'start', config: { lastRun: 'implementation' } }],
    tests: [
      {
        caseId: 'case-1',
        updatedAt: 'definition-v1',
        content: { assertions: [{ expected: 7 }] },
        lastRun: { status: 'passed' },
      },
    ],
  };
  const normalized = normalizeSavedTestArtifact(content);
  expect(await savedTestArtifactFingerprint(content, identity)).toBe(
    await fingerprint({ identity, actual: normalized }),
  );
  const changed = structuredClone(content);
  changed.tests[0]!.lastRun.status = 'failed';
  expect(await savedTestArtifactFingerprint(changed, identity)).toBe(
    await savedTestArtifactFingerprint(content, identity),
  );
  changed.tests[0]!.content.assertions[0]!.expected = 8;
  expect(await savedTestArtifactFingerprint(changed, identity)).not.toBe(
    await savedTestArtifactFingerprint(content, identity),
  );
  changed.tests[0]!.content.assertions[0]!.expected = 7;
  changed.tests[0]!.updatedAt = 'definition-v2';
  expect(await savedTestArtifactFingerprint(changed, identity)).not.toBe(
    await savedTestArtifactFingerprint(content, identity),
  );
  changed.tests[0]!.updatedAt = 'definition-v1';
  changed.nodes[0]!.config.lastRun = 'changed implementation';
  expect(await savedTestArtifactFingerprint(changed, identity)).not.toBe(
    await savedTestArtifactFingerprint(content, identity),
  );
  expect(content.tests[0]!.lastRun.status).toBe('passed');
});

it('captures saved assertion definitions and current actual execution targets without private bodies', () => {
  const result = {
    status: 'failed' as const,
    duration: 1,
    error: 'Backend message echoed secret',
    requestLogs: [{ status: 200, request: { password: 'secret' } }],
    assertionResults: [{ name: 'saved predicate', passed: true, actual: 'secret' }],
  };
  const captured = captureBusinessProgressRuntimeCase({
    definition: {
      caseId: 'case-1',
      content: {
        kind: 'api',
        steps: [{ assertions: [{}] }],
        cleanupSteps: [{ assertions: [{}, {}] }],
      },
    },
    applicationId: 'app-1',
    targetFileId: 'api-1',
    targetFileType: 'api',
    runId: 100,
    startedAt: 1100,
    completedAt: 1900,
    executor: 'api-remote',
    outcome: 'completed',
    executedTargetFileIds: ['api-1', 'api-2', 'api-1'],
    result,
  });
  expect(captured.expectedAssertions).toBe(3);
  expect(captured.executedTargetFileIds).toEqual(['api-1', 'api-2']);
  expect(captured.result.error).toBe('native-execution-failed');
  expect(JSON.stringify(captured)).not.toContain('secret');
});

it('keeps native storage revisions honest while accepting only unchanged semantic bindings', () => {
  const expected = binding();
  expected.storageRevision = { nodeRevision: '4', contentRevision: '8' };
  const observed = receipt(expected);
  observed.after.storageRevision = { nodeRevision: '5', contentRevision: '9' };
  expect(savedTestRunEvidence(expected, observed, testRun()).state).toBe('passed');
  observed.after.fingerprint = 'concurrent-implementation';
  expect(() => savedTestRunEvidence(expected, observed, testRun())).toThrow(/versions changed/);
});

function binding(): BusinessProgressEvidenceBinding {
  return {
    applicationId: 'app-1',
    generation: '9007199254740993',
    target: '/workspace/orders.api.json',
    identity: { applicationId: 'app-1', fileId: 'api-1', fileType: 'api' },
    fingerprint: 'artifact-v1',
    requirements: { 'REQ-1': 'req-v1' },
    dependencies: { 'locode-db://physical/db-1/table-1': 'db-v1' },
    requirementSource: { fileId: 'requirements-doc', fingerprint: 'requirements-v1' },
  };
}

function receipt(expected = binding(), sourceId = '100'): BusinessProgressHostReceipt {
  return {
    origin: 'platform-host',
    sourceId,
    startedAt: 1000,
    completedAt: 2000,
    before: structuredClone(expected),
    after: structuredClone(expected),
  };
}

function testRun(): BusinessProgressSavedTestRun {
  return {
    status: 'completed',
    runId: 100,
    requiredCaseIds: ['save-and-reread', 'forbidden'],
    cases: ['save-and-reread', 'forbidden'].map((caseId) => ({
      caseId,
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
      expectedAssertions: 2,
      result: {
        status: 'passed',
        duration: 800,
        requestLogs: [{ status: caseId === 'forbidden' ? 403 : 200 }],
        assertionResults: [
          { id: 'status', name: 'Expected status', passed: true },
          { id: 'readback', name: 'Persisted business result', passed: true },
        ],
      },
    })),
  };
}

it('maps complete native remote results, including expected forbidden responses, without exporting request bodies', () => {
  const expected = binding();
  const run = testRun();
  Object.assign(run.cases[0]!.result, {
    logs: [{ message: 'private-log' }],
    snapshot: { accessToken: 'private-token' },
  });
  Object.assign(run.cases[0]!.result.requestLogs[0]!, {
    request: { password: 'private-password' },
    response: { messages: ['private-response'] },
  });
  const evidence = savedTestRunEvidence(expected, receipt(expected), run);
  expect(evidence).toEqual({
    target: expected.target,
    layer: 'runtime',
    source: 'test-run',
    evidenceId: '100',
    fingerprint: 'artifact-v1',
    checkedAt: 2000,
    state: 'passed',
    requirements: { 'REQ-1': 'req-v1' },
    dependencies: { 'locode-db://physical/db-1/table-1': 'db-v1' },
  });
  expect(JSON.stringify(evidence)).not.toContain('private');
  evidence.requirements!['REQ-1'] = 'mutated';
  expect(expected.requirements['REQ-1']).toBe('req-v1');
});

it.each(['running', 'timeout', 'failed'] as const)(
  'rejects incomplete aggregate status %s',
  (status) => {
    const run = testRun();
    run.status = status;
    expect(() => savedTestRunEvidence(binding(), receipt(), run)).toThrow(/not completed/);
  },
);

it('rejects aggregate totals, zero cases and omitted, duplicate or extra saved case results', () => {
  for (const mutate of [
    (run: BusinessProgressSavedTestRun) => (run.requiredCaseIds = []),
    (run: BusinessProgressSavedTestRun) => (run.cases = []),
    (run: BusinessProgressSavedTestRun) => run.cases.pop(),
    (run: BusinessProgressSavedTestRun) => run.cases.push(structuredClone(run.cases[0]!)),
    (run: BusinessProgressSavedTestRun) => run.requiredCaseIds.push('new-case'),
  ]) {
    const run = testRun();
    mutate(run);
    expect(() => savedTestRunEvidence(binding(), receipt(), run)).toThrow(/selection|case/);
  }
});

it.each([
  ['api-static', 'static'],
  ['page-static', 'static'],
  ['api', 'api-sandbox'],
  ['page', 'unavailable'],
] as const)('cannot promote %s/%s to runtime evidence', (kind, executor) => {
  const run = testRun();
  run.cases[0]!.kind = kind;
  run.cases[0]!.executor = executor;
  expect(() => savedTestRunEvidence(binding(), receipt(), run)).toThrow(/not runtime evidence/);
});

it('rejects old lastRun results, cross-target cases and missing source IDs', () => {
  for (const mutate of [
    (run: BusinessProgressSavedTestRun) => (run.cases[0]!.runId = 99),
    (run: BusinessProgressSavedTestRun) => (run.cases[0]!.startedAt = 999),
    (run: BusinessProgressSavedTestRun) => (run.cases[0]!.completedAt = 2001),
    (run: BusinessProgressSavedTestRun) => (run.cases[0]!.applicationId = 'other-app'),
    (run: BusinessProgressSavedTestRun) => (run.cases[0]!.targetFileId = 'other-api'),
    (run: BusinessProgressSavedTestRun) => (run.cases[0]!.targetFileType = 'page'),
  ]) {
    const run = testRun();
    mutate(run);
    expect(() => savedTestRunEvidence(binding(), receipt(), run)).toThrow(
      /another|outside|different|type/,
    );
  }
  expect(() => savedTestRunEvidence(binding(), receipt(binding(), '99'), testRun())).toThrow(
    /source ID/,
  );
  expect(() => savedTestRunEvidence(binding(), receipt(binding(), ''), testRun())).toThrow(
    /identity/,
  );
});

it('does not confuse a saved case label with the artifacts actually invoked by lifecycle steps', () => {
  for (const invoked of [[], ['another-api']]) {
    const run = testRun();
    run.cases[0]!.executedTargetFileIds = invoked;
    expect(() => savedTestRunEvidence(binding(), receipt(), run)).toThrow(
      /target identity|did not observe/,
    );
  }
  const run = testRun();
  run.cases[0]!.executedTargetFileIds = ['api-1', 'dependent-read-api'];
  expect(() => savedTestRunEvidence(binding(), receipt(), run)).toThrow(/bound dependency version/);
  const expected = binding();
  expected.dependencies['/workspace/read.api.json'] = 'read-api-v1';
  expected.dependencyFileIds = { '/workspace/read.api.json': 'dependent-read-api' };
  expect(savedTestRunEvidence(expected, receipt(expected), run).state).toBe('passed');
  delete expected.dependencies['/workspace/read.api.json'];
  expect(() => savedTestRunEvidence(expected, receipt(expected), run)).toThrow(
    /registered version/,
  );
});

it('rejects changed before/after bindings across requirements, dependencies, generation and sources', () => {
  for (const mutate of [
    (value: BusinessProgressEvidenceBinding) => (value.fingerprint = 'artifact-v2'),
    (value: BusinessProgressEvidenceBinding) => (value.generation = '9007199254740994'),
    (value: BusinessProgressEvidenceBinding) => (value.target = '/workspace/other.api.json'),
    (value: BusinessProgressEvidenceBinding) => (value.identity.fileId = 'other-api'),
    (value: BusinessProgressEvidenceBinding) => (value.requirements['REQ-1'] = 'req-v2'),
    (value: BusinessProgressEvidenceBinding) =>
      (value.dependencies['locode-db://physical/db-1/table-1'] = 'db-v2'),
    (value: BusinessProgressEvidenceBinding) =>
      (value.requirementSource!.fileId = 'another-source'),
    (value: BusinessProgressEvidenceBinding) =>
      (value.requirementSource!.fingerprint = 'requirements-v2'),
  ]) {
    for (const point of ['before', 'after'] as const) {
      const host = receipt();
      mutate(host[point]);
      expect(() => savedTestRunEvidence(binding(), host, testRun())).toThrow(/versions changed/);
    }
  }
});

it('rejects model completion text and receipts without native artifact/source bindings', () => {
  expect(() => savedTestRunEvidence(binding(), 'completed' as never, testRun())).toThrow(
    /host receipt/,
  );
  const expected = binding();
  expected.identity = { moduleId: 'module-1' };
  expect(() => savedTestRunEvidence(expected, receipt(expected), testRun())).toThrow(/native file/);
  const noSource = binding();
  delete noSource.requirementSource;
  expect(() => savedTestRunEvidence(noSource, receipt(noSource), testRun())).toThrow(
    /source identity/,
  );
});

it('requires actual remote responses and complete saved assertions instead of trusting a passed flag', () => {
  for (const mutate of [
    (run: BusinessProgressSavedTestRun) => (run.cases[0]!.expectedAssertions = 0),
    (run: BusinessProgressSavedTestRun) => (run.cases[0]!.result.requestLogs = []),
    (run: BusinessProgressSavedTestRun) => (run.cases[0]!.result.requestLogs = [{}]),
    (run: BusinessProgressSavedTestRun) => run.cases[0]!.result.assertionResults.pop(),
    (run: BusinessProgressSavedTestRun) =>
      (run.cases[0]!.result.assertionResults[0]!.passed = false),
    (run: BusinessProgressSavedTestRun) => (run.cases[0]!.result.error = 'cleanup failed'),
  ]) {
    const run = testRun();
    mutate(run);
    expect(() => savedTestRunEvidence(binding(), receipt(), run)).toThrow(/assertion|response/);
  }
});

it('preserves observed failures, and refuses skipped/unknown/unavailable execution as acceptance', () => {
  const run = testRun();
  run.cases[0]!.result.status = 'failed';
  run.cases[0]!.result.error = 'cleanup failed';
  expect(savedTestRunEvidence(binding(), receipt(), run).state).toBe('failed');
  for (const result of [
    { status: 'failed', error: undefined, assertionResults: [] },
    { status: 'skipped' },
    { status: 'unknown' },
    { status: 'failed', error: 'remote-debug-unavailable' },
  ]) {
    const invalid = testRun();
    Object.assign(invalid.cases[0]!.result, result);
    expect(() => savedTestRunEvidence(binding(), receipt(), invalid)).toThrow(
      /result|unavailable|failure/,
    );
  }
});

it('rejects caught transport ambiguity and missing native responses even when aggregate status is completed', () => {
  for (const outcome of ['unknown', 'unavailable', undefined] as const) {
    const run = testRun();
    Object.assign(run.cases[0]!, { outcome });
    run.cases[0]!.result.status = 'failed';
    run.cases[0]!.result.error = 'transport timeout';
    expect(() => savedTestRunEvidence(binding(), receipt(), run)).toThrow(/unknown or unavailable/);
  }
  const run = testRun();
  run.cases[0]!.result.status = 'failed';
  run.cases[0]!.result.error = 'request validation failed';
  run.cases[0]!.result.requestLogs = [];
  expect(() => savedTestRunEvidence(binding(), receipt(), run)).toThrow(
    /no native execution response/,
  );
});

it('maps mounted page behavior, and rejects the native zero-step success and partial step passes', () => {
  const expected = binding();
  expected.target = '/workspace/orders.page.json';
  expected.identity = { fileId: 'page-1', fileType: 'page' };
  const run = testRun();
  run.requiredCaseIds = ['save-and-reread'];
  run.cases = run.cases.slice(0, 1);
  Object.assign(run.cases[0]!, {
    targetFileId: 'page-1',
    targetFileType: 'page',
    kind: 'page',
    executor: 'page-host',
    pageSteps: 2,
    executedTargetFileIds: ['page-1'],
  });
  run.cases[0]!.result.requestLogs = [];
  expected.runtimeSource = {
    fingerprint: 'body-v1',
    caseFingerprints: { 'save-and-reread': 'case-v1' },
  };
  const capture = createBusinessProgressPageHostCapture();
  const actualResult = {};
  capture.observe(actualResult, {
    applicationId: expected.applicationId,
    generation: expected.generation,
    nativeFileId: 'page-1',
    fileType: 'page',
    sourceFingerprint: 'body-v1',
    definitionFingerprint: 'case-v1',
    runId: run.runId,
    startedAt: 1100,
    completedAt: 1900,
  });
  capture.capture(actualResult, run.cases[0]!);
  expect(savedTestRunEvidence(expected, receipt(expected), run).state).toBe('passed');
  run.cases[0]!.pageSteps = 0;
  expect(() => savedTestRunEvidence(expected, receipt(expected), run)).toThrow(/step count/);
  run.cases[0]!.pageSteps = 3;
  expect(() => savedTestRunEvidence(expected, receipt(expected), run)).toThrow(/cover/);
  run.cases[0]!.pageSteps = 2;
  run.cases[0]!.result.assertionResults.pop();
  expect(() => savedTestRunEvidence(expected, receipt(expected), run)).toThrow(/complete/);
});

function approval(): BusinessProgressApprovalExpectation {
  return {
    flowCode: 'flow-1',
    flowVersion: 3,
    nodeCode: 'review',
    approvalResult: 'agree',
    reviewerUserCode: 'reviewer',
    applicantUserCode: 'applicant',
    recordKey: 'order-1',
    business: {
      resourceId: 'db-1',
      tableId: 'orders',
      keyProperty: 'orderId',
      stateProperty: 'state',
      terminalState: 'approved',
    },
  };
}

function flowReadback(): BusinessProgressApprovalReadback {
  return {
    flowInstId: 'flow-instance-1',
    instance: {
      flowInstId: 'flow-instance-1',
      flowCode: 'flow-1',
      flowVersion: 3,
      applicationId: 'app-1',
      flowOptId: 'order-1',
      userCode: 'applicant',
      instState: 'C',
    },
    node: {
      nodeInstId: 'review-instance-1',
      flowInstId: 'flow-instance-1',
      nodeCode: 'review',
      nodeState: 'C',
      nodeOptTag: 'agree',
      userCode: 'reviewer',
    },
    business: {
      resourceId: 'db-1',
      tableId: 'orders',
      record: { orderId: 'order-1', state: 'approved', password: 'private-record' },
    },
  };
}

it('checks both agreed and rejected native flow/node/business terminal readbacks', () => {
  const expected = binding();
  const host = receipt(expected, 'flow-instance-1');
  expect(approvalReadbackEvidence(expected, host, approval(), flowReadback()).state).toBe('passed');
  const reviewed = approval();
  reviewed.approvalResult = 'reject';
  reviewed.business.terminalState = 'rejected';
  const actual = flowReadback();
  actual.instance.instState = 'F';
  actual.node.nodeOptTag = 'reject';
  actual.business.record.state = 'rejected';
  const evidence = approvalReadbackEvidence(expected, host, reviewed, actual);
  expect(evidence.state).toBe('passed');
  expect(JSON.stringify(evidence)).not.toContain('private-record');
});

it('does not treat forced flow termination alone or unapplied business state as approval success', () => {
  const actual = flowReadback();
  actual.instance.instState = 'F';
  expect(
    approvalReadbackEvidence(binding(), receipt(binding(), actual.flowInstId), approval(), actual)
      .state,
  ).toBe('failed');
  actual.instance.instState = 'C';
  actual.business.record.state = 'submitted';
  expect(
    approvalReadbackEvidence(binding(), receipt(binding(), actual.flowInstId), approval(), actual)
      .state,
  ).toBe('failed');
  actual.instance.instState = 'N';
  expect(() =>
    approvalReadbackEvidence(binding(), receipt(binding(), actual.flowInstId), approval(), actual),
  ).toThrow(/no terminal/);
});

it('rejects cross-application, flow version, instance, actor, node and business record readbacks', () => {
  for (const mutate of [
    (value: BusinessProgressApprovalReadback) => (value.instance.applicationId = 'other-app'),
    (value: BusinessProgressApprovalReadback) => (value.instance.flowVersion = 4),
    (value: BusinessProgressApprovalReadback) => (value.instance.flowCode = 'other-flow'),
    (value: BusinessProgressApprovalReadback) => (value.node.flowInstId = 'other-instance'),
    (value: BusinessProgressApprovalReadback) => (value.node.nodeCode = 'other-node'),
    (value: BusinessProgressApprovalReadback) => (value.node.userCode = 'other-reviewer'),
    (value: BusinessProgressApprovalReadback) => (value.business.tableId = 'other-table'),
    (value: BusinessProgressApprovalReadback) => (value.business.record.orderId = 'other-record'),
  ]) {
    const actual = flowReadback();
    mutate(actual);
    expect(() =>
      approvalReadbackEvidence(
        binding(),
        receipt(binding(), actual.flowInstId),
        approval(),
        actual,
      ),
    ).toThrow(/identities/);
  }
});

function databaseBinding(): BusinessProgressEvidenceBinding {
  return {
    ...binding(),
    target: 'locode-db://draft/db-1/draft-1',
    identity: { resourceId: 'db-1', tableId: 'draft-1', layer: 'draft' },
  };
}

function publication(): BusinessProgressDatabasePublication {
  return {
    operation: 'publish_table',
    fingerprint: 'reviewed-preview-v1',
    confirmed: true,
    requiresConfirmation: false,
    resourceId: 'db-1',
    tableId: 'draft-1',
    publishResult: {
      status: 'published',
      attemptId: 'publish-attempt-1',
      resourceId: 'db-1',
      draftTableId: 'draft-1',
      metadataTableId: 'metadata-1',
      remaining: [],
      errors: [],
    },
  };
}

it('maps the authoritative DB attempt to publication only, preserving distinct preview/snapshot fingerprints', () => {
  const expected = databaseBinding();
  const evidence = databasePublicationEvidence(
    expected,
    receipt(expected, 'publish-attempt-1'),
    'reviewed-preview-v1',
    publication(),
  );
  expect(evidence).toMatchObject({
    layer: 'published',
    source: 'platform-readback',
    fingerprint: 'artifact-v1',
    state: 'passed',
  });
  expect(evidence.layer).not.toBe('runtime');
});

it('rejects preview-only, unknown, unverified, partial and cross-target database publication receipts', () => {
  for (const mutate of [
    (value: BusinessProgressDatabasePublication) => (value.confirmed = false),
    (value: BusinessProgressDatabasePublication) => (value.requiresConfirmation = true),
    (value: BusinessProgressDatabasePublication) => (value.fingerprint = 'old-preview'),
    (value: BusinessProgressDatabasePublication) => (value.publishResult.status = 'unknown'),
    (value: BusinessProgressDatabasePublication) => (value.publishResult.status = 'unverified'),
    (value: BusinessProgressDatabasePublication) =>
      value.publishResult.remaining.push('unfinished DDL'),
    (value: BusinessProgressDatabasePublication) => value.publishResult.errors.push('DDL failure'),
    (value: BusinessProgressDatabasePublication) => (value.publishResult.metadataTableId = ''),
    (value: BusinessProgressDatabasePublication) => (value.resourceId = 'other-db'),
    (value: BusinessProgressDatabasePublication) =>
      (value.publishResult.draftTableId = 'other-draft'),
    (value: BusinessProgressDatabasePublication) =>
      (value.publishResult.attemptId = 'other-attempt'),
  ]) {
    const actual = publication();
    mutate(actual);
    const expected = databaseBinding();
    expect(() =>
      databasePublicationEvidence(
        expected,
        receipt(expected, 'publish-attempt-1'),
        'reviewed-preview-v1',
        actual,
      ),
    ).toThrow(/published|resource|identity|incomplete/);
  }
  const physical = databaseBinding();
  physical.identity.layer = 'physical';
  expect(() =>
    databasePublicationEvidence(
      physical,
      receipt(physical, 'publish-attempt-1'),
      'reviewed-preview-v1',
      publication(),
    ),
  ).toThrow(/resource/);
});

function artifactPublication(): BusinessProgressArtifactPublication {
  return {
    ok: true,
    fileId: 'api-1',
    fileType: 'api',
    writeAttempted: true,
    requiresConfirmation: false,
    readback: 'observed',
    runtimeAcceptance: 'unverified',
    validation: { ok: true, issues: [] },
    acknowledgment: 'observed',
    status: {
      status: 'published',
      hasPublishedVersion: true,
      draftDigest: 'native-digest-1',
      publishedDigest: 'native-digest-1',
      contentRevision: '11',
    },
  };
}

function artifactReview(): BusinessProgressArtifactPublicationReview {
  return {
    fileId: 'api-1',
    fileType: 'api',
    confirmPublish: true,
    expectedDraftDigest: 'native-digest-1',
    expectedPublicationRevision: '11',
  };
}

it.each(['api', 'page', 'mobile', 'flow'] as const)(
  'maps confirmed %s publication with independent native digest and opaque status revision',
  (fileType) => {
    const expected = binding();
    expected.identity = { fileId: 'native/artifact-1', fileType, contentRevision: '11' };
    const reviewed = {
      ...artifactReview(),
      fileId: 'native/artifact-1',
      fileType,
      expectedPublicationRevision: fileType === 'flow' ? 'native-digest-1' : '11',
    };
    const native = { ...artifactPublication(), fileId: reviewed.fileId, fileType };
    native.status!.contentRevision = reviewed.expectedPublicationRevision;
    const sourceId = artifactPublicationEvidenceSourceId(
      reviewed.fileId,
      fileType,
      reviewed.expectedDraftDigest,
    );
    const observed = artifactPublicationEvidence(
      expected,
      receipt(expected, sourceId),
      reviewed,
      native,
    );
    expect(observed).toMatchObject({
      state: 'passed',
      layer: 'published',
      source: 'platform-readback',
      fingerprint: 'artifact-v1',
      evidenceId: sourceId,
    });
    expect(observed.fingerprint).not.toBe(native.status!.draftDigest);
  },
);

it('allows a confirmed already-published observation and reconciles a lost POST with exact fresh readback', () => {
  const expected = binding();
  const host = receipt(
    expected,
    artifactPublicationEvidenceSourceId('api-1', 'api', 'native-digest-1'),
  );
  const native = artifactPublication();
  native.writeAttempted = false;
  delete native.acknowledgment;
  expect(artifactPublicationEvidence(expected, host, artifactReview(), native).state).toBe(
    'passed',
  );
  native.writeAttempted = true;
  native.acknowledgment = 'unknown';
  expect(artifactPublicationEvidence(expected, host, artifactReview(), native).state).toBe(
    'passed',
  );
  native.readback = 'unknown';
  expect(() => artifactPublicationEvidence(expected, host, artifactReview(), native)).toThrow(
    /readback/,
  );
});

it('does not promote a preview, static validation, invalid acknowledgment or outdated native version to publication', () => {
  const expected = binding();
  const host = receipt(
    expected,
    artifactPublicationEvidenceSourceId('api-1', 'api', 'native-digest-1'),
  );
  const preview = artifactReview();
  preview.confirmPublish = false;
  expect(() => artifactPublicationEvidence(expected, host, preview, artifactPublication())).toThrow(
    /confirmed publication/,
  );
  for (const mutate of [
    (value: BusinessProgressArtifactPublication) => (value.ok = false),
    (value: BusinessProgressArtifactPublication) => (value.requiresConfirmation = true),
    (value: BusinessProgressArtifactPublication) => (value.acknowledgment = 'invalid'),
    (value: BusinessProgressArtifactPublication) => (value.error = 'readback failed'),
    (value: BusinessProgressArtifactPublication) => (value.validation = undefined),
    (value: BusinessProgressArtifactPublication) =>
      value.validation!.issues.push({ severity: 'error' }),
    (value: BusinessProgressArtifactPublication) => (value.status = undefined),
    (value: BusinessProgressArtifactPublication) => (value.status!.status = 'modified'),
    (value: BusinessProgressArtifactPublication) => (value.status!.draftDigest = 'native-digest-2'),
    (value: BusinessProgressArtifactPublication) =>
      (value.status!.publishedDigest = 'native-digest-0'),
    (value: BusinessProgressArtifactPublication) => (value.status!.contentRevision = '12'),
    (value: BusinessProgressArtifactPublication) => (value.fileId = 'another-artifact'),
  ]) {
    const native = artifactPublication();
    mutate(native);
    expect(() => artifactPublicationEvidence(expected, host, artifactReview(), native)).toThrow(
      /publication|published version|artifact/,
    );
  }
  expect(() =>
    artifactPublicationEvidence(
      expected,
      receipt(expected, 'model-says-completed'),
      artifactReview(),
      artifactPublication(),
    ),
  ).toThrow(/source ID/);
});
