import {
  approvalReadbackEvidence,
  artifactPublicationEvidence,
  artifactPublicationEvidenceSourceId,
  databasePublicationEvidence,
  validateBusinessProgressEvidenceBinding,
  type BusinessProgressApprovalExpectation,
  type BusinessProgressApprovalReadback,
  type BusinessProgressArtifactIdentity,
  type BusinessProgressArtifactPublication,
  type BusinessProgressArtifactPublicationReview,
  type BusinessProgressDatabasePublication,
  type BusinessProgressEvidence,
  type BusinessProgressEvidenceBinding,
  type BusinessProgressHostReceipt,
} from '@local/claude-code-agent-core/browser';
import { artifactDiffDigest } from './artifactDiff.js';

export interface LocodeBusinessAcceptanceOptions {
  /** Host native readback, including current target/check and dependency versions. */
  readFreshBinding(target: string): Promise<BusinessProgressEvidenceBinding>;
  now?: () => number;
}

export interface LocodeBusinessAcceptanceObservation {
  origin: 'platform-host';
  sourceId: string;
  nativeIdentity: BusinessProgressArtifactIdentity;
  applicationId: string;
  generation: string;
  storageBefore?: BusinessProgressEvidenceBinding['storageRevision'];
  storageAfter?: BusinessProgressEvidenceBinding['storageRevision'];
  startedAt: number;
  completedAt: number;
}

export interface LocodeBusinessAcceptanceResult<T> {
  result?: T;
  evidence?: BusinessProgressEvidence;
  observation?: LocodeBusinessAcceptanceObservation;
  acceptance: { state: 'verified' | 'unverified' | 'unknown'; reason?: string };
  /** Invocation of the supplied host callback, not a claim of delivery or a business write. */
  callbackInvoked: boolean;
  /** An ambiguous callback may have performed a write; evidence collection never replays it. */
  automaticRetryAllowed: false;
}

/**
 * Host-only orchestration around existing executors. Public MCP inputs must not
 * supply callbacks, bindings or receipts. This service owns no runner, ledger,
 * permissions, stage repository or write retry mechanism.
 */
export class LocodeBusinessAcceptanceService {
  private readonly now: () => number;

  constructor(private readonly options: LocodeBusinessAcceptanceOptions) {
    this.now = options.now ?? Date.now;
  }

  observeArtifactPublication(
    expected: BusinessProgressEvidenceBinding,
    reviewed: BusinessProgressArtifactPublicationReview,
    publish: () => Promise<BusinessProgressArtifactPublication>,
  ): Promise<LocodeBusinessAcceptanceResult<BusinessProgressArtifactPublication>> {
    return this.observe(
      expected,
      publish,
      (result) =>
        artifactPublicationEvidenceSourceId(
          result.fileId,
          result.fileType,
          result.status?.publishedDigest ?? '',
        ),
      (binding, receipt, result) => artifactPublicationEvidence(binding, receipt, reviewed, result),
      (result) => result.readback === 'unknown',
    );
  }

  observeDatabasePublication(
    expected: BusinessProgressEvidenceBinding,
    reviewedPreviewFingerprint: string,
    publish: () => Promise<BusinessProgressDatabasePublication>,
  ): Promise<LocodeBusinessAcceptanceResult<BusinessProgressDatabasePublication>> {
    return this.observe(
      expected,
      publish,
      (result) => result.publishResult.attemptId,
      (binding, receipt, result) =>
        databasePublicationEvidence(binding, receipt, reviewedPreviewFingerprint, result),
      (result) => result.publishResult.status === 'unknown',
    );
  }

  /** Proof collection cannot block a publication already authorized by the original native handler. */
  observeAuthorizedArtifactPublication(
    expected: BusinessProgressEvidenceBinding | undefined,
    reviewed: BusinessProgressArtifactPublicationReview,
    publish: () => Promise<BusinessProgressArtifactPublication>,
  ): Promise<LocodeBusinessAcceptanceResult<BusinessProgressArtifactPublication>> {
    return this.observe(
      expected,
      publish,
      (result) =>
        artifactPublicationEvidenceSourceId(
          result.fileId,
          result.fileType,
          result.status?.publishedDigest ?? '',
        ),
      (binding, receipt, result) => artifactPublicationEvidence(binding, receipt, reviewed, result),
      (result) => result.readback === 'unknown',
      true,
    );
  }

