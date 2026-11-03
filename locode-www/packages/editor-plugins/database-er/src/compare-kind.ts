import { erText } from './i18n';
import type {
  DatabaseCompareKind,
  DisplayTableNodeData,
  DraftPublishStatus,
  TableStructureStatus,
} from './types';

export function canSyncMetadata(
  data: Pick<DisplayTableNodeData, 'structureStatus' | 'physicalDriftStatus' | 'publishStatus'>,
) {
  const { structureStatus = 'unverified', physicalDriftStatus, publishStatus } = data;
  if (structureStatus === 'physical_only' || structureStatus === 'unverified') return false;
  return (
    physicalDriftStatus === 'different' ||
    physicalDriftStatus === 'physical_only' ||
    physicalDriftStatus === 'metadata_missing_in_physical' ||
    ((publishStatus === 'N' || publishStatus === 'W') && physicalDriftStatus === 'matched')
  );
}

export function canPublishTable(
  compareKind: DatabaseCompareKind | undefined,
  publishStatus?: DraftPublishStatus,
  structureStatus?: TableStructureStatus,
  hasDraftTable = false,
) {
  // 缺表已核验且存在真实草稿即可预览重建，不要求先反向工程修改发布标记。
  if (structureStatus === 'db_missing') {
    return hasDraftTable;
  }
  if (
    structureStatus !== 'synced' &&
    structureStatus !== 'draft_new' &&
    structureStatus !== 'draft_changed'
  )
    return false;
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
