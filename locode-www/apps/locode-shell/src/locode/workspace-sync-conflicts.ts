import type { WorkspaceConflictRecord } from '@shenbi/editor-core';

/** Metadata observations are not separate writes. Keep operation conflicts independent. */
export function metadataConflictFamily(record: WorkspaceConflictRecord): string | undefined {
  const kind = record.id.startsWith('metadata-path:')
    ? 'path'
    : record.id.startsWith('metadata-version:')
      ? 'version'
      : undefined;
  if (
    !kind ||
    !/^(snapshot|changes):/.test(record.operationId) ||
    record.base !== undefined ||
    record.local !== undefined ||
    record.remote !== undefined
  )
    return undefined;
  return JSON.stringify([record.projectId, kind, record.fileId, record.remoteFileId ?? null]);
}
