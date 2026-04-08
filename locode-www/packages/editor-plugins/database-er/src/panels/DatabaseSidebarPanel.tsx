import React, { useState } from 'react';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { Database, Folder, Table, Server } from 'lucide-react';
import '../styles/er.css';

export interface DatabaseSidebarPanelProps {
  context: SidebarTabRenderContext;
}

export function DatabaseSidebarPanel({ context }: DatabaseSidebarPanelProps) {
  const [activeResource, setActiveResource] = useState('local-db');

  const onDragStart = (event: React.DragEvent, tableName: string) => {
    event.dataTransfer.setData('application/reactflow', 'table');
    event.dataTransfer.setData('application/shenbi-table-name', tableName);
    event.dataTransfer.effectAllowed = 'move';
  };

  return (
    <div className="database-sidebar">
      <div className="database-sidebar__header">
        <Server size={14} />
        <span>Data Sources</span>
      </div>
      
      <div className="database-sidebar__resource-list">
        <div 
          className={`database-sidebar__resource-item ${activeResource === 'local-db' ? 'database-sidebar__resource-item--active' : ''}`}
          onClick={() => setActiveResource('local-db')}
        >
          <Database size={14} />
          <span>Local PostgreSQL</span>
        </div>
        <div 
          className={`database-sidebar__resource-item ${activeResource === 'remote-mysql' ? 'database-sidebar__resource-item--active' : ''}`}
          onClick={() => setActiveResource('remote-mysql')}
        >
          <Database size={14} />
          <span>Production MySQL</span>
        </div>
      </div>

      <div className="database-sidebar__tree">
        {/* Mock Tree implementation */}
        <div className="database-sidebar__tree-item" style={{ color: 'var(--color-text-muted)' }}>
          <Folder size={14} />
          <span>public (Schema)</span>
        </div>
        
        {['EMPLOYEE', 'JOB', 'DEPARTMENT', 'SALES', 'LOGS'].map((tableName) => (
          <div 
            key={tableName}
            className="database-sidebar__tree-item" 
            style={{ paddingLeft: '16px' }}
            draggable
            onDragStart={(e) => onDragStart(e, tableName)}
          >
            <Table size={14} color="var(--color-primary)" />
            <span>{tableName}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
