import { canonical, fingerprint, validBatchReference } from './batchValues.js';
import type { BatchCheck, BatchProgress } from './batchProgress.js';
import { dependencyFingerprints } from './batchDependencies.js';

/** Exact platform identities only; display paths and model/execution metadata are not identities. */
export interface BusinessProgressArtifactIdentity {
  applicationId?: string;
  fileId?: string;
  docType?: string;
  docId?: string;
  moduleId?: string;
  resourceId?: string;
  tableId?: string;
  draftTableId?: string;
  metadataTableId?: string;
  tableName?: string;
  layer?: string;
  generation?: string;
  nodeRevision?: string;
  contentRevision?: string;
}

/** Supplied by a host that has read the native publication or approval receipt. */
export interface BusinessProgressEvidence {
  target: string;
  layer: 'published' | 'runtime';
  source: 'platform-readback';
  evidenceId: string;
  fingerprint: string;
  checkedAt: number;
  state: 'passed' | 'failed' | 'unavailable' | 'unknown';
  checks?: BatchCheck[];
  dependencies?: Record<string, string>;
  /** Restored receipts are recorded history, never a fresh acceptance observation. */
  historical?: true;
}

/** Bind the complete artifact body to its verified native identity. */
export function businessProgressArtifactFingerprint(
  content: unknown,
  identity: Record<string, string>,
): Promise<string> {
  return fingerprint({ identity, actual: content });
}

/** Fresh native artifact, predicate and dependency observations from the platform host. */
export interface BusinessProgressEvidenceBinding {
  applicationId: string;
  generation: string;
  target: string;
  identity: BusinessProgressArtifactIdentity;
  fingerprint: string;
  checks: BatchCheck[];
  dependencies: Record<string, string>;
  /** Native storage versions observed with the artifact. */
  storageRevision?: { nodeRevision: string; contentRevision: string };
}

/**
 * Construct only inside the trusted host after invoking a native executor/readback.
 * This is an adapter contract, not authentication: public tools must never accept
 * client-supplied receipts. before/after are fresh reads, not copied plan values.
 */
export interface BusinessProgressHostReceipt {
  origin: 'platform-host';
  sourceId: string;
  startedAt: number;
  completedAt: number;
  before: BusinessProgressEvidenceBinding;
  after: BusinessProgressEvidenceBinding;
}

/** Trusted per-target evidence, with exact checks and existing dependency rules. */
export function businessProgressEvidenceBindingFromBatch(
  batch: BatchProgress,
  target: string,
  applicationId: string,
  generation: string,
): BusinessProgressEvidenceBinding {
  const item = batch.items.find((candidate) => candidate.path === target);
  const verification = item?.verification;
  if (
    !item ||
    item.status !== 'completed' ||
    item.blocker ||
    item.concern ||
    !item.checks.length ||
    !verification?.saved ||
    !verification.valid ||
    !verification.checksPassed ||
    verification.unavailable ||
    !verification.fingerprint ||
    !verification.identity
  )
    reject('registered target has no complete current saved verification');
  const sameEpoch = (identity: Record<string, string> | undefined) =>
    identity?.applicationId === applicationId && identity.generation === generation;
  if (!sameEpoch(verification.identity))
    reject('registered target native application generation is missing or stale');
  const dependencies = dependencyFingerprints(batch, item);
  if (
    (item.dependencies ?? []).some((path) => {
      const dependency = batch.items.find((candidate) => candidate.path === path);
      return (
        dependency?.status !== 'completed' ||
        dependency.blocker ||
        dependency.concern ||
        !dependency.verification?.saved ||
        !dependency.verification.valid ||
        !dependency.verification.checksPassed ||
        dependency.verification.unavailable ||
        !sameEpoch(dependency.verification.identity) ||
        !dependencies[path]
      );
    }) ||
    canonical(dependencies) !== canonical(verification.dependencies ?? {})
  )
    reject('registered dependency versions are missing or stale');
  return validateBusinessProgressEvidenceBinding({
    applicationId,
    generation,
    target,
    identity: verification.identity,
    fingerprint: verification.fingerprint,
    checks: structuredClone(item.checks),
    dependencies,
  });
}

export interface BusinessProgressApprovalExpectation {
  flowCode: string;
  flowVersion: number;
  nodeCode: string;
  approvalResult: 'agree' | 'reject';
  reviewerUserCode: string;
  applicantUserCode: string;
  recordKey: string;
  business: {
    resourceId: string;
    tableId: string;
    keyProperty: string;
    stateProperty: string;
    terminalState: string;
  };
}

