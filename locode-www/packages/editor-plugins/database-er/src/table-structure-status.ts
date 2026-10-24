import { erText } from './i18n';
import { normalizeDatabaseIdentifier } from './table-identity';
import type {
  DraftMetadataStatus,
  DraftTableSnapshot,
  MetadataTableSnapshot,
  PhysicalDriftResult,
  PhysicalDriftStatus,
  PhysicalTableDriftState,
  SchemaReadStatus,
  TableCompareState,
  TableStructureStatus,
} from './types';

type Presence = 'present' | 'absent' | 'unknown';

export interface TableStructureFacts {
  databasePresence: Presence;
  metadataPresence: Presence;
  draftPresence: Presence;
  physicalDriftStatus?: PhysicalDriftStatus;
  draftMetadataStatus: DraftMetadataStatus;
}

/** Structural facts are independent of publication markers and editing/diff modes. */
export function resolveTableStructureStatus(facts: TableStructureFacts): TableStructureStatus {
  const { databasePresence: db, metadataPresence: meta, draftPresence: draft } = facts;
  if (meta === 'present' && db === 'absent') return 'db_missing';
  if (meta === 'present' && db === 'present') {
    if (facts.physicalDriftStatus === 'different') return 'db_meta_different';
    if (facts.physicalDriftStatus !== 'matched') return 'unverified';
    if (draft === 'absent') return 'no_draft';
    if (draft !== 'present') return 'unverified';
    if (facts.draftMetadataStatus === 'matched') return 'synced';
    return facts.draftMetadataStatus === 'different' ? 'draft_changed' : 'unverified';
  }
  if (meta === 'absent' && db === 'present') {
    if (draft === 'present') return 'metadata_missing';
    return draft === 'absent' ? 'physical_only' : 'unverified';
  }
  if (meta === 'absent' && db === 'absent') {
    if (draft === 'present') return 'draft_new';
    return draft === 'absent' ? 'reference_missing' : 'unverified';
  }
  return 'unverified';
}

export function assessTableStructure(input: {
  draft?: DraftTableSnapshot | undefined;
  metadata?: MetadataTableSnapshot | undefined;
  physical?: PhysicalTableDriftState | undefined;
  comparison?: TableCompareState | undefined;
  draftReadStatus?: SchemaReadStatus | undefined;
  metadataReadStatus?: SchemaReadStatus | undefined;
  draftTableReadStatus?: SchemaReadStatus | undefined;
  metadataTableReadStatus?: SchemaReadStatus | undefined;
  physicalDrift: PhysicalDriftResult;
}): {
  structureStatus: TableStructureStatus;
  draftMetadataStatus: DraftMetadataStatus;
  physicalDriftStatus: PhysicalDriftStatus;
  pendingRebuild: boolean;
  hasDraftTable: boolean;
} {
  const { draft, metadata, physical, comparison, physicalDrift } = input;
  const draftCoverage = input.draftTableReadStatus ?? input.draftReadStatus;
  const metadataCoverage = input.metadataTableReadStatus ?? input.metadataReadStatus;
  const draftPresence: Presence =
    input.draftTableReadStatus === 'incomplete'
      ? 'unknown'
      : draft
        ? 'present'
        : draftCoverage === 'incomplete'
          ? 'unknown'
          : 'absent';
  const metadataPresence: Presence =
    input.metadataTableReadStatus === 'incomplete'
      ? 'unknown'
      : metadata
        ? 'present'
        : metadataCoverage === 'incomplete'
          ? 'unknown'
          : 'absent';
  const tableName =
    comparison?.tableName ?? draft?.tableName ?? metadata?.tableName ?? physical?.tableName;
  const physicalTableReadStatus = tableName
    ? physicalDrift.physicalTableReadStatus?.[normalizeDatabaseIdentifier(tableName)]
    : undefined;
  const physicalReadStatus =
    physicalTableReadStatus ?? physicalDrift.physicalReadStatus ?? physicalDrift.readStatus;
  const physicalTable = physical?.physicalTable;
  const databasePresence: Presence =
    physicalTableReadStatus === 'incomplete'
      ? 'unknown'
      : physicalTable
        ? physicalTable.tableType?.trim().toUpperCase() === 'Z'
          ? 'absent'
          : 'present'
        : physicalReadStatus === 'incomplete'
          ? 'unknown'
          : 'absent';
  let draftMetadataStatus: DraftMetadataStatus = 'unknown';
  if (
    draft?.readStatus !== 'incomplete' &&
    metadata?.readStatus !== 'incomplete' &&
    input.draftTableReadStatus !== 'incomplete' &&
    input.metadataTableReadStatus !== 'incomplete'
  ) {
    if (draft && metadata && comparison) {
      draftMetadataStatus = comparison.status === 'synced' ? 'matched' : 'different';
    } else if (draft && metadataPresence === 'absent') {
      draftMetadataStatus = 'draft_only';
    } else if (metadata && draftPresence === 'absent') {
      draftMetadataStatus = 'metadata_only';
    }
  }
  const physicalDriftStatus = physical?.status ?? 'unknown';
  const incompleteTable =
    input.draftTableReadStatus === 'incomplete' ||
    input.metadataTableReadStatus === 'incomplete' ||
    physicalTableReadStatus === 'incomplete' ||
    draft?.readStatus === 'incomplete' ||
    metadata?.readStatus === 'incomplete' ||
    physicalTable?.readStatus === 'incomplete';
  return {
    structureStatus: incompleteTable
      ? 'unverified'
      : resolveTableStructureStatus({
          databasePresence,
          metadataPresence,
          draftPresence,
          physicalDriftStatus,
          draftMetadataStatus,
        }),
    draftMetadataStatus,
    physicalDriftStatus,
    pendingRebuild:
      !incompleteTable &&
      databasePresence === 'absent' &&
      metadata?.tableState === 'W' &&
      Boolean(draft),
    hasDraftTable: Boolean(draft),
  };
}

const statusKeys: Record<TableStructureStatus, string> = {
  synced: 'Synced',
  draft_new: 'DraftNew',
  draft_changed: 'DraftChanged',
  db_meta_different: 'DbMetaDifferent',
  db_missing: 'DbMissing',
  metadata_missing: 'MetadataMissing',
  no_draft: 'NoDraft',
  reference_missing: 'ReferenceMissing',
  unverified: 'Unverified',
  physical_only: 'PhysicalOnly',
};

export function getTableStructureStatusLabel(status: TableStructureStatus): string {
  return erText(`ui.structureStatus${statusKeys[status]}Label`);
}

export function getTableStructureStatusDescription(status: TableStructureStatus): string {
  return erText(`ui.structureStatus${statusKeys[status]}Description`);
}
