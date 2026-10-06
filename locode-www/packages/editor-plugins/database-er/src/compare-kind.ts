import { erText } from './i18n';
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
    compareKind === 'physical_missing' ||
    (compareKind === 'different' && physicalDriftStatus === 'different')
  );
}

export function canPublishTable(
  compareKind: DatabaseCompareKind | undefined,
  publishStatus?: DraftPublishStatus,
) {
  // 物理表已被删除：仅允许反向工程标记待重建（草稿回到新建态）后按新建发布重建。
  if (compareKind === 'physical_missing') {
    return publishStatus === 'N';
  }
  if (publishStatus !== 'N' && publishStatus !== 'W') {
    return false;
  }
  return compareKind !== 'physical_only' && compareKind !== 'metadata_only';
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
    return erText('ui.publishTable');
  }
  if (status === 'W') {
    return erText('ui.publishChanges');
  }
  return erText('ui.publishThisTable');
}