export interface BusinessProgressApprovalReadback {
  flowInstId: string;
  instance: {
    flowInstId: string;
    flowCode: string;
    flowVersion: number;
    applicationId: string;
    flowOptId: string;
    userCode: string;
    instState: string;
  };
  node: {
    nodeInstId: string;
    flowInstId: string;
    nodeCode: string;
    nodeState: string;
    nodeOptTag: string;
    userCode: string;
  };
  /** Read the actual bound business record separately; a flow diagram does not contain this proof. */
  business: { resourceId: string; tableId: string; record: Record<string, unknown> };
}

/** Checks the same agreed/rejected terminal contract used by ontologyApprovalDraft, without executing it. */
export function approvalReadbackEvidence(
  expected: BusinessProgressEvidenceBinding,
  receipt: BusinessProgressHostReceipt,
  reviewed: BusinessProgressApprovalExpectation,
  readback: BusinessProgressApprovalReadback,
): BusinessProgressEvidence {
  assertReceipt(expected, receipt);
  for (const value of [
    reviewed.flowCode,
    reviewed.nodeCode,
    reviewed.reviewerUserCode,
    reviewed.applicantUserCode,
    reviewed.recordKey,
    ...Object.values(reviewed.business),
  ])
    text(value);
  integer(reviewed.flowVersion, 'reviewed native workflow version', 1);
  if (!['agree', 'reject'].includes(reviewed.approvalResult)) reject('unknown approval outcome');
  if (reviewed.reviewerUserCode === reviewed.applicantUserCode)
    reject('self approval is not verified');
  text(readback.flowInstId);
  text(readback.node.nodeInstId);
  if (
    receipt.sourceId !== readback.flowInstId ||
    readback.instance.flowInstId !== readback.flowInstId ||
    readback.node.flowInstId !== readback.flowInstId ||
    readback.instance.applicationId !== expected.applicationId ||
    readback.instance.flowCode !== reviewed.flowCode ||
    readback.instance.flowVersion !== reviewed.flowVersion ||
    readback.instance.flowOptId !== reviewed.recordKey ||
    readback.instance.userCode !== reviewed.applicantUserCode ||
    readback.node.nodeCode !== reviewed.nodeCode ||
    readback.node.userCode !== reviewed.reviewerUserCode ||
    readback.business.resourceId !== reviewed.business.resourceId ||
    readback.business.tableId !== reviewed.business.tableId ||
    String(readback.business.record[reviewed.business.keyProperty]) !== reviewed.recordKey
  )
    reject('workflow, node and business record identities do not match the reviewed binding');
  const terminal = reviewed.approvalResult === 'agree' ? 'C' : 'F';
  if (!['C', 'F'].includes(readback.instance.instState) || readback.node.nodeState !== 'C')
    reject('workflow and approval node have no terminal readback');
  const matched =
    readback.instance.instState === terminal &&
    readback.node.nodeOptTag === reviewed.approvalResult &&
    readback.business.record[reviewed.business.stateProperty] === reviewed.business.terminalState;
  return evidence(expected, receipt, 'runtime', matched ? 'passed' : 'failed');
}

/** Structural subset of LocodeDatabasePublishTableResult and its authoritative native attempt receipt. */
export interface BusinessProgressDatabasePublication {
  operation: 'publish_table';
  fingerprint: string;
  confirmed: boolean;
  requiresConfirmation: boolean;
  resourceId: string;
  tableId: string;
  publishResult: {
    status: string;
    attemptId: string;
    resourceId: string;
    draftTableId: string;
    metadataTableId: string;
    remaining: unknown[];
    errors: unknown[];
  };
}

/** Publishes only confirmed native status; DB layer checks remain the existing verifier's responsibility. */
export function databasePublicationEvidence(
  expected: BusinessProgressEvidenceBinding,
  receipt: BusinessProgressHostReceipt,
  reviewedPreviewFingerprint: string,
  publication: BusinessProgressDatabasePublication,
): BusinessProgressEvidence {
  assertReceipt(expected, receipt);
  text(reviewedPreviewFingerprint);
  const native = publication.publishResult;
  if (
    publication.operation !== 'publish_table' ||
    !publication.confirmed ||
    publication.requiresConfirmation ||
    publication.fingerprint !== reviewedPreviewFingerprint ||
    native?.status !== 'published'
  )
    reject('database publication has no confirmed native published receipt');
  if (
    expected.identity.layer !== 'draft' ||
    publication.resourceId !== expected.identity.resourceId ||
    publication.tableId !== expected.identity.tableId ||
    native.resourceId !== publication.resourceId ||
    native.draftTableId !== publication.tableId ||
    receipt.sourceId !== native.attemptId
  )
    reject('database publication targets another native resource/table/attempt');
  text(native.attemptId);
  text(native.metadataTableId);
  if (
    !Array.isArray(native.remaining) ||
    native.remaining.length ||
    !Array.isArray(native.errors) ||
    native.errors.length
  )
    reject('database publication is incomplete or has errors');
  // Preview fingerprint hashes publication intent/state; it is not the artifact snapshot fingerprint.
  return evidence(expected, receipt, 'published', 'passed');
}

