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

export function metadataConflictKey(record: WorkspaceConflictRecord): string | undefined {
  const family = metadataConflictFamily(record);
  if (!family) return undefined;
  return JSON.stringify([
    family,
    record.remoteNodeRevision ?? null,
    record.remoteContentRevision ?? null,
  ]);
}

/** Unrelated workspace revisions must not create another copy of the same observation. */
export function stableMetadataConflict(record: WorkspaceConflictRecord): WorkspaceConflictRecord {
  const key = metadataConflictKey(record);
  if (!key) return record;
  return { ...record, id: `${record.id.split(':')[0]}:${encodeURIComponent(key)}` };
}

/** Group legacy observations for display only. Raw records and recovery data stay intact. */
export function groupMetadataConflicts(records: WorkspaceConflictRecord[]) {
  const groups = new Map<
    string,
    { conflict: WorkspaceConflictRecord; records: WorkspaceConflictRecord[] }
  >();
  for (const record of records) {
    const key = metadataConflictKey(record) ?? `record:${record.id}`;
    const group = groups.get(key);
    if (!group) groups.set(key, { conflict: record, records: [record] });
    else {
      group.records.push(record);
      if (record.createdAt > group.conflict.createdAt) group.conflict = record;
    }
  }
  return [...groups.values()];
}
