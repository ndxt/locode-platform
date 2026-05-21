import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  CircleAlert,
  CircleCheck,
  CircleMinus,
  Key,
  LayoutGrid,
  LoaderCircle,
  RefreshCw,
  Upload,
} from 'lucide-react';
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
  const explicitComment = normalizeDisplayText(column.columnComment);
  if (explicitComment) {
    return explicitComment;
  }
  const fallbackComment = normalizeDisplayText(column.comment);
  const fieldLabelName = normalizeDisplayText(column.fieldLabelName);
  if (!fallbackComment || fallbackComment === fieldLabelName) {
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

function renderStatusIcon(status: InteractiveTableNode['data']['displayStatus']) {
  switch (status) {
    case 'synced':
      return <CircleCheck size={13} strokeWidth={2.4} />;
    case 'different':
      return <CircleAlert size={13} strokeWidth={2.2} />;
    case 'deleted_intent':
    case 'out_of_sync':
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
      previousColumn.type === nextColumn.type &&
      previousColumn.fieldLabelName === nextColumn.fieldLabelName &&
      previousColumn.columnComment === nextColumn.columnComment &&
      previousColumn.comment === nextColumn.comment &&
      previousColumn.isPrimaryKey === nextColumn.isPrimaryKey &&
      previousColumn.isForeignKey === nextColumn.isForeignKey &&
      previousColumn.notNull === nextColumn.notNull &&
      previousColumn.autoIncrement === nextColumn.autoIncrement &&
      previousColumn.defaultValue === nextColumn.defaultValue &&
      previousColumn.syncState === nextColumn.syncState &&
      previousColumn.schemaStatus === nextColumn.schemaStatus &&
      previousColumn.displayStatus === nextColumn.displayStatus &&
      previousColumn.isProjected === nextColumn.isProjected
    );
  });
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
    previousData.groupId === nextData.groupId &&
    previousData.syncState === nextData.syncState &&
    previousData.schemaStatus === nextData.schemaStatus &&
    previousData.displayStatus === nextData.displayStatus &&
    previousData.statusOrigin === nextData.statusOrigin &&
    previousData.isRemoteProjection === nextData.isRemoteProjection &&
    previousData.projectionSource === nextData.projectionSource &&
    previousData.publishStatus === nextData.publishStatus &&
    previousData.hasDraftTable === nextData.hasDraftTable &&
    previousData.physicalDriftStatus === nextData.physicalDriftStatus &&
    previousData.isReadonly === nextData.isReadonly &&
    previousData.highlightedColumnName === nextData.highlightedColumnName &&
    previousData.isInteractionLocked === nextData.isInteractionLocked &&
    previousData.isSyncingMetadata === nextData.isSyncingMetadata &&
    previousData.isPublishing === nextData.isPublishing &&
    areColumnsEqual(previousData.columns, nextData.columns)
  );
}

function canPublishStatus(status: InteractiveTableNode['data']['publishStatus']) {
  return status === 'N' || status === 'W';
}

function isPhysicalMissingTable(data: InteractiveTableNode['data']) {
  return data.physicalDriftStatus === 'metadata_missing_in_physical';
}

function canSyncMetadataStatus(data: InteractiveTableNode['data']) {
  if (isPhysicalMissingTable(data)) {
    return false;
  }
  if (data.displayStatus === 'local_only') {
    return false;
  }
  return data.physicalDriftStatus === 'different' || data.physicalDriftStatus === 'physical_only';
}

function getPublishActionLabel(status: InteractiveTableNode['data']['publishStatus']) {
  return status === 'N' ? '发布表' : '发布修改';
}

function TableNodeComponent({ id, data, selected }: TableNodeProps) {
  const tableLabelName = resolveInlineLabel(data.tableName, data.tableLabelName);
  const tableComment = normalizeDisplayText(data.tableComment);
  const isPhysicalMissing = isPhysicalMissingTable(data);
  const canPublishTable =
    !isPhysicalMissing && canPublishStatus(data.publishStatus) && Boolean(data.onPushTable);
  const publishActionLabel = getPublishActionLabel(data.publishStatus);
  const canSyncMetadata = canSyncMetadataStatus(data) && Boolean(data.onSyncMetadata);
  const tableTitle = buildTitleText([
    renderTooltipField('表名', data.tableName),
    renderTooltipField('中文名', tableLabelName),
    renderTooltipField('注释', tableComment),
  ]);

  return (
    <div
      className={[
        'er-table-node',
        `er-table-node--display-${data.displayStatus}`,
        data.isRemoteProjection ? 'er-table-node--remote-projection' : '',
        isPhysicalMissing ? 'er-table-node--physical-missing' : '',
        selected ? 'er-table-node--selected' : '',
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
          <span
            className={['er-table-node__icon', `er-table-node__icon--${data.displayStatus}`].join(
              ' ',
            )}
            aria-hidden="true"
          >
            {renderStatusIcon(data.displayStatus)}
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
        {canPublishTable || canSyncMetadata ? (
          <div className="er-table-node__header-actions">
            {canPublishTable ? (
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
            {canSyncMetadata ? (
              <button
                type="button"
                className="er-table-node__action nodrag nopan"
                title="同步到元数据"
                aria-label="同步到元数据"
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
                  <RefreshCw size={11} />
                )}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="er-table-node__body">
        {data.columns.map((col) =>
          (() => {
            const fieldLabelName = resolveInlineLabel(col.name, col.fieldLabelName);
            const columnComment = resolveColumnComment(col);
            const columnTitle = buildTitleText([
              renderTooltipField('字段', col.name),
              renderTooltipField('Label', fieldLabelName),
              renderTooltipField('非空', col.notNull ? '是' : undefined),
              renderTooltipField('注释', columnComment),
            ]);

            return (
              <div
                key={col.name}
                className={[
                  getRowClassName(col),
                  fieldLabelName ? 'er-table-node__row--has-secondary' : '',
                  data.highlightedColumnName === col.name ? 'er-table-node__row--highlighted' : '',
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
                      fieldLabelName ? 'er-table-node__col-main--stacked' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    data-testid={`column-title-${id}-${col.name}`}
                    title={columnTitle}
                  >
                    <span className="er-table-node__col-name">{col.name}</span>
                    {fieldLabelName ? (
                      <span className="er-table-node__col-label">{fieldLabelName}</span>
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
                    aria-label={col.notNull ? '非空字段' : undefined}
                    title={col.notNull ? '非空字段' : undefined}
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
