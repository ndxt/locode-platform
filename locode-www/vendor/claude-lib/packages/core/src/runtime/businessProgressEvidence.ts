import { canonical, fingerprint } from './batchValues.js';
import type { BatchProgress } from './batchProgress.js';
import { requirementBindings, requirementSourceReady } from './batchRequirements.js';
import { dependencyFingerprints } from './batchDependencies.js';

/** Exact platform identities only; display paths and model/execution metadata are not identities. */
export interface BusinessProgressArtifactIdentity {
  applicationId?: string;
  fileId?: string;
  fileType?: string;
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

/** Supplied by a host that has read the publication receipt/test run, never by a completion claim. */
export interface BusinessProgressEvidence {
  target: string;
  layer: 'published' | 'runtime';
  source: 'platform-readback' | 'test-run';
  evidenceId: string;
  fingerprint: string;
  checkedAt: number;
  state: 'passed' | 'failed' | 'unavailable' | 'unknown';
  requirements?: Record<string, string>;
  dependencies?: Record<string, string>;
  /** Restored receipts are recorded history, never a fresh acceptance observation. */
  historical?: true;
}

export const SAVED_TEST_ARTIFACT_NORMALIZER_ID = 'saved-test-execution-observation-v1';

/** Only the canonical saved run observation is mutable execution metadata. */
export function normalizeSavedTestArtifact(value: unknown): unknown {
  const copy = structuredClone(value);
  if (copy && typeof copy === 'object' && !Array.isArray(copy)) {
    const tests = (copy as Record<string, unknown>).tests;
    if (Array.isArray(tests)) {
      for (const test of tests) {
        if (test && typeof test === 'object' && !Array.isArray(test))
          delete (test as Record<string, unknown>).lastRun;
      }
    }
  }
  return copy;
}

/** The exact saved verifier digest: native identity plus the complete normalized implementation. */
export function savedTestArtifactFingerprint(
  content: unknown,
  identity: Record<string, string>,
): Promise<string> {
  return fingerprint({ identity, actual: normalizeSavedTestArtifact(content) });
}

/** Complete executable case content; descriptive metadata remains bound by the whole saved artifact. */
export function savedTestCaseDefinitionFingerprint(definition: {
  caseId: string;
  content: unknown;
}): Promise<string> {
  return savedTestArtifactFingerprint(
    { caseId: definition.caseId, content: definition.content },
    {},
  );
}

export interface BusinessProgressMountedPageObservation {
  applicationId: string;
  generation: string;
  nativeFileId: string;
  fileType: 'page' | 'mobile';
  sourceFingerprint: string;
  definitionFingerprint: string;
  gatewayFingerprints?: Record<string, string>;
  runId: number;
  startedAt: number;
  completedAt: number;
}

const mountedPageReceipts = new WeakMap<
  BusinessProgressRuntimeCase,
  {
    observation: BusinessProgressMountedPageObservation;
    snapshot: string;
  }
>();

/** Privileged host closure. JSON results and passed flags cannot acquire its private observation. */
export function createBusinessProgressPageHostCapture() {
  const actualResults = new WeakMap<object, BusinessProgressMountedPageObservation>();
  return {
    observe(result: object, observation: BusinessProgressMountedPageObservation): void {
      actualResults.set(result, structuredClone(observation));
    },
    capture(result: object, receipt: BusinessProgressRuntimeCase): BusinessProgressRuntimeCase {
      const observation = actualResults.get(result);
      if (!observation && receipt.executor === 'page-host' && receipt.outcome === 'completed')
        receipt.outcome = 'unavailable';
      if (!observation || receipt.executor !== 'page-host' || receipt.outcome !== 'completed')
        return receipt;
      mountedPageReceipts.set(receipt, {
        observation: structuredClone(observation),
        snapshot: canonical(receipt),
      });
      return receipt;
    },
  };
}

/** Only propagate an already trusted exact current object; JSON/history never gain host provenance. */
export function cloneBusinessProgressRuntimeCase(
  receipt: BusinessProgressRuntimeCase,
): BusinessProgressRuntimeCase {
  const copy = structuredClone(receipt);
  const observed = mountedPageReceipts.get(receipt);
  if (observed && observed.snapshot === canonical(receipt))
    mountedPageReceipts.set(copy, {
      observation: structuredClone(observed.observation),
      snapshot: canonical(copy),
    });
  return copy;
}

/** Fresh observations from the platform host, including the source of the requirement denominator. */
export interface BusinessProgressEvidenceBinding {
  applicationId: string;
  generation: string;
  target: string;
  identity: BusinessProgressArtifactIdentity;
  fingerprint: string;
  requirements: Record<string, string>;
  dependencies: Record<string, string>;
  /** Native IDs for registered file dependencies that lifecycle tests actually invoke. */
  dependencyFileIds?: Record<string, string>;
  requirementSource?: { fileId: string; fingerprint: string };
  /** Honest native storage versions; lastRun persistence can change these without changing intent. */
  storageRevision?: { nodeRevision: string; contentRevision: string };
  /** Fresh host-only sidecar, computed from the native body; never a public proof input. */
  runtimeSource?: {
    fingerprint: string;
    caseFingerprints: Record<string, string>;
    dependencyFingerprints?: Record<string, string>;
  };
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

/** Structural subset of the existing Test Center/stdio TestRunResult; raw bodies stay in the host. */
export interface BusinessProgressNativeTestResult {
  status: 'passed' | 'failed' | 'skipped';
  duration: number;
  assertionResults: Array<{ id?: string | undefined; name: string; passed: boolean }>;
  requestLogs: Array<{ status?: number | undefined }>;
  error?: string | undefined;
}

export interface BusinessProgressRuntimeCase {
  caseId: string;
  applicationId: string;
  targetFileId: string;
  targetFileType: 'api' | 'page' | 'mobile';
  kind: 'api' | 'page' | 'api-static' | 'page-static';
  /** The branch actually invoked by the host, never inferred from a passed summary. */
  executor: 'api-remote' | 'page-host' | 'api-sandbox' | 'static' | 'unavailable';
  /** Native transport/runner outcome; a caught timeout may otherwise be flattened to status failed. */
  outcome: 'completed' | 'unknown' | 'unavailable';
  /** Actual native invocation/mounted preview identities, not the saved case's target labels. */
  executedTargetFileIds: string[];
  runId: number;
  startedAt: number;
  completedAt: number;
  /** Read from the saved definition before running; page uses its complete step count. */
  expectedAssertions: number;
  /** Required for page behavior; zero-step page runners currently return passed. */
  pageSteps?: number;
  result: BusinessProgressNativeTestResult;
}

export interface BusinessProgressSavedTestRun {
  status: 'completed' | 'failed' | 'timeout' | 'running';
  runId: number;
  /** Enabled runtime cases selected from the saved version, including every required case. */
  requiredCaseIds: string[];
  /** Captured by the current executor; persisted lastRun alone has no run identity. */
  cases: BusinessProgressRuntimeCase[];
}

export interface BusinessProgressSavedCaseDefinition {
  caseId: string;
  content: {
    kind: BusinessProgressRuntimeCase['kind'];
    assertions?: unknown[] | undefined;
    steps?: unknown[] | undefined;
    cleanupSteps?: unknown[] | undefined;
  };
}

/** Capture the actual runner branch and invocation IDs at execution, without exporting request bodies. */
export function captureBusinessProgressRuntimeCase(input: {
  definition: BusinessProgressSavedCaseDefinition;
  applicationId: string;
  targetFileId: string;
  targetFileType: BusinessProgressRuntimeCase['targetFileType'];
  runId: number;
  startedAt: number;
  completedAt: number;
  executor: BusinessProgressRuntimeCase['executor'];
  outcome: BusinessProgressRuntimeCase['outcome'];
  executedTargetFileIds: string[];
  result: BusinessProgressNativeTestResult;
}): BusinessProgressRuntimeCase {
  const { content } = input.definition;
  const page = content.kind === 'page';
  const steps = [...(content.steps ?? []), ...(content.cleanupSteps ?? [])];
  const expectedAssertions = page
    ? (content.steps?.length ?? 0)
    : steps.length
      ? steps.reduce<number>((count, step) => {
          const assertions =
            step && typeof step === 'object'
              ? (step as { assertions?: unknown }).assertions
              : undefined;
          return count + (Array.isArray(assertions) ? assertions.length : 0);
        }, 0)
      : (content.assertions?.length ?? 0);
  return {
    caseId: input.definition.caseId,
    applicationId: input.applicationId,
    targetFileId: input.targetFileId,
    targetFileType: input.targetFileType,
    kind: content.kind,
    executor: input.executor,
    outcome: input.outcome,
    executedTargetFileIds: [...new Set(input.executedTargetFileIds)],
    runId: input.runId,
    startedAt: input.startedAt,
    completedAt: input.completedAt,
    expectedAssertions,
    ...(page ? { pageSteps: content.steps?.length ?? 0 } : {}),
    result: {
      status: input.result.status,
      duration: input.result.duration,
      assertionResults: input.result.assertionResults.map((assertion) => ({
        ...(assertion.id ? { id: assertion.id } : {}),
        name: assertion.name,
        passed: assertion.passed,
      })),
      requestLogs: input.result.requestLogs.map((request) => ({
        ...(request.status !== undefined ? { status: request.status } : {}),
      })),
      ...(input.result.error
        ? {
            error:
              input.outcome === 'unavailable'
                ? 'native-executor-unavailable'
                : 'native-execution-failed',
          }
        : {}),
    },
  };
}

/** Trusted ledger projection, with the existing requirement and dependency rules. */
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
  if (
    !batch.requirements ||
    !requirementSourceReady(batch) ||
    batch.requirements.knownIds.some((id) => !batch.requirements!.rows.some((row) => row.id === id))
  )
    reject('the complete registered requirement source is not verified');
  const requirements = requirementBindings(batch, target);
  if (
    !Object.keys(requirements).length ||
    canonical(requirements) !== canonical(verification.requirements ?? {})
  )
    reject('target requirement revisions are missing or stale');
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
  const source = batch.items.find((candidate) => candidate.path === batch.requirements!.source);
  const sourceId = source?.verification?.identity?.fileId;
  if (
    !sourceId ||
    !batch.requirements.sourceFingerprint ||
    !sameEpoch(source?.verification?.identity)
  )
    reject('native requirement source identity is missing');
  return validateBusinessProgressEvidenceBinding({
    applicationId,
    generation,
    target,
    identity: verification.identity,
    fingerprint: verification.fingerprint,
    requirements,
    dependencies,
    dependencyFileIds: Object.fromEntries(
      (item.dependencies ?? []).flatMap((path) => {
        const fileId = batch.items.find((candidate) => candidate.path === path)?.verification
          ?.identity?.fileId;
        return fileId ? [[path, fileId]] : [];
      }),
    ),
    requirementSource: { fileId: sourceId, fingerprint: batch.requirements.sourceFingerprint },
  });
}

/** Reuses actual Test Center results; aggregate totals and static/sandbox passes are insufficient. */
export function savedTestRunEvidence(
  expected: BusinessProgressEvidenceBinding,
  receipt: BusinessProgressHostReceipt,
  run: BusinessProgressSavedTestRun,
): BusinessProgressEvidence {
  assertReceipt(expected, receipt, true);
  if (run.status !== 'completed') reject('the saved test run is not completed');
  integer(run.runId, 'native test run ID');
  if (receipt.sourceId !== String(run.runId)) reject('native test run ID does not match source ID');
  if (!Array.isArray(run.requiredCaseIds) || !run.requiredCaseIds.length)
    reject('a nonempty complete runtime case selection is required');
  for (const caseId of run.requiredCaseIds) text(caseId);
  if (new Set(run.requiredCaseIds).size !== run.requiredCaseIds.length)
    reject('duplicate required runtime case');
  if (
    !Array.isArray(run.cases) ||
    new Set(run.cases.map((item) => item.caseId)).size !== run.cases.length ||
    canonical([...run.requiredCaseIds].sort()) !==
      canonical(run.cases.map((item) => item.caseId).sort())
  )
    reject('runtime results do not cover the exact saved case selection');
  if (!expected.identity.fileId) reject('runtime tests require a native artifact file ID');
  let failed = false;
  for (const item of run.cases) {
    if (
      item.applicationId !== expected.applicationId ||
      item.targetFileId !== expected.identity.fileId ||
      item.targetFileType !== expected.identity.fileType
    )
      reject('runtime case targets a different native artifact');
    if (item.runId !== run.runId) reject('runtime case belongs to another run');
    assertInterval(item.startedAt, item.completedAt, receipt);
    if (item.outcome !== 'completed') reject('native runtime outcome is unknown or unavailable');
    if (!Array.isArray(item.executedTargetFileIds) || !item.executedTargetFileIds.length)
      reject('native runtime execution target identity is missing');
    for (const fileId of item.executedTargetFileIds) text(fileId);
    if (!item.executedTargetFileIds.includes(expected.identity.fileId))
      reject('runtime execution did not observe the artifact being accepted');
    const registeredFiles = new Set([
      expected.identity.fileId,
      ...Object.values(expected.dependencyFileIds ?? {}),
    ]);
    if (item.executedTargetFileIds.some((fileId) => !registeredFiles.has(fileId)))
      reject('runtime execution invoked an artifact without a bound dependency version');
    const api = item.kind === 'api' && item.executor === 'api-remote';
    const page = item.kind === 'page' && item.executor === 'page-host';
    if (!api && !page) reject('static, sandbox or unavailable execution is not runtime evidence');
    if ((api && item.targetFileType !== 'api') || (page && item.targetFileType === 'api'))
      reject('runtime executor does not match the artifact type');
    integer(item.expectedAssertions, 'saved assertion count', 1);
    if (page) {
      integer(item.pageSteps, 'saved page step count', 1);
      if (item.expectedAssertions !== item.pageSteps)
        reject('page evidence must cover the saved behavior steps');
    }
    const result = item.result;
    if (!result || !['passed', 'failed'].includes(result.status))
      reject('runtime case has no terminal execution result');
    if (!Number.isFinite(result.duration) || result.duration < 0)
      reject('invalid native test duration');
    if (!Array.isArray(result.assertionResults) || !Array.isArray(result.requestLogs))
      reject('native test observations are missing');
    for (const assertion of result.assertionResults) {
      text(assertion.name);
      if (typeof assertion.passed !== 'boolean') reject('invalid native assertion result');
    }
    if (result.error?.endsWith('-unavailable')) reject('the native executor is unavailable');
    if (
      api &&
      (!result.requestLogs.length ||
        result.requestLogs.some(
          (entry) => !Number.isInteger(entry.status) || entry.status! < 100 || entry.status! > 599,
        ))
    )
      reject('API result has no native execution response');
    // A completed native failure remains a failure, including cleanup and early assertion failures.
    if (result.status === 'failed') {
      if (!result.error && !result.assertionResults.some((assertion) => !assertion.passed))
        reject('native failure has no observed error or failed assertion');
      failed = true;
      if (page) assertMountedPageSource(item, receipt, run.requiredCaseIds);
      continue;
    }
    if (
      result.error ||
      result.assertionResults.some((assertion) => !assertion.passed) ||
      result.assertionResults.length < item.expectedAssertions ||
      (page && result.assertionResults.length !== item.pageSteps)
    )
      reject('passed result lacks the complete saved assertions');
    if (page) assertMountedPageSource(item, receipt, run.requiredCaseIds);
  }
  return evidence(expected, receipt, 'runtime', failed ? 'failed' : 'passed');
}

function assertMountedPageSource(
  item: BusinessProgressRuntimeCase,
  receipt: BusinessProgressHostReceipt,
  requiredCaseIds: string[],
) {
  const actual = mountedPageReceipts.get(item);
  if (!actual || actual.snapshot !== canonical(item))
    reject('a current trusted mounted page receipt is required');
  const observation = actual.observation;
  integer(observation.runId, 'mounted page run ID');
  if (
    observation.runId !== item.runId ||
    observation.startedAt < item.startedAt ||
    observation.completedAt > item.completedAt
  )
    reject('mounted page observation belongs to another execution interval or run');
  for (const binding of [receipt.before, receipt.after]) {
    if (
      observation.applicationId !== binding.applicationId ||
      observation.generation !== binding.generation ||
      observation.nativeFileId !== binding.identity.fileId ||
      observation.fileType !== binding.identity.fileType
    )
      reject('mounted page native owner, application or generation changed');
    if (
      !binding.runtimeSource ||
      binding.runtimeSource.fingerprint !== observation.sourceFingerprint ||
      binding.runtimeSource.caseFingerprints[item.caseId] !== observation.definitionFingerprint
    )
      reject('mounted implementation or executed case differs from the fresh native saved source');
    if (
      canonical(Object.keys(binding.runtimeSource.caseFingerprints).sort()) !==
      canonical([...requiredCaseIds].sort())
    )
      reject('mounted page run does not cover the complete native saved runtime case selection');
    for (const fileId of item.executedTargetFileIds.filter(
      (fileId) => fileId !== item.targetFileId,
    )) {
      const actualDigest = observation.gatewayFingerprints?.[fileId];
      if (!actualDigest || binding.runtimeSource.dependencyFingerprints?.[fileId] !== actualDigest)
        reject('actual loaded Gateway definition differs from its fresh native dependency source');
    }
  }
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
  fileType: 'api' | 'page' | 'mobile' | 'flow';
  confirmPublish: boolean;
  expectedDraftDigest: string;
  /** Opaque native publication status field: flow uses a digest, API/page use workspace versions. */
  expectedPublicationRevision: string | null;
}

/** Structural subset of the existing artifactPublication result, rather than a new publication runner. */
export interface BusinessProgressArtifactPublication {
  ok: boolean;
  fileId: string;
  fileType: 'api' | 'page' | 'mobile' | 'flow';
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
  fileType: BusinessProgressArtifactPublicationReview['fileType'],
  publishedDigest: string,
): string {
  text(fileId);
  text(publishedDigest);
  if (!['api', 'page', 'mobile', 'flow'].includes(fileType))
    reject('unsupported native publication artifact type');
  return `host-publication-observation://${fileType}/${encodeURIComponent(fileId)}?digest=${encodeURIComponent(publishedDigest)}`;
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
    reviewed.fileType !== expected.identity.fileType ||
    publication.fileId !== reviewed.fileId ||
    publication.fileType !== reviewed.fileType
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
    artifactPublicationEvidenceSourceId(reviewed.fileId, reviewed.fileType, status.publishedDigest)
  )
    reject('native published version observation does not match source ID');
  // A confirmed already-published observation or lost-POST acknowledgment may be reconciled
  // by this exact fresh readback. Neither implies another write, nor permits a write replay.
  return evidence(expected, receipt, 'published', 'passed');
}