export interface BusinessProgressArtifactPublicationReview {
  fileId: string;
  docType: 'api' | 'page' | 'mobile' | 'react-page' | 'flow';
  confirmPublish: boolean;
  expectedDraftDigest: string;
  /** Opaque native publication status field: flow uses a digest, API/page use workspace versions. */
  expectedPublicationRevision: string | null;
}

/** Structural subset of the existing artifactPublication result, rather than a new publication runner. */
export interface BusinessProgressArtifactPublication {
  ok: boolean;
  fileId: string;
  docType: BusinessProgressArtifactPublicationReview['docType'];
  writeAttempted: boolean;
  requiresConfirmation: boolean;
  readback: 'observed' | 'unknown';
  status?: {
    status: 'unpublished' | 'published' | 'modified';
    hasPublishedVersion: boolean;
    draftDigest: string;
    publishedDigest: string | null;
    contentRevision: string | null;
  };
  validation?: { ok: boolean; issues: Array<{ severity: string }> };
  acknowledgment?: 'observed' | 'unknown' | 'invalid';
  error?: string;
  runtimeAcceptance: 'unverified';
}

/** Host observation identity with the native published version; this is not a platform operation receipt ID. */
export function artifactPublicationEvidenceSourceId(
  fileId: string,
  docType: BusinessProgressArtifactPublicationReview['docType'],
  publishedDigest: string,
): string {
  text(fileId);
  text(publishedDigest);
  if (!['api', 'page', 'mobile', 'react-page', 'flow'].includes(docType))
    reject('unsupported native publication artifact type');
  return `host-publication-observation://${docType}/${encodeURIComponent(fileId)}?digest=${encodeURIComponent(publishedDigest)}`;
}

/** Confirmation plus fresh matching native publication proves this layer, never runtime acceptance. */
export function artifactPublicationEvidence(
  expected: BusinessProgressEvidenceBinding,
  receipt: BusinessProgressHostReceipt,
  reviewed: BusinessProgressArtifactPublicationReview,
  publication: BusinessProgressArtifactPublication,
): BusinessProgressEvidence {
  assertReceipt(expected, receipt);
  text(reviewed.expectedDraftDigest);
  if (reviewed.expectedPublicationRevision !== null) text(reviewed.expectedPublicationRevision);
  if (
    reviewed.confirmPublish !== true ||
    publication.ok !== true ||
    publication.requiresConfirmation !== false ||
    publication.readback !== 'observed' ||
    publication.runtimeAcceptance !== 'unverified' ||
    publication.acknowledgment === 'invalid' ||
    publication.error ||
    typeof publication.writeAttempted !== 'boolean' ||
    publication.validation?.ok !== true ||
    !Array.isArray(publication.validation.issues) ||
    publication.validation.issues.some((issue) => issue.severity === 'error')
  )
    reject('confirmed publication lacks fresh native validation/readback');
  if (
    reviewed.fileId !== expected.identity.fileId ||
    reviewed.docType !== expected.identity.docType ||
    publication.fileId !== reviewed.fileId ||
    publication.docType !== reviewed.docType
  )
    reject('publication targets a different native artifact');
  const status = publication.status;
  if (
    !status ||
    status.status !== 'published' ||
    status.hasPublishedVersion !== true ||
    status.draftDigest !== reviewed.expectedDraftDigest ||
    status.publishedDigest !== reviewed.expectedDraftDigest ||
    status.contentRevision !== reviewed.expectedPublicationRevision
  )
    reject('native published version does not match the reviewed draft/publication version');
  if (
    receipt.sourceId !==
    artifactPublicationEvidenceSourceId(reviewed.fileId, reviewed.docType, status.publishedDigest)
  )
    reject('native published version observation does not match source ID');
  // A confirmed already-published observation or lost-POST acknowledgment may be reconciled
  // by this exact fresh readback. Neither implies another write, nor permits a write replay.
  return evidence(expected, receipt, 'published', 'passed');
}

function assertReceipt(
  expected: BusinessProgressEvidenceBinding,
  receipt: BusinessProgressHostReceipt,
) {
  assertBinding(expected);
  if (!receipt || receipt.origin !== 'platform-host')
    reject('a native platform host receipt is required');
  text(receipt.sourceId);
  integer(receipt.startedAt, 'host start time');
  integer(receipt.completedAt, 'host completion time');
  if (receipt.completedAt < receipt.startedAt) reject('host execution is not completed');
  for (const observed of [receipt.before, receipt.after]) {
    assertBinding(observed);
    if (canonical(observed) !== canonical(expected))
      reject('artifact, generation, checks or dependency versions changed');
  }
}

