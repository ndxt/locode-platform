import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  CircleAlert,
  CircleCheck,
  CircleMinus,
  Download,
  GitCompareArrows,
  Key,
  LayoutGrid,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DisplayColumn, InteractiveTableNode } from '../types';
import '../styles/er.css';

interface TableNodeProps extends NodeProps<InteractiveTableNode> {
  onDeleteTable?: (nodeId: string) => void;
}

type TableHeaderAction = 'diff' | 'pull' | 'push';

function getHeaderActions(
  status: InteractiveTableNode['data']['displayStatus'],
  isReadonly?: boolean,
) {
  switch (status) {
    case 'different':
      return isReadonly ? (['diff'] as TableHeaderAction[]) : (['diff', 'pull', 'push'] as TableHeaderAction[]);
    case 'local_only':
    case 'deleted_intent':
      return isReadonly ? (['diff'] as TableHeaderAction[]) : (['diff', 'push'] as TableHeaderAction[]);
    case 'remote_missing':
      return isReadonly ? (['diff'] as TableHeaderAction[]) : (['diff', 'pull'] as TableHeaderAction[]);
    case 'synced':
    default:
      return [] as TableHeaderAction[];
  }
}

function canEditTable(
  status: InteractiveTableNode['data']['displayStatus'],
  isReadonly?: boolean,
) {
  if (isReadonly) {
    return false;
  }
  switch (status) {
    case 'synced':
    case 'different':
    case 'local_only':
      return true;
    case 'deleted_intent':
    case 'remote_missing':
    default:
      return false;
  }
}

function getPublishStatusLabel(status: InteractiveTableNode['data']['publishStatus']) {
  switch (status) {
    case 'S':
      return '已发布';
    case 'W':
      return '待发布';
    case 'N':
      return '未发布';
    default:
      return undefined;
  }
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

function renderStatusIcon(status: InteractiveTableNode['data']['displayStatus']) {
  switch (status) {
    case 'synced':
      return <CircleCheck size={13} strokeWidth={2.4} />;
    case 'local_only':
      return <Plus size={13} strokeWidth={2.4} />;
    case 'different':
      return <CircleAlert size={13} strokeWidth={2.2} />;
    case 'deleted_intent':
      return <Trash2 size={13} strokeWidth={2.15} />;
    case 'remote_missing':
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

export function TableNode({
  id,
  data,
  selected,
}: TableNodeProps) {
  const headerActions = getHeaderActions(data.displayStatus, data.isReadonly);
  const editable = canEditTable(data.displayStatus, data.isReadonly) && Boolean(data.onEditTable);
  const publishStatusLabel = getPublishStatusLabel(data.publishStatus);
  const projectionLabel = data.projectionSource === 'physical'
    ? '真实表'
    : data.isRemoteProjection
      ? '已发布'
      : undefined;

  return (
    <div
      className={[
        'er-table-node',
        `er-table-node--display-${data.displayStatus}`,
        data.isRemoteProjection ? 'er-table-node--remote-projection' : '',
        selected ? 'er-table-node--selected' : '',
        data.syncState ? `er-table-node--sync-${data.syncState}` : '',
      ].filter(Boolean).join(' ')}
      aria-label={data.tableName}
      data-nodeid={id}
    >
      <Handle type="target" position={Position.Top} className="er-table-node__handle" />

      <div className="er-table-node__header">
        <div className="er-table-node__header-main">
          <span
            className={[
              'er-table-node__icon',
              `er-table-node__icon--${data.displayStatus}`,
            ].join(' ')}
            aria-hidden="true"
          >
            {renderStatusIcon(data.displayStatus)}
          </span>
          <span className="er-table-node__title">{data.tableName}</span>
          {publishStatusLabel ? (
            <span className="er-status-badge er-status-badge--synced">{publishStatusLabel}</span>
          ) : null}
          {projectionLabel ? (
            <span className="er-status-badge er-status-badge--remote_missing">{projectionLabel}</span>
          ) : null}
        </div>
        <div className="er-table-node__header-meta">
          {editable || headerActions.length > 0 ? (
            <div className="er-table-node__header-actions">
              {editable ? (
                <button type="button" className="er-table-node__action" title="编辑表结构与数据" onClick={() => data.onEditTable?.()}>
                  <Pencil size={11} />
                </button>
              ) : null}
              {headerActions.includes('diff') ? (
                <button type="button" className="er-table-node__action" title="查看差异" onClick={() => data.onDiffTable?.()}>
                  <GitCompareArrows size={11} />
                </button>
              ) : null}
              {headerActions.includes('pull') ? (
                <button type="button" className="er-table-node__action" title="同步该表" onClick={() => data.onPullTable?.()}>
                  <Download size={11} />
                </button>
              ) : null}
              {headerActions.includes('push') ? (
                <button type="button" className="er-table-node__action" title="发布该表" onClick={() => data.onPushTable?.()}>
                  <Upload size={11} />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="er-table-node__body">
        {data.columns.map((col) => (
          <div
            key={col.name}
            className={[
              getRowClassName(col),
              data.highlightedColumnName === col.name ? 'er-table-node__row--highlighted' : '',
            ].filter(Boolean).join(' ')}
            onMouseEnter={() => data.onHoverColumn?.(col.name)}
            onMouseLeave={() => data.onHoverColumn?.(null)}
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
              <span className="er-table-node__col-name">{col.name}</span>
              <span className="er-table-node__col-type">{col.type}</span>
            </div>

            <Handle
              type="source"
              position={Position.Right}
              id={`source-${col.name}`}
              className="er-table-node__row-handle"
            />
          </div>
        ))}
      </div>

      <Handle type="source" position={Position.Bottom} className="er-table-node__handle" />
    </div>
  );
}
