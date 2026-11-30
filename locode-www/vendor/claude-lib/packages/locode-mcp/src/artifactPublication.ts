import type { LocodeBackendClient } from './client.js';
import type { LocodeArtifactValidationResult } from './types.js';
import { isRecord } from './utils.js';
import { validateProjectGeneration } from './projectGeneration.js';

export const SAVED_ARTIFACT_PUBLICATION_DOC_TYPES = [
  'api',
  'page',
  'mobile',
  'react-page',
  'flow',
] as const;

export interface LocodeArtifactPublicationInput {
  /** Native saved resource ID, not a workspace alias or path. */
  fileId: string;
  docType: (typeof SAVED_ARTIFACT_PUBLICATION_DOC_TYPES)[number];
  confirmPublish?: boolean;
  expectedDraftDigest?: string;
}

export interface LocodeArtifactPublicationStatus {
  status: 'unpublished' | 'published' | 'modified';
  hasPublishedVersion: boolean;
  draftDigest: string;
  publishedDigest: string | null;
  contentRevision: string | null;
  /** Native published workflow version; present only for flow, null when unpublished. */
  flowVersion?: number | null;
}

export interface LocodeArtifactPublicationResult {
  ok: boolean;
  fileId: string;
  docType: LocodeArtifactPublicationInput['docType'];
  writeAttempted: boolean;
  requiresConfirmation: boolean;
  readback: 'observed' | 'unknown';
  status?: LocodeArtifactPublicationStatus;
  validation?: LocodeArtifactValidationResult;
  acknowledgment?: 'observed' | 'unknown' | 'invalid';
  error?: string;
  /** Confirmation is suggested only after fresh validation. Errors never suggest a write replay. */
  nextAction?:
    | { kind: 'confirm_publish'; input: Required<LocodeArtifactPublicationInput> }
    | { kind: 'none' };
  runtimeAcceptance: 'unverified';
}

