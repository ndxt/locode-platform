import { validateProjectGeneration } from './projectGeneration.js';
import { sha256Hex } from './sha256.js';
import type { LocodeStageRecord } from './stageRepository.js';
import type { LocodeWorkspaceNotCommittedProof } from './types.js';
import { isRecord } from './utils.js';

interface FrozenRecoveryIdentityBase {
  applicationId: string;
  operationId: string;
  transactionId: string;
  clientId: string;
  baseRevision: string;
  generation: string;
  nodeId: string;
  remoteId: string;
  originalRequestJson: string;
  requestDigest: string;
}

type FrozenRecoveryScope =
  | { fileType: 'api' }
  | {
      fileType: 'md';
      docType: 'plan';
    };

export type FrozenRecoveryIdentity = FrozenRecoveryIdentityBase & FrozenRecoveryScope;

const hex = /^[a-f0-9]{64}$/;
const unsupportedScopeMessage =
  "WORKSPACE_RESOLUTION_UNSUPPORTED: This resolver supports only one unpublished new API or one existing Markdown plan update. Existing API updates, other artifact types and batches are unsupported, including read-only use. No operation receipt was read or resolver request dispatched. Read the original stage and operation receipt first. Only after verifying workspaceCommitPending=true may mcp__locode_artifact__commit read that same stage's original receipt without replaying the write; committing an undispatched stage writes. Preserve unknown records and frozen requests; do not replay, clear or restage them.";
function required(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim())
    throw new Error('WORKSPACE_RESOLUTION_INVALID: missing frozen identity.');
  return value;
}
export function frozenRecoveryIdentity(stage: LocodeStageRecord): FrozenRecoveryIdentity {
  const request = stage.preparedRequest;
  if (
    !request ||
    !Array.isArray(request.operations) ||
    request.operations.length !== 1 ||
    !Array.isArray(stage.payload) ||
    stage.payload.length !== 1
  )
    throw new Error(unsupportedScopeMessage);
  const op = request.operations[0];
  const artifact = stage.payload[0];
  if (
    !isRecord(op) ||
    op.kind !== 'upsert' ||
    op.publish !== false ||
    !isRecord(op.node) ||
    !isRecord(op.draft) ||
    !isRecord(artifact) ||
    !isRecord(artifact.input)
  )
    throw new Error(unsupportedScopeMessage);
  const api =
    op.fileType === 'api' &&
    artifact.operation === 'create' &&
    artifact.input.fileType === 'api' &&
    op.expectedNodeRevision === undefined &&
    op.expectedContentRevision === undefined;
  const plan =
    op.fileType === 'md' &&
    artifact.operation === 'update' &&
    artifact.input.fileType === 'md' &&
    artifact.input.docType === 'plan' &&
    op.node.docType === 'plan' &&
    op.draft.docType === 'plan' &&
    typeof op.expectedNodeRevision === 'string' &&
    op.expectedNodeRevision.length > 0;
  if (!api && !plan) throw new Error(unsupportedScopeMessage);
  const nodeId = required(op.nodeId);
  const remoteId = required(op.remoteId);
  if (
    nodeId !== remoteId ||
    op.node.id !== nodeId ||
    op.node.remoteId !== remoteId ||
    op.node.fileType !== op.fileType ||
    op.draft.applicationId !== stage.applicationId ||
    artifact.fileId !== remoteId
  )
    throw new Error('WORKSPACE_RESOLUTION_INVALID: frozen artifact identities disagree.');
  let scope: FrozenRecoveryScope;
  if (api) {
    if (op.draft.optApiId !== remoteId)
      throw new Error('WORKSPACE_RESOLUTION_INVALID: frozen artifact identities disagree.');
    scope = { fileType: 'api' };
  } else {
    if (
      op.node.type !== 'file' ||
      op.draft.docId !== remoteId ||
      (artifact.input.fileId !== undefined && artifact.input.fileId !== remoteId)
    )
      throw new Error('WORKSPACE_RESOLUTION_INVALID: frozen plan identities disagree.');
    scope = { fileType: 'md', docType: 'plan' };
  }
  const originalRequestJson = JSON.stringify(request);
  return {
    applicationId: stage.applicationId,
    operationId: required(request.operationId),
    transactionId: required(request.transactionId),
    clientId: required(request.clientId),
    baseRevision: validateProjectGeneration(request.baseRevision),
    generation: validateProjectGeneration(request.expectedGeneration),
    nodeId,
    remoteId,
    originalRequestJson,
    requestDigest: sha256Hex(originalRequestJson),
    ...scope,
  };
}

