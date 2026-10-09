import { validateProjectGeneration } from './projectGeneration.js';
import { sha256Hex } from './sha256.js';
import type { LocodeStageRecord } from './stageRepository.js';
import type { LocodeWorkspaceNotCommittedProof } from './types.js';
import { isRecord } from './utils.js';

export interface FrozenRecoveryIdentity {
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

const hex = /^[a-f0-9]{64}$/;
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
    throw new Error('WORKSPACE_RESOLUTION_UNSUPPORTED: only one frozen new API is supported.');
  const op = request.operations[0];
  const artifact = stage.payload[0];
  if (
    !isRecord(op) ||
    op.kind !== 'upsert' ||
    op.fileType !== 'api' ||
    op.publish !== false ||
    !isRecord(op.node) ||
    !isRecord(op.draft) ||
    op.expectedNodeRevision !== undefined ||
    op.expectedContentRevision !== undefined ||
    !isRecord(artifact) ||
    artifact.operation !== 'create' ||
    !isRecord(artifact.input) ||
    artifact.input.fileType !== 'api'
  )
    throw new Error(
      'WORKSPACE_RESOLUTION_UNSUPPORTED: updates, batches and publishing are excluded.',
    );
  const nodeId = required(op.nodeId);
  const remoteId = required(op.remoteId);
  if (
    nodeId !== remoteId ||
    op.node.id !== nodeId ||
    op.node.remoteId !== remoteId ||
    op.node.fileType !== 'api' ||
    op.draft.optApiId !== remoteId ||
    op.draft.applicationId !== stage.applicationId ||
    artifact.fileId !== remoteId
  )
    throw new Error('WORKSPACE_RESOLUTION_INVALID: frozen artifact identities disagree.');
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
    r.fileType !== 'api' ||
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
    fileType: 'api',
  };
  if (options.priorProof && JSON.stringify(proof) !== JSON.stringify(options.priorProof))
    throw new Error('WORKSPACE_RESOLUTION_MISMATCH: durable proof changed between observations.');
  return { status: 'not-committed', proof };
}
