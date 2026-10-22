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
} from '@local/claude-code-agent-core/browser';

function binding(): BusinessProgressEvidenceBinding {
  return {
    applicationId: 'app-1',
    generation: '3',
    target: '/workspace/order.api.json',
    identity: { fileId: 'api-1', fileType: 'api' },
    fingerprint: 'api-v1',
    checks: [{ pointer: '/id', equals: 'api-1' }],
    dependencies: { 'db-target': 'db-v1' },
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