function envelope(value: unknown, expected: FrozenRecoveryIdentity): Record<string, unknown> {
  if (
    !isRecord(value) ||
    value.applicationId !== expected.applicationId ||
    value.operationId !== expected.operationId ||
    !['committed', 'not-committed', 'unknown'].includes(String(value.status))
  )
    throw new Error('WORKSPACE_RESOLUTION_MISMATCH: operation envelope differs.');
  return value;
}

export function readRecoveryOutcome(
  value: unknown,
  expected: FrozenRecoveryIdentity,
  options: { requireRequestProof?: boolean; priorProof?: LocodeWorkspaceNotCommittedProof } = {},
):
  | { status: 'unknown'; reason: string }
  | { status: 'committed'; receipt: Record<string, unknown> }
  | { status: 'not-committed'; proof: LocodeWorkspaceNotCommittedProof } {
  const observed = envelope(value, expected);
  if (observed.status === 'unknown') {
    if (observed.result !== undefined && observed.result !== null)
      throw new Error('WORKSPACE_RESOLUTION_MISMATCH: unknown outcome has a result.');
    return {
      status: 'unknown',
      reason:
        typeof observed.reason === 'string' && /^[A-Z0-9_]+$/.test(observed.reason)
          ? observed.reason
          : 'OUTCOME_UNKNOWN',
    };
  }
  const r = observed.result;
  if (
    !isRecord(r) ||
    r.status !== observed.status ||
    r.applicationId !== expected.applicationId ||
    r.operationId !== expected.operationId ||
    r.transactionId !== expected.transactionId ||
    r.generation !== expected.generation
  )
    throw new Error('WORKSPACE_RESOLUTION_MISMATCH: original receipt identity differs.');
  if (observed.status === 'committed') {
    validateProjectGeneration(r.revision);
    if (BigInt(String(r.revision)) <= BigInt(expected.baseRevision))
      throw new Error('WORKSPACE_RESOLUTION_MISMATCH: committed revision did not advance.');
    if (
      options.requireRequestProof &&
      (observed.requestDigest !== expected.requestDigest ||
        typeof observed.fingerprint !== 'string' ||
        !hex.test(observed.fingerprint))
    )
      throw new Error('WORKSPACE_RESOLUTION_MISMATCH: committed request proof differs.');
    if (options.priorProof)
      throw new Error(
        'WORKSPACE_RESOLUTION_MISMATCH: a fenced operation cannot also be committed.',
      );
    return { status: 'committed', receipt: r };
  }
  if (
    r.clientId !== expected.clientId ||
    r.baseRevision !== expected.baseRevision ||
    r.requestDigest !== expected.requestDigest ||
    r.fenced !== true ||
    r.nodeId !== expected.nodeId ||
    r.remoteId !== expected.remoteId ||
    r.fileType !== expected.fileType ||
    (expected.fileType === 'md' && r.docType !== expected.docType) ||
    typeof r.fingerprint !== 'string' ||
    !hex.test(r.fingerprint)
  )
    throw new Error(
      'WORKSPACE_RESOLUTION_MISMATCH: absence proof does not match the frozen request.',
    );
  const proofRevision = validateProjectGeneration(r.proofRevision);
  const currentRevision = validateProjectGeneration(observed.currentRevision);
  if (
    BigInt(proofRevision) < BigInt(expected.baseRevision) ||
    BigInt(proofRevision) > BigInt(currentRevision)
  )
    throw new Error('WORKSPACE_RESOLUTION_MISMATCH: invalid proof revision.');
  const resolvedAt = required(r.resolvedAt);
  if (!Number.isFinite(Date.parse(resolvedAt)))
    throw new Error('WORKSPACE_RESOLUTION_MISMATCH: invalid proof timestamp.');
  const proof: LocodeWorkspaceNotCommittedProof = {
    status: 'not-committed',
    applicationId: expected.applicationId,
    operationId: expected.operationId,
    transactionId: expected.transactionId,
    clientId: expected.clientId,
    baseRevision: expected.baseRevision,
    generation: expected.generation,
    requestDigest: expected.requestDigest,
    fingerprint: r.fingerprint,
    fenced: true,
    proofRevision,
    resolvedAt,
    resolvedBy: required(r.resolvedBy),
    nodeId: expected.nodeId,
    remoteId: expected.remoteId,
    ...(expected.fileType === 'md'
      ? {
          fileType: 'md' as const,
          docType: 'plan' as const,
        }
      : { fileType: 'api' as const }),
  };
  if (options.priorProof && JSON.stringify(proof) !== JSON.stringify(options.priorProof))
    throw new Error('WORKSPACE_RESOLUTION_MISMATCH: durable proof changed between observations.');
  return { status: 'not-committed', proof };
}
