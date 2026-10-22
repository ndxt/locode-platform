import { expect, it } from 'vitest';
import {
  approvalReadbackEvidence,
  artifactPublicationEvidence,
  artifactPublicationEvidenceSourceId,
  databasePublicationEvidence,
  type BusinessProgressApprovalExpectation,
  type BusinessProgressApprovalReadback,
  type BusinessProgressArtifactPublication,
  type BusinessProgressArtifactPublicationReview,
  type BusinessProgressDatabasePublication,
  type BusinessProgressEvidenceBinding,
  type BusinessProgressHostReceipt,
} from '../packages/core/src/runtime/businessProgressEvidence.js';
import { fingerprint } from '../packages/core/src/runtime/batchValues.js';

function binding(): BusinessProgressEvidenceBinding {
  return {
    applicationId: 'app-1',
    generation: '9007199254740993',
    target: '/workspace/orders.api.json',
    identity: { applicationId: 'app-1', fileId: 'api-1', fileType: 'api' },
    fingerprint: 'artifact-v1',
    checks: [{ pointer: '/approved', equals: true }],
    dependencies: { 'locode-db://physical/db-1/table-1': 'db-v1' },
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