/** Publish only a reviewed native digest; never retry a POST after an uncertain outcome. */
export async function publishSavedArtifact(
  client: LocodeBackendClient,
  applicationId: string,
  input: LocodeArtifactPublicationInput,
  validateSaved: () => Promise<LocodeArtifactValidationResult>,
  expectedGeneration: string,
  onReviewedVersion?: ((status: Readonly<LocodeArtifactPublicationStatus>) => void) | undefined,
): Promise<LocodeArtifactPublicationResult> {
  validateProjectGeneration(expectedGeneration);
  if (
    typeof input.fileId !== 'string' ||
    !input.fileId.trim() ||
    !SAVED_ARTIFACT_PUBLICATION_DOC_TYPES.includes(input.docType)
  )
    throw new Error('A native saved fileId and supported publication docType are required.');
  if (input.confirmPublish !== undefined && typeof input.confirmPublish !== 'boolean')
    throw new Error('confirmPublish must be a boolean.');
  if (input.expectedDraftDigest !== undefined && typeof input.expectedDraftDigest !== 'string')
    throw new Error('expectedDraftDigest must be a string.');
  if (input.confirmPublish === true && !input.expectedDraftDigest?.trim())
    throw new Error('Review the preview and provide its expectedDraftDigest before publishing.');
  const kind = input.docType === 'api' ? 'dde' : 'page';
  const idKey =
    input.docType === 'api' ? 'optApiId' : input.docType === 'flow' ? 'flowCode' : 'pageId';
  const readStatus = async (): Promise<LocodeArtifactPublicationStatus> => {
    const observed = await client.request<unknown>(
      input.docType === 'flow'
        ? `/flow/define/publication-status/${encodeURIComponent(input.fileId)}`
        : `/${kind}/info/publication-status`,
      {
        query: { applicationId },
      },
    );
    const rows = input.docType === 'flow' ? [observed] : observed;
    if (!Array.isArray(rows)) throw new Error('Publication status is not a complete array.');
    const matches = rows.filter(isRecord).filter((row) => row[idKey] === input.fileId);
    if (matches.length !== 1)
      throw new Error('Native publication identity is missing or ambiguous.');
    const row = matches[0]!;
    if (
      (input.docType === 'flow' &&
        (row.applicationId !== applicationId || row.docType !== 'flow')) ||
      (kind === 'page' && row.docType !== input.docType) ||
      !['unpublished', 'published', 'modified'].includes(String(row.status)) ||
      typeof row.hasPublishedVersion !== 'boolean' ||
      typeof row.draftDigest !== 'string' ||
      !row.draftDigest ||
      (row.hasPublishedVersion
        ? typeof row.publishedDigest !== 'string' || !row.publishedDigest
        : row.publishedDigest != null) ||
      (row.status === 'unpublished') !== !row.hasPublishedVersion ||
      (row.contentRevision != null && typeof row.contentRevision !== 'string') ||
      (input.docType === 'flow' &&
        (row.hasPublishedVersion
          ? !Number.isSafeInteger(row.flowVersion) || (row.flowVersion as number) < 1
          : row.flowVersion != null))
    )
      throw new Error('Publication status has incomplete identity/version evidence.');
    return {
      status: row.status as LocodeArtifactPublicationStatus['status'],
      hasPublishedVersion: row.hasPublishedVersion,
      draftDigest: row.draftDigest,
      // Fastjson omits null DTO fields on the current native wire contract.
      publishedDigest: typeof row.publishedDigest === 'string' ? row.publishedDigest : null,
      contentRevision: row.contentRevision ?? null,
      ...(input.docType === 'flow'
        ? { flowVersion: (row.flowVersion as number | null) ?? null }
        : {}),
    };
  };
  const before = await readStatus();
  const base: LocodeArtifactPublicationResult = {
    ok: false,
    fileId: input.fileId,
    docType: input.docType,
    writeAttempted: false,
    requiresConfirmation: false,
    readback: 'observed',
    status: before,
    runtimeAcceptance: 'unverified',
  };
  if (input.confirmPublish && input.expectedDraftDigest !== before.draftDigest)
    return { ...base, error: 'Draft changed since the reviewed preview; preview again.' };
  const validation = await validateSaved();
  const current = await readStatus();
  if (
    before.draftDigest !== current.draftDigest ||
    before.contentRevision !== current.contentRevision ||
    before.flowVersion !== current.flowVersion
  )
    return {
      ...base,
      status: current,
      validation,
      error: 'Draft or workflow publication changed during validation; preview again.',
    };
  if (!validation.ok)
    return { ...base, validation, error: 'Saved draft validation failed; nothing was published.' };
  const alreadyPublished =
    current.status === 'published' &&
    current.hasPublishedVersion &&
    current.draftDigest === current.publishedDigest;
  if (!input.confirmPublish)
    return {
      ...base,
      ok: true,
      status: current,
      validation,
      requiresConfirmation: !alreadyPublished,
      nextAction: alreadyPublished
        ? { kind: 'none' }
        : {
            kind: 'confirm_publish',
            input: {
              fileId: input.fileId,
              docType: input.docType,
              confirmPublish: true,
              expectedDraftDigest: current.draftDigest,
            },
          },
    };
  onReviewedVersion?.(Object.freeze({ ...current }));
  const matchesDesired = (status: LocodeArtifactPublicationStatus) =>
    status.status === 'published' &&
    status.hasPublishedVersion &&
    status.draftDigest === input.expectedDraftDigest &&
    status.publishedDigest === input.expectedDraftDigest;
  if (matchesDesired(current))
    return { ...base, ok: true, status: current, validation, nextAction: { kind: 'none' } };

  let acknowledgment: LocodeArtifactPublicationResult['acknowledgment'] = 'unknown';
  let acknowledgedFlowVersion: number | undefined;
  let failure: string | undefined;
  try {
    const receipt = await client.request<unknown>(
      input.docType === 'flow'
        ? `/flow/define/publish/${encodeURIComponent(input.fileId)}`
        : `/${kind}/info/publish/${encodeURIComponent(input.fileId)}`,
      {
        method: 'POST',
        expectedGeneration,
        resourceScope: { applicationId, kind: 'resource' },
        body: { expectedDraftDigest: input.expectedDraftDigest },
      },
    );
    acknowledgment = isRecord(receipt) && receipt[idKey] === input.fileId ? 'observed' : 'invalid';
    if (acknowledgment === 'invalid')
      failure = 'Publish acknowledgment has a different or missing native identity.';
    else if (input.docType === 'flow' && isRecord(receipt)) {
      if (!Number.isSafeInteger(receipt.flowVersion) || (receipt.flowVersion as number) < 1) {
        acknowledgment = 'invalid';
        failure = 'Publish acknowledgment has a missing or invalid native workflow version.';
      } else acknowledgedFlowVersion = receipt.flowVersion as number;
    }
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
  }
  const attempted = {
    ...base,
    writeAttempted: true,
    requiresConfirmation: false,
    validation,
    acknowledgment,
  };
  try {
    const after = await readStatus();
    // Lost responses can be reconciled only with a fresh matching native publication, never a replay.
    const ok =
      acknowledgment !== 'invalid' &&
      matchesDesired(after) &&
      (acknowledgedFlowVersion === undefined || after.flowVersion === acknowledgedFlowVersion);
    return {
      ...attempted,
      ok,
      status: after,
      ...(ok ? { nextAction: { kind: 'none' as const } } : {}),
      ...(!ok
        ? {
            error:
              failure ??
              'Latest publication does not match the reviewed draft; read back before another write.',
          }
        : {}),
    };
  } catch (error) {
    const { status: _previousStatus, ...withoutStaleStatus } = attempted;
    return {
      ...withoutStaleStatus,
      ok: false,
      readback: 'unknown',
      error: `${failure ?? 'Publish was attempted.'} Independent publication readback failed: ${error instanceof Error ? error.message : String(error)}. Do not replay the publish.`,
    };
  }
}
