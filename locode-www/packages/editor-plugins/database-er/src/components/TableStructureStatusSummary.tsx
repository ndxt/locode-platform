import { erText } from '../i18n';
import {
  getTableStructureStatusDescription,
  getTableStructureStatusLabel,
} from '../table-structure-status';
import type { DisplayColumn, DisplayTableNodeData, DraftPublishStatus } from '../types';

type StructureStatusData = Pick<
  DisplayTableNodeData,
  | 'structureStatus'
  | 'draftMetadataStatus'
  | 'physicalDriftStatus'
  | 'publishStatus'
  | 'pendingRebuild'
>;

export function getTablePublicationLabel(status?: DraftPublishStatus, pendingRebuild = false) {
  if (pendingRebuild) return erText('ui.pendingRebuild');
  return status === 'N'
    ? erText('ui.unpublished')
    : status === 'W'
      ? erText('ui.updatePendingPublication')
      : status === 'S'
        ? erText('ui.published')
        : '—';
}

export function getTableStructureRelationLabels(data: StructureStatusData) {
  const draftRelation =
    data.structureStatus === 'reference_missing' || data.structureStatus === 'physical_only'
      ? erText('ui.structureRelationBothAbsent')
      : data.draftMetadataStatus === 'matched'
        ? erText('ui.structureRelationMatched')
        : data.draftMetadataStatus === 'different'
          ? erText('ui.structureRelationDraftChanged')
          : data.draftMetadataStatus === 'draft_only'
            ? erText('ui.structureRelationMetadataAbsent')
            : data.draftMetadataStatus === 'metadata_only'
              ? erText('ui.structureRelationDraftAbsent')
              : erText('ui.structureRelationUnknown');
  const physicalRelation =
    data.structureStatus === 'draft_new' || data.structureStatus === 'reference_missing'
      ? erText('ui.structureRelationBothAbsent')
      : data.physicalDriftStatus === 'matched'
        ? erText('ui.structureRelationMatched')
        : data.physicalDriftStatus === 'different'
          ? erText('ui.structureRelationPhysicalDifferent')
          : data.physicalDriftStatus === 'metadata_missing_in_physical'
            ? erText('ui.structureRelationDatabaseAbsent')
            : data.physicalDriftStatus === 'physical_only'
              ? erText('ui.structureRelationMetadataAbsent')
              : erText('ui.structureRelationUnknown');
  return [
    `${erText('ui.structureDraftMetadataRelation')}：${draftRelation}`,
    `${erText('ui.structureDatabaseMetadataRelation')}：${physicalRelation}`,
  ];
}

export function getColumnDraftChangeLabel(column: DisplayColumn) {
  if (column.displayStatus === 'deleted_intent') return erText('ui.structureColumnDraftDeleted');
  if (column.compareKind === 'draft_only') return erText('ui.structureColumnDraftAdded');
  if (column.compareKind === 'different') return erText('ui.structureColumnDraftChanged');
  return undefined;
}

export function getTableStructureTooltip(data: StructureStatusData) {
  const status = data.structureStatus ?? 'unverified';
  return [
    getTableStructureStatusLabel(status),
    getTableStructureStatusDescription(status),
    ...getTableStructureRelationLabels(data),
    ...(data.publishStatus || data.pendingRebuild
      ? [
          `${erText('ui.structurePublicationInfo')}：${getTablePublicationLabel(data.publishStatus, data.pendingRebuild)}`,
        ]
      : []),
  ].join('\n');
}

export function TableStructureStatusSummary({
  data,
  draftDeletionCount = 0,
  unsaved = false,
}: {
  data: StructureStatusData;
  draftDeletionCount?: number;
  unsaved?: boolean;
}) {
  const status = data.structureStatus ?? 'unverified';
  return (
    <div className="er-structure-summary" aria-label={erText('ui.structureStatusSummary')}>
      <span
        className={`er-structure-status er-structure-status--${status}`}
        title={getTableStructureStatusDescription(status)}
      >
        {getTableStructureStatusLabel(status)}
      </span>
      {getTableStructureRelationLabels(data).map((relation) => (
        <span key={relation}>{relation}</span>
      ))}
      {data.publishStatus || data.pendingRebuild ? (
        <span>
          {erText('ui.structurePublicationInfo')}：
          {getTablePublicationLabel(data.publishStatus, data.pendingRebuild)}
        </span>
      ) : null}
      {draftDeletionCount > 0 ? (
        <span>{erText('ui.structureDraftDeletionCount', { value1: draftDeletionCount })}</span>
      ) : null}
      {unsaved ? <span>{erText('ui.structureUnsavedEdits')}</span> : null}
    </div>
  );
}
