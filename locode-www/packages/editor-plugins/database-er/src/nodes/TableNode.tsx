import { erText, useErLocale } from '../i18n';
import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  CircleAlert,
  CircleCheck,
  CircleMinus,
  Download,
  Key,
  LayoutGrid,
  LoaderCircle,
  Upload,
} from 'lucide-react';
import { canPublishTable, canSyncMetadata, getPublishActionLabel } from '../compare-kind';
import { getTableStructureStatusLabel } from '../table-structure-status';
import {
  getColumnDraftChangeLabel,
  getTableStructureTooltip,
} from '../components/TableStructureStatusSummary';
import { isColumnRelationHighlighted } from '../relation-highlight';
import type { DisplayColumn, InteractiveTableNode } from '../types';
import '../styles/er.css';

interface TableNodeProps extends NodeProps<InteractiveTableNode> {
  onDeleteTable?: (nodeId: string) => void;
}

function getColumnRoleClass(column: DisplayColumn) {
  if (column.isPrimaryKey) {
    return 'er-table-node__col-icon--primary';
  }
  if (column.isForeignKey) {
    return 'er-table-node__col-icon--foreign';
  }
  return 'er-table-node__col-icon--plain';
}

function getRowClassName(column: DisplayColumn) {
  const classes = ['er-table-node__row'];
  classes.push(`er-table-node__row--display-${column.displayStatus}`);
  classes.push(`er-table-node__row--schema-${column.schemaStatus}`);
  classes.push(`er-table-node__row--kind-${column.compareKind}`);
  if (column.isPrimaryKey) {
    classes.push('er-table-node__row--primary');
  }
  if (column.isForeignKey) {
    classes.push('er-table-node__row--foreign');
  }
  if (column.syncState) {
    classes.push(`er-table-node__row--sync-${column.syncState}`);
  }
  return classes.join(' ');
}