/** Validates a trusted host binding before invoking an executor, using the same adapter rules. */
export function validateBusinessProgressEvidenceBinding(
  value: unknown,
): BusinessProgressEvidenceBinding {
  assertBinding(value as BusinessProgressEvidenceBinding);
  return structuredClone(value as BusinessProgressEvidenceBinding);
}

function assertBinding(value: BusinessProgressEvidenceBinding) {
  if (!value) reject('fresh native artifact binding is required');
  if (
    Object.keys(value).some(
      (key) =>
        ![
          'applicationId',
          'generation',
          'target',
          'identity',
          'fingerprint',
          'checks',
          'dependencies',
          'storageRevision',
        ].includes(key),
    )
  )
    reject('unexpected native binding fields');
  for (const field of [value.applicationId, value.target, value.fingerprint]) text(field);
  if (
    typeof value.generation !== 'string' ||
    !/^(0|[1-9][0-9]*)$/.test(value.generation) ||
    BigInt(value.generation) > 9223372036854775807n
  )
    reject('a canonical native generation is required');
  if (!value.identity || !Object.keys(value.identity).length)
    reject('explicit native artifact identity is required');
  if (
    !value.identity.fileId &&
    !(value.identity.resourceId && value.identity.tableId && value.identity.layer)
  )
    reject('native file or database layer identity is required');
  for (const field of Object.values(value.identity)) text(field);
  if (
    Object.keys(value.identity).some(
      (key) =>
        ![
          'applicationId',
          'fileId',
          'docType',
          'docId',
          'moduleId',
          'resourceId',
          'tableId',
          'draftTableId',
          'metadataTableId',
          'tableName',
          'layer',
          'generation',
          'nodeRevision',
          'contentRevision',
        ].includes(key),
    )
  )
    reject('unexpected native artifact identity fields');
  if (value.identity.applicationId && value.identity.applicationId !== value.applicationId)
    reject('artifact application identity does not match');
  if (value.identity.generation && value.identity.generation !== value.generation)
    reject('artifact generation does not match');
  if (!Array.isArray(value.checks) || !value.checks.length)
    reject('explicit target checks are required');
  for (const check of value.checks) {
    if (
      !check ||
      typeof check !== 'object' ||
      typeof check.pointer !== 'string' ||
      !/^(\/.*)?$/.test(check.pointer) ||
      Object.keys(check).some(
        (key) => !['pointer', 'equals', 'contains', 'equalsFrom'].includes(key),
      ) ||
      (!Object.hasOwn(check, 'equals') &&
        !Object.hasOwn(check, 'contains') &&
        !Object.hasOwn(check, 'equalsFrom')) ||
      (Object.hasOwn(check, 'contains') &&
        (typeof check.contains !== 'string' || !check.contains)) ||
      (Object.hasOwn(check, 'equalsFrom') &&
        (!validBatchReference(check.equalsFrom) ||
          Object.hasOwn(check, 'equals') ||
          Object.hasOwn(check, 'contains') ||
          !Object.hasOwn(value.dependencies ?? {}, check.equalsFrom!.target)))
    )
      reject('invalid native target check');
  }
  if (
    !value.dependencies ||
    typeof value.dependencies !== 'object' ||
    Array.isArray(value.dependencies)
  )
    reject('explicit dependency versions are required');
  for (const [key, version] of Object.entries(value.dependencies)) {
    text(key);
    text(version);
  }
  if (value.storageRevision) {
    if (Object.keys(value.storageRevision).sort().join(',') !== 'contentRevision,nodeRevision')
      reject('invalid native storage revision fields');
    for (const revision of Object.values(value.storageRevision)) {
      if (
        typeof revision !== 'string' ||
        !/^(0|[1-9][0-9]*)$/.test(revision) ||
        BigInt(revision) > 9223372036854775807n
      )
        reject('invalid native storage revision');
    }
  }
}

function evidence(
  expected: BusinessProgressEvidenceBinding,
  receipt: BusinessProgressHostReceipt,
  layer: 'runtime' | 'published',
  state: 'passed' | 'failed',
): BusinessProgressEvidence {
  return {
    target: expected.target,
    layer,
    source: 'platform-readback',
    evidenceId: receipt.sourceId,
    fingerprint: expected.fingerprint,
    checkedAt: receipt.completedAt,
    state,
    checks: structuredClone(expected.checks),
    dependencies: { ...expected.dependencies },
  };
}

function text(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value.trim() !== value)
    reject('nonempty exact native identity is required');
}
function integer(value: unknown, name: string, minimum = 0): asserts value is number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum)
    reject(`invalid ${name}`);
}
function reject(message: string): never {
  throw new Error(`Invalid business progress host evidence: ${message}.`);
}