function assertReceipt(
  expected: BusinessProgressEvidenceBinding,
  receipt: BusinessProgressHostReceipt,
  allowExecutionStorageChange = false,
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
    const stable = (binding: BusinessProgressEvidenceBinding) => {
      const copy = structuredClone(binding);
      delete copy.runtimeSource;
      if (allowExecutionStorageChange) delete copy.storageRevision;
      return copy;
    };
    if (canonical(stable(observed)) !== canonical(stable(expected)))
      reject('source, artifact, generation, requirement or dependency versions changed');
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
          'requirements',
          'dependencies',
          'dependencyFileIds',
          'requirementSource',
          'storageRevision',
          'runtimeSource',
        ].includes(key),
    )
  )
    reject('unexpected native binding fields');
  for (const field of [value.applicationId, value.target, value.fingerprint]) text(field);
  if (value.runtimeSource) {
    if (typeof value.runtimeSource !== 'object' || Array.isArray(value.runtimeSource))
      reject('invalid native runtime source sidecar');
    if (
      Object.keys(value.runtimeSource).some(
        (field) => !['fingerprint', 'caseFingerprints', 'dependencyFingerprints'].includes(field),
      )
    )
      reject('invalid native runtime source sidecar');
    text(value.runtimeSource.fingerprint);
    if (
      !value.runtimeSource.caseFingerprints ||
      typeof value.runtimeSource.caseFingerprints !== 'object' ||
      Array.isArray(value.runtimeSource.caseFingerprints)
    )
      reject('invalid saved runtime case fingerprints');
    for (const [caseId, digest] of Object.entries(value.runtimeSource.caseFingerprints)) {
      text(caseId);
      text(digest);
    }
    if (value.runtimeSource.dependencyFingerprints) {
      if (
        typeof value.runtimeSource.dependencyFingerprints !== 'object' ||
        Array.isArray(value.runtimeSource.dependencyFingerprints)
      )
        reject('invalid native Gateway dependency fingerprints');
      for (const [fileId, digest] of Object.entries(value.runtimeSource.dependencyFingerprints)) {
        text(fileId);
        text(digest);
      }
    }
  }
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
          'fileType',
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
  for (const versions of [value.requirements, value.dependencies]) {
    if (!versions || typeof versions !== 'object' || Array.isArray(versions))
      reject('explicit requirement and dependency versions are required');
    for (const [key, version] of Object.entries(versions)) {
      text(key);
      text(version);
    }
  }
  if (Object.keys(value.requirements).length && !value.requirementSource)
    reject('requirement source identity/version is required');
  if (value.requirementSource) {
    text(value.requirementSource.fileId);
    text(value.requirementSource.fingerprint);
  }
  if (value.dependencyFileIds) {
    if (typeof value.dependencyFileIds !== 'object' || Array.isArray(value.dependencyFileIds))
      reject('invalid native file dependency identity map');
    for (const [target, fileId] of Object.entries(value.dependencyFileIds)) {
      text(fileId);
      if (!Object.hasOwn(value.dependencies, target))
        reject('native file dependency has no registered version');
    }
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

function assertInterval(startedAt: number, completedAt: number, host: BusinessProgressHostReceipt) {
  integer(startedAt, 'case start time');
  integer(completedAt, 'case completion time');
  if (startedAt < host.startedAt || completedAt < startedAt || completedAt > host.completedAt)
    reject('runtime case is outside the current host execution');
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
    source: layer === 'runtime' ? 'test-run' : 'platform-readback',
    evidenceId: receipt.sourceId,
    fingerprint: expected.fingerprint,
    checkedAt: receipt.completedAt,
    state,
    requirements: { ...expected.requirements },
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
