import React from 'react';
import { X, ExternalLink } from 'lucide-react';
import type { TableNode } from '../types';

export interface TableDrawerViewProps {
  node: TableNode;
  onClose: () => void;
}

export function TableDrawerView({ node, onClose }: TableDrawerViewProps) {
  return (
    <div 
      className="er-table-drawer" 
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: '300px',
        background: 'var(--color-surface)',
        borderTop: '1px solid var(--color-border)',
        boxShadow: '0 -4px 12px rgba(0,0,0,0.1)',
        zIndex: 100,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div 
        style={{
          padding: '12px 16px',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'var(--color-surface-sunken)',
        }}
      >
        <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 600 }}>
          Table: {node.data.tableName}
        </h3>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button 
            title="Open in Tab"
            onClick={() => {
              // TODO: Integrate with context.commands.execute('tab.open', {...})
              console.log('Pop out to tab:', node.data.tableName);
            }}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--color-primary)',
              cursor: 'pointer',
            }}
          >
            <ExternalLink size={16} />
          </button>
          <button 
            title="Close Drawer"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--color-text-muted)',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div style={{ flex: 1, padding: '16px', overflowY: 'auto' }}>
        {/* Mock Tabs Structure */}
        <div style={{ display: 'flex', gap: '16px', borderBottom: '1px solid var(--color-border)', marginBottom: '16px' }}>
          <div style={{ paddingBottom: '8px', borderBottom: '2px solid var(--color-primary)', color: 'var(--color-primary)', fontWeight: 600 }}>Structure</div>
          <div style={{ paddingBottom: '8px', color: 'var(--color-text-muted)' }}>Data</div>
        </div>

        <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', fontSize: '12px' }}>
          <thead>
            <tr style={{ background: 'var(--color-surface-sunken)', color: 'var(--color-text-muted)' }}>
              <th style={{ padding: '8px' }}>Column</th>
              <th style={{ padding: '8px' }}>Type</th>
              <th style={{ padding: '8px' }}>PK</th>
              <th style={{ padding: '8px' }}>FK</th>
            </tr>
          </thead>
          <tbody>
            {node.data.columns.map(col => (
              <tr key={col.name} style={{ borderBottom: '1px solid var(--color-border)' }}>
                <td style={{ padding: '8px', fontWeight: 500 }}>{col.name}</td>
                <td style={{ padding: '8px', color: 'var(--color-primary)' }}>{col.type}</td>
                <td style={{ padding: '8px' }}>{col.isPrimaryKey ? '✓' : ''}</td>
                <td style={{ padding: '8px' }}>{col.isForeignKey ? '✓' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
