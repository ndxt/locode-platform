import type { DatabaseCompareKind, DraftPublishStatus, PhysicalDriftStatus } from './types';

export function canSyncMetadata(
  compareKind: DatabaseCompareKind | undefined,
  physicalDriftStatus?: PhysicalDriftStatus,
  publishStatus?: DraftPublishStatus,
) {
  return (
    ((publishStatus === 'N' || publishStatus === 'W') &&
      (physicalDriftStatus === 'matched' ||
        physicalDriftStatus === 'different' ||
        physicalDriftStatus === 'physical_only')) ||
    compareKind === 'physical_only' ||
    (compareKind === 'different' && physicalDriftStatus === 'different')
  );
}

export function canPublishTable(
  compareKind: DatabaseCompareKind | undefined,
  publishStatus?: DraftPublishStatus,
) {
  if (publishStatus !== 'N' && publishStatus !== 'W') {
    return false;
  }
  return (
    compareKind !== 'physical_only' &&
    compareKind !== 'metadata_only' &&
    compareKind !== 'physical_missing'
  );
}

export function isSinglePaneCompareKind(compareKind: DatabaseCompareKind | undefined) {
  return (
    compareKind === 'draft_only' ||
    compareKind === 'physical_only' ||
    compareKind === 'metadata_only' ||
    compareKind === 'physical_missing'
  );
}

export function isMetadataReadonlyCompareKind(compareKind: DatabaseCompareKind | undefined) {
  return compareKind === 'metadata_only' || compareKind === 'physical_missing';
}

export function isReadonlyColumnCompareKind(compareKind: DatabaseCompareKind | undefined) {
  return (
    compareKind === 'physical_only' ||
    compareKind === 'metadata_only' ||
    compareKind === 'physical_missing' ||
    compareKind === 'delete_intent'
  );
}

export function getPublishActionLabel(status?: DraftPublishStatus) {
  if (status === 'N') {
    return '发布表';
  }
  if (status === 'W') {
    return '发布修改';
  }
  return '发布该表';
}
