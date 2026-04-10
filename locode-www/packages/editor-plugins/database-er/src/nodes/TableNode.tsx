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
import type { ColumnDef, TableNode as TypedTableNode } from '../types';
import '../styles/er.css';

interface TableNodeProps extends NodeProps<TypedTableNode> {
  onDeleteTable?: (nodeId: string) => void;
  onUpdateTableName?: (nodeId: string, name: string) => void;
  onUpdateColumns?: (nodeId: string, columns: ColumnDef[]) => void;
}

type TableHeaderAction = 'diff' | 'pull' | 'push';

function getHeaderActions(status: TypedTableNode['data']['displayStatus']) {
  switch (status) {
    case 'different':
      return ['diff', 'pull', 'push'] as TableHeaderAction[];
    case 'local_only':
    case 'deleted_intent':
      return ['diff', 'push'] as TableHeaderAction[];
    case 'remote_missing':
      return ['diff', 'pull'] as TableHeaderAction[];
    case 'synced':
    default:
      return [] as TableHeaderAction[];
  }
}

function canEditTable(status: TypedTableNode['data']['displayStatus']) {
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

function getColumnRoleClass(column: ColumnDef) {
  if (column.isPrimaryKey) {
    return 'er-table-node__col-icon--primary';
  }
  if (column.isForeignKey) {
    return 'er-table-node__col-icon--foreign';
  }
  return 'er-table-node__col-icon--plain';
}

function getRowClassName(column: ColumnDef) {
  const classes = ['er-table-node__row'];
  if (column.displayStatus) {
    classes.push(`er-table-node__row--display-${column.displayStatus}`);
  }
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

function renderStatusIcon(status: TypedTableNode['data']['displayStatus']) {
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

function renderColumnRole(column: ColumnDef) {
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
  const headerActions = getHeaderActions(data.displayStatus);
  const editable = canEditTable(data.displayStatus);

  return (
    <div
      className={[
        'er-table-node',
        data.displayStatus ? `er-table-node--display-${data.displayStatus}` : '',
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
              data.displayStatus ? `er-table-node__icon--${data.displayStatus}` : '',
            ].filter(Boolean).join(' ')}
            aria-hidden="true"
          >
            {renderStatusIcon(data.displayStatus)}
          </span>
          <span className="er-table-node__title">{data.tableName}</span>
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
