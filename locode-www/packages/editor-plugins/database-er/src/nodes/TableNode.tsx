import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { TableNodeData } from '../types';
import { Key } from 'lucide-react';
import '../styles/er.css';

export function TableNode({ data, selected }: NodeProps<TableNodeData>) {
  return (
    <div className={`er-table-node ${selected ? 'er-table-node--selected' : ''}`}>
      {/* Target handle at top center for connections falling directly to the table */}
      <Handle type="target" position={Position.Top} className="er-table-node__handle" />

      <div className="er-table-node__header">
        <span className="er-table-node__icon">田</span>
        <span className="er-table-node__title" title={data.tableName}>{data.tableName.toUpperCase()}</span>
      </div>
      
      <div className="er-table-node__body">
        {data.columns.map((col, index) => {
          return (
            <div key={col.name} className="er-table-node__row">
              {/* Output handle on left/right for specifically mapping keys. 
                  Actually, PowerDesigner style usually hooks connections at row level 
                  so we'll render transparent handles for each column on both sides.
              */}
              <Handle
                type="target"
                position={Position.Left}
                id={`target-${col.name}`}
                className="er-table-node__row-handle"
                style={{ top: `${(index + 0.5) * 24 + 4}px` }} 
              />
              
              <div className="er-table-node__row-content">
                <span className="er-table-node__col-icon">
                  {col.isPrimaryKey ? <Key size={12} color="var(--color-warning)" /> : 
                   col.isForeignKey ? <Key size={12} color="var(--color-primary)" /> : null}
                </span>
                <span className="er-table-node__col-name">{col.name}</span>
                <span className="er-table-node__col-type">{col.type}</span>
              </div>
              
              <Handle
                type="source"
                position={Position.Right}
                id={`source-${col.name}`}
                className="er-table-node__row-handle"
                style={{ top: `${(index + 0.5) * 24 + 4}px` }}
              />
            </div>
          );
        })}
      </div>
      
      {/* Source handle at bottom center for connections falling directly from the table */}
      <Handle type="source" position={Position.Bottom} className="er-table-node__handle" />
    </div>
  );
}