function normalizeDisplayText(value?: string | null) {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function resolveInlineLabel(primary: string, secondary?: string | null) {
  const normalizedSecondary = normalizeDisplayText(secondary);
  if (!normalizedSecondary) {
    return undefined;
  }
  if (normalizedSecondary.toLowerCase() === primary.trim().toLowerCase()) {
    return undefined;
  }
  return normalizedSecondary;
}

function resolveColumnComment(column: DisplayColumn) {
  const fallbackComment = normalizeDisplayText(column.comment);
  const columnLabel = normalizeDisplayText(column.label);
  if (!fallbackComment || fallbackComment === columnLabel) {
    return undefined;
  }
  return fallbackComment;
}

function renderTooltipField(label: string, value?: string) {
  const normalizedValue = normalizeDisplayText(value);
  if (!normalizedValue) {
    return undefined;
  }
  return `${label}：${normalizedValue}`;
}

function buildTitleText(lines: Array<string | undefined>) {
  const normalizedLines = lines.filter((line): line is string => Boolean(line));
  return normalizedLines.length > 0 ? normalizedLines.join('\n') : undefined;
}

function stopNodeActionEvent(event: React.SyntheticEvent) {
  event.stopPropagation();
}

function renderStatusIcon(status: InteractiveTableNode['data']['structureStatus']) {
  switch (status) {
    case 'synced':
      return <CircleCheck size={13} strokeWidth={2.4} />;
    case 'draft_changed':
    case 'db_meta_different':
      return <CircleAlert size={13} strokeWidth={2.2} />;
    case 'db_missing':
    case 'metadata_missing':
    case 'reference_missing':
    case 'no_draft':
      return <CircleMinus size={13} strokeWidth={2.15} />;
    default:
      return <LayoutGrid size={12} strokeWidth={2.1} />;
  }
}

function renderColumnRole(column: DisplayColumn) {
  if (column.isPrimaryKey || column.isForeignKey) {
    return <Key size={11} strokeWidth={2.2} />;
  }
  return <span className="er-table-node__col-dot" aria-hidden="true" />;
}

function areColumnsEqual(previousColumns: DisplayColumn[], nextColumns: DisplayColumn[]) {
  if (previousColumns === nextColumns) {
    return true;
  }
  if (previousColumns.length !== nextColumns.length) {
    return false;
  }

  return previousColumns.every((previousColumn, index) => {
    const nextColumn = nextColumns[index];
    if (!nextColumn) {
      return false;
    }

    return (
      previousColumn.name === nextColumn.name &&
      previousColumn.displayName === nextColumn.displayName &&
      previousColumn.type === nextColumn.type &&
      previousColumn.label === nextColumn.label &&
      previousColumn.comment === nextColumn.comment &&
      previousColumn.length === nextColumn.length &&
      previousColumn.scale === nextColumn.scale &&
      previousColumn.fieldType === nextColumn.fieldType &&
      previousColumn.isPrimaryKey === nextColumn.isPrimaryKey &&
      previousColumn.isForeignKey === nextColumn.isForeignKey &&
      previousColumn.notNull === nextColumn.notNull &&
      previousColumn.autoIncrement === nextColumn.autoIncrement &&
      previousColumn.defaultValue === nextColumn.defaultValue &&
      previousColumn.syncState === nextColumn.syncState &&
      previousColumn.schemaStatus === nextColumn.schemaStatus &&
      previousColumn.displayStatus === nextColumn.displayStatus &&
      previousColumn.compareKind === nextColumn.compareKind &&
      previousColumn.isProjected === nextColumn.isProjected
    );
  });
}

function areStringArraysEqual(previous?: string[], next?: string[]) {
  if (previous === next) {
    return true;
  }
  if (!previous || !next) {
    return !previous?.length && !next?.length;
  }
  if (previous.length !== next.length) {
    return false;
  }
  return previous.every((value, index) => value === next[index]);
}

function areTableNodePropsEqual(previousProps: TableNodeProps, nextProps: TableNodeProps) {
  const previousData = previousProps.data;
  const nextData = nextProps.data;

  return (
    previousProps.id === nextProps.id &&
    previousProps.selected === nextProps.selected &&
    previousData.tableName === nextData.tableName &&
    previousData.tableLabelName === nextData.tableLabelName &&
    previousData.tableComment === nextData.tableComment &&
    previousData.groupIds === nextData.groupIds &&
    previousData.syncState === nextData.syncState &&
    previousData.schemaStatus === nextData.schemaStatus &&
    previousData.displayStatus === nextData.displayStatus &&
    previousData.compareKind === nextData.compareKind &&
    previousData.structureStatus === nextData.structureStatus &&
    previousData.draftMetadataStatus === nextData.draftMetadataStatus &&
    previousData.pendingRebuild === nextData.pendingRebuild &&
    previousData.statusOrigin === nextData.statusOrigin &&
    previousData.isRemoteProjection === nextData.isRemoteProjection &&
    previousData.projectionSource === nextData.projectionSource &&
    previousData.publishStatus === nextData.publishStatus &&
    previousData.hasDraftTable === nextData.hasDraftTable &&
    previousData.physicalDriftStatus === nextData.physicalDriftStatus &&
    previousData.isReadonly === nextData.isReadonly &&
    previousData.highlightedColumnName === nextData.highlightedColumnName &&
    previousData.isRelationHighlighted === nextData.isRelationHighlighted &&
    areStringArraysEqual(
      previousData.relationHighlightedColumnNames,
      nextData.relationHighlightedColumnNames,
    ) &&
    previousData.isInteractionLocked === nextData.isInteractionLocked &&
    previousData.isSyncingMetadata === nextData.isSyncingMetadata &&
    previousData.isPublishing === nextData.isPublishing &&
    areColumnsEqual(previousData.columns, nextData.columns)
  );
}

function isPhysicalMissingTable(data: InteractiveTableNode['data']) {
  return data.structureStatus === 'db_missing';
}

function TableNodeComponent({ id, data, selected }: TableNodeProps) {
  useErLocale();
  const tableLabelName = resolveInlineLabel(data.tableName, data.tableLabelName);
  const tableComment = normalizeDisplayText(data.tableComment);
  const isPhysicalMissing = isPhysicalMissingTable(data);
  const structureStatus = data.structureStatus ?? 'unverified';
  const structureTooltip = getTableStructureTooltip(data);
  const canPublishTableAction =
    canPublishTable(data.compareKind, data.publishStatus, structureStatus, data.pendingRebuild) &&
    Boolean(data.onPushTable);
  const publishActionLabel = getPublishActionLabel(data.publishStatus);
  const canSyncMetadataAction =
    canSyncMetadata(data.physicalDriftStatus, data.publishStatus) && Boolean(data.onSyncMetadata);
  const tableTitle = buildTitleText([
    renderTooltipField(erText('ui.tableName'), data.tableName),
    renderTooltipField(erText('ui.displayName'), tableLabelName),
    renderTooltipField(erText('ui.comment'), tableComment),
    structureTooltip,
  ]);

  return (
    <div
      className={[
        'er-table-node',
        `er-table-node--structure-${structureStatus}`,
        `er-table-node--kind-${data.compareKind}`,
        data.isRemoteProjection ? 'er-table-node--remote-projection' : '',
        isPhysicalMissing ? 'er-table-node--physical-missing' : '',
        selected ? 'er-table-node--selected' : '',
        data.isRelationHighlighted ? 'er-table-node--relation-highlighted' : '',
        data.syncState ? `er-table-node--sync-${data.syncState}` : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={data.tableName}
      data-nodeid={id}
    >
      <Handle type="target" position={Position.Top} className="er-table-node__handle" />

      <div className="er-table-node__header">
        <div className="er-table-node__header-main">
          <span className="er-table-node__icon" aria-hidden="true">
            {renderStatusIcon(structureStatus)}
          </span>
          <span
            className="er-table-node__title"
            data-testid={`table-title-${id}`}
            title={tableTitle}
          >
            <span className="er-table-node__title-main">{data.tableName}</span>
            {tableLabelName ? (
              <span className="er-table-node__title-label">{tableLabelName}</span>
            ) : null}
          </span>
        </div>
        <span className="er-table-node__structure-label" title={structureTooltip}>
          {getTableStructureStatusLabel(structureStatus)}
        </span>
        {canPublishTableAction || canSyncMetadataAction ? (
          <div className="er-table-node__header-actions">
            {canPublishTableAction ? (
              <button
                type="button"
                className="er-table-node__action nodrag nopan"
                title={publishActionLabel}
                aria-label={publishActionLabel}
                disabled={Boolean(data.isPublishing)}
                onPointerDown={stopNodeActionEvent}
                onClick={(event) => {
                  stopNodeActionEvent(event);
                  data.onPushTable?.();
                }}
              >
                {data.isPublishing ? (
                  <LoaderCircle size={11} className="er-table-node__action-icon--spinning" />
                ) : (
                  <Upload size={11} />
                )}
              </button>
            ) : null}
            {canSyncMetadataAction ? (
              <button
                type="button"
                className="er-table-node__action nodrag nopan"
                title={erText('ui.synchronizeToMetadata')}
                aria-label={erText('ui.synchronizeToMetadata')}
                disabled={Boolean(data.isSyncingMetadata)}
                onPointerDown={stopNodeActionEvent}
                onClick={(event) => {
                  stopNodeActionEvent(event);
                  data.onSyncMetadata?.();
                }}
              >
                {data.isSyncingMetadata ? (
                  <LoaderCircle size={11} className="er-table-node__action-icon--spinning" />
                ) : (
                  <Download size={11} />
                )}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="er-table-node__body">
        {data.columns.map((col) =>
          (() => {
            const columnDisplayName = normalizeDisplayText(col.displayName) ?? col.name;
            const columnLabel = resolveInlineLabel(columnDisplayName, col.label);
            const columnComment = resolveColumnComment(col);
            const isRelationHighlighted = isColumnRelationHighlighted(
              col,
              data.relationHighlightedColumnNames,
            );
            const columnTitle = buildTitleText([
              renderTooltipField(erText('ui.column'), col.name),
              col.displayName && col.displayName !== col.name
                ? renderTooltipField(erText('ui.propertyName'), columnDisplayName)
                : undefined,
              renderTooltipField('Label', columnLabel),
              renderTooltipField(erText('ui.notNull'), col.notNull ? erText('ui.yes') : undefined),
              renderTooltipField(erText('ui.comment'), columnComment),
              getColumnDraftChangeLabel(col),
            ]);

            return (
              <div
                key={col.name}
                className={[
                  getRowClassName(col),
                  columnLabel ? 'er-table-node__row--has-secondary' : '',
                  data.highlightedColumnName === col.name ? 'er-table-node__row--highlighted' : '',
                  isRelationHighlighted ? 'er-table-node__row--relation-highlighted' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onMouseEnter={() => {
                  if (!data.isInteractionLocked) {
                    data.onHoverColumn?.(col.name);
                  }
                }}
                onMouseLeave={() => {
                  if (!data.isInteractionLocked) {
                    data.onHoverColumn?.(null);
                  }
                }}
              >
                <Handle
                  type="target"
                  position={Position.Left}
                  id={`target-${col.name}`}
                  className="er-table-node__row-handle"
                />

                <div className="er-table-node__row-content">
                  <span className={`er-table-node__col-icon ${getColumnRoleClass(col)}`}>
                    {renderColumnRole(col)}
                  </span>
                  <span
                    className={[
                      'er-table-node__col-main',
                      columnLabel ? 'er-table-node__col-main--with-label' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    data-testid={`column-title-${id}-${col.name}`}
                    title={columnTitle}
                  >
                    <span className="er-table-node__col-name">{columnDisplayName}</span>
                    {columnLabel ? (
                      <span className="er-table-node__col-label">{columnLabel}</span>
                    ) : null}
                  </span>
                  <span className="er-table-node__col-type">{col.type}</span>
                  <span
                    className={[
                      'er-table-node__col-flag',
                      col.notNull ? 'er-table-node__col-flag--active' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-label={col.notNull ? erText('ui.nonNullColumn') : undefined}
                    title={col.notNull ? erText('ui.nonNullColumn') : undefined}
                  >
                    {col.notNull ? 'NN' : ''}
                  </span>
                </div>

                <Handle
                  type="source"
                  position={Position.Right}
                  id={`source-${col.name}`}
                  className="er-table-node__row-handle"
                />
              </div>
            );
          })(),
        )}
      </div>

      <Handle type="source" position={Position.Bottom} className="er-table-node__handle" />
    </div>
  );
}

export const TableNode = React.memo(TableNodeComponent, areTableNodePropsEqual);