  observeAuthorizedDatabasePublication(
    expected: BusinessProgressEvidenceBinding | undefined,
    reviewedPreviewFingerprint: string,
    publish: () => Promise<BusinessProgressDatabasePublication>,
  ): Promise<LocodeBusinessAcceptanceResult<BusinessProgressDatabasePublication>> {
    return this.observe(
      expected,
      publish,
      (result) => result.publishResult.attemptId,
      (binding, receipt, result) =>
        databasePublicationEvidence(binding, receipt, reviewedPreviewFingerprint, result),
      (result) => result.publishResult.status === 'unknown',
      true,
    );
  }

  observeApproval(
    expected: BusinessProgressEvidenceBinding,
    reviewed: BusinessProgressApprovalExpectation,
    readback: () => Promise<BusinessProgressApprovalReadback>,
  ): Promise<LocodeBusinessAcceptanceResult<BusinessProgressApprovalReadback>> {
    return this.observe(
      expected,
      readback,
      (result) => result.flowInstId,
      (binding, receipt, result) => approvalReadbackEvidence(binding, receipt, reviewed, result),
      () => false,
    );
  }

  private async observe<T>(
    expected: BusinessProgressEvidenceBinding | undefined,
    execute: () => Promise<T>,
    sourceId: (result: T) => string,
    adapt: (
      binding: BusinessProgressEvidenceBinding,
      receipt: BusinessProgressHostReceipt,
      result: T,
    ) => BusinessProgressEvidence,
    unknown: (result: T) => boolean,
    executeWhenUnbound = false,
  ): Promise<LocodeBusinessAcceptanceResult<T>> {
    let binding: BusinessProgressEvidenceBinding | undefined;
    let before: BusinessProgressEvidenceBinding | undefined;
    let bindingError: unknown;
    try {
      binding = validateBusinessProgressEvidenceBinding(expected);
      before = validateBusinessProgressEvidenceBinding(
        await this.options.readFreshBinding(binding.target),
      );
      const comparable = (value: BusinessProgressEvidenceBinding) => {
        const copy = structuredClone(value);
        if (executeWhenUnbound) delete copy.storageRevision;
        return copy;
      };
      if (
        (await artifactDiffDigest(comparable(binding))) !==
        (await artifactDiffDigest(comparable(before)))
      )
        throw new Error('Native source or target versions changed before execution.');
      if (executeWhenUnbound && before.storageRevision)
        binding = { ...binding, storageRevision: { ...before.storageRevision } };
    } catch (error) {
      if (!executeWhenUnbound) return rejected(false, 'unverified', error);
      bindingError = error;
    }
    const startedAt = this.now();
    let result: T;
    try {
      // Exactly one callback invocation, including on transport errors or unknown write outcomes.
      result = await execute();
    } catch (error) {
      if (executeWhenUnbound) throw error;
      return rejected(true, 'unknown', error);
    }
    if (!binding || !before || bindingError !== undefined)
      return { ...rejected<T>(true, 'unverified', bindingError), result };
    let after: BusinessProgressEvidenceBinding;
    try {
      after = validateBusinessProgressEvidenceBinding(
        await this.options.readFreshBinding(binding.target),
      );
    } catch (error) {
      // A missing fresh read cannot turn an earlier operation into acceptance.
      return { ...rejected<T>(true, 'unknown', error), result };
    }
    try {
      const completedAt = this.now();
      const receipt: BusinessProgressHostReceipt = {
        origin: 'platform-host',
        sourceId: sourceId(result),
        startedAt,
        completedAt,
        before,
        after,
      };
      const observation: LocodeBusinessAcceptanceObservation = {
        origin: 'platform-host',
        sourceId: receipt.sourceId,
        nativeIdentity: structuredClone(binding.identity),
        applicationId: binding.applicationId,
        generation: binding.generation,
        ...(before.storageRevision ? { storageBefore: before.storageRevision } : {}),
        ...(after.storageRevision ? { storageAfter: after.storageRevision } : {}),
        startedAt,
        completedAt,
      };
      const proof = adapt(binding, receipt, result);
      return {
        result,
        evidence: proof,
        observation,
        acceptance: { state: proof.state === 'passed' ? 'verified' : 'unverified' },
        callbackInvoked: true,
        automaticRetryAllowed: false,
      };
    } catch (error) {
      let ambiguous = true;
      try {
        ambiguous = unknown(result);
      } catch {
        /* Missing native results are unknown. */
      }
      return { ...rejected<T>(true, ambiguous ? 'unknown' : 'unverified', error), result };
    }
  }
}

function rejected<T>(
  callbackInvoked: boolean,
  state: LocodeBusinessAcceptanceResult<T>['acceptance']['state'],
  error: unknown,
): LocodeBusinessAcceptanceResult<T> {
  return {
    acceptance: { state, reason: error instanceof Error ? error.message : String(error) },
    callbackInvoked,
    automaticRetryAllowed: false,
  };
}
