import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { TableNode as TypedTableNode, ColumnDef } from '../types';
import { Key, Plus, X, Minus } from 'lucide-react';
import '../styles/er.css';

interface TableNodeProps extends NodeProps<TypedTableNode> {
  onDeleteTable?: (nodeId: string) => void;
  onUpdateTableName?: (nodeId: string, name: string) => void;
  onUpdateColumns?: (nodeId: string, columns: ColumnDef[]) => void;
}

export function TableNode({
  id,
  data,
  selected,
  onDeleteTable,
  onUpdateTableName,
  onUpdateColumns,
}: TableNodeProps) {

  const handleUpdateColumn = (index: number, changes: Partial<ColumnDef>) => {
    const nextCols = [...data.columns];
    nextCols[index] = { ...nextCols[index], ...changes } as ColumnDef;
    onUpdateColumns?.(id, nextCols);
  };

  const handleAddColumn = () => {
    onUpdateColumns?.(id, [...data.columns, { name: 'new_field', type: 'VARCHAR(20)' }]);
  };

  const handleTableNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUpdateTableName?.(id, e.target.value.toUpperCase());
  };

  return (
    <div className={`er-table-node ${selected ? 'er-table-node--selected' : ''} ${data.syncState ? `er-table-node--sync-${data.syncState}` : ''}`}>
      {/* Target handle at top center for connections falling directly to the table */}
      <Handle type="target" position={Position.Top} className="er-table-node__handle" />

      <div className="er-table-node__header nodrag">
        <span className="er-table-node__icon">田</span>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center' }}>
          <input 
            className="er-table-node__title-input" 
            value={data.tableName} 
            onChange={handleTableNameChange}
            style={{ 
              background: 'transparent', border: 'none', color: 'inherit',
              fontWeight: 'bold', outline: 'none', width: '100%',
              cursor: 'text'
            }}
          />
          {data.syncState === 'added' && <span style={{fontSize: 10, background: 'rgba(255,255,255,0.2)', padding: '0 4px', borderRadius: 4, marginLeft: 4}}>[+]</span>}
          {data.syncState === 'deleted' && <span style={{fontSize: 10, background: 'rgba(255,255,255,0.2)', padding: '0 4px', borderRadius: 4, marginLeft: 4}}>[Del]</span>}
        </div>
        
        {/* Table Deletion Control */}
        <button 
          className="er-table-node__delete-btn"
          onClick={() => onDeleteTable?.(id)}
          style={{
            background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.6)',
            cursor: 'pointer', padding: '0 4px', display: 'flex', alignItems: 'center'
          }}
          title="从画布移除"
        >
          <X size={14} />
        </button>
      </div>
      
      <div className="er-table-node__body">
        {data.columns.map((col, index) => {
          return (
            <div key={col.name} className={`er-table-node__row ${col.syncState ? `er-table-node__row--sync-${col.syncState}` : ''}`}>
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
              
              <div className="er-table-node__row-content nodrag">
                <span 
                  className="er-table-node__col-icon"
                  style={{ cursor: 'pointer' }}
                  onClick={() => handleUpdateColumn(index, { isPrimaryKey: !col.isPrimaryKey })}
                  title="Toggle Primary Key"
                >
                  {col.isPrimaryKey ? <Key size={12} color="var(--color-warning)" /> : 
                   col.isForeignKey ? <Key size={12} color="var(--color-primary)" /> : 
                   <span style={{ display: 'inline-block', width: '12px' }} />}
                </span>
                
                <input 
                  className="er-table-node__col-name-input"
                  value={col.name}
                  onChange={(e) => handleUpdateColumn(index, { name: e.target.value })}
                  readOnly={col.syncState === 'deleted'}
                  style={{ 
                    flex: 1, background: 'transparent', border: 'none', 
                    color: 'var(--color-text)', outline: 'none', padding: 0
                  }}
                />
                
                {col.syncState === 'modified' && <span style={{fontSize: 10, color: '#faad14', userSelect: 'none'}} title="Modified">✎</span>}
                
                <select 
                  className="er-table-node__col-type-select"
                  value={col.type}
                  onChange={(e) => handleUpdateColumn(index, { type: e.target.value })}
                  disabled={col.syncState === 'deleted'}
                  style={{ 
                    width: '90px', background: 'transparent', border: 'none', 
                    color: 'var(--color-text-muted)', fontSize: '10px',
                    outline: 'none', textAlign: 'right'
                  }}
                >
                  <option value="INT">INT</option>
                  <option value="BIGINT">BIGINT</option>
                  <option value="VARCHAR(20)">VARCHAR(20)</option>
                  <option value="VARCHAR(50)">VARCHAR(50)</option>
                  <option value="VARCHAR(255)">VARCHAR(255)</option>
                  <option value="TEXT">TEXT</option>
                  <option value="DATE">DATE</option>
                  <option value="DATETIME">DATETIME</option>
                  <option value="TIMESTAMP">TIMESTAMP</option>
                  <option value="DECIMAL(10,2)">DECIMAL(10,2)</option>
                  <option value="BOOLEAN">BOOLEAN</option>
                </select>

                {/* Inline row delete */}
                <span
                  className="er-table-node__row-delete"
                  onClick={() => {
                    const nextCols = data.columns.filter((_: ColumnDef, i: number) => i !== index);
                    onUpdateColumns?.(id, nextCols);
                  }}
                  title="删除字段"
                  style={{
                    cursor: 'pointer', color: 'var(--color-text-muted)',
                    opacity: 0, transition: 'opacity 0.15s',
                    display: 'flex', alignItems: 'center', marginLeft: '2px',
                  }}
                >
                  <Minus size={10} />
                </span>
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
        {/* Hover/Add Column footer */}
        <div style={{ padding: '2px 8px', textAlign: 'center', opacity: selected ? 1 : 0.2, transition: 'opacity 0.2s' }}>
          <button 
            className="nodrag"
            onClick={handleAddColumn}
            style={{ 
              background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', gap: '4px'
            }}
          >
            <Plus size={12} /> 添加字段
          </button>
        </div>
      </div>
      
      {/* Source handle at bottom center for connections falling directly from the table */}
      <Handle type="source" position={Position.Bottom} className="er-table-node__handle" />
    </div>
  );
}
