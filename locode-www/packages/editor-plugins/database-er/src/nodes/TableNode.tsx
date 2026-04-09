import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Download, GitCompareArrows, Key, LayoutGrid, Upload } from 'lucide-react';
import type { ColumnDef, TableNode as TypedTableNode } from '../types';
import '../styles/er.css';

interface TableNodeProps extends NodeProps<TypedTableNode> {
  onDeleteTable?: (nodeId: string) => void;
  onUpdateTableName?: (nodeId: string, name: string) => void;
  onUpdateColumns?: (nodeId: string, columns: ColumnDef[]) => void;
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
  if (column.schemaStatus) {
    classes.push(`er-table-node__row--schema-${column.schemaStatus}`);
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

function getStatusLabel(status: TypedTableNode['data']['schemaStatus']) {
  switch (status) {
    case 'remote_only':
      return '远端';
    case 'local_only':
      return '本地';
    case 'different':
      return '差异';
    default:
      return '同步';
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
  return (
    <div
      className={[
        'er-table-node',
        data.schemaStatus ? `er-table-node--schema-${data.schemaStatus}` : '',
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
          <span className="er-table-node__icon" aria-hidden="true">
            <LayoutGrid size={12} strokeWidth={2.1} />
          </span>
          <span className="er-table-node__title">{data.tableName}</span>
        </div>
        <div className="er-table-node__header-meta">
          {data.schemaStatus ? (
            <span className={`er-status-badge er-status-badge--${data.schemaStatus}`}>
              {getStatusLabel(data.schemaStatus)}
            </span>
          ) : null}
          <div className="er-table-node__header-actions">
            <button type="button" className="er-table-node__action" title="查看差异" onClick={() => data.onDiffTable?.()}>
              <GitCompareArrows size={11} />
            </button>
            <button type="button" className="er-table-node__action" title="同步该表" onClick={() => data.onPullTable?.()}>
              <Download size={11} />
            </button>
            <button type="button" className="er-table-node__action" title="发布该表" onClick={() => data.onPushTable?.()}>
              <Upload size={11} />
            </button>
          </div>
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
