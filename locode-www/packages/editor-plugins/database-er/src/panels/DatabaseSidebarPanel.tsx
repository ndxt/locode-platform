import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { Database, Folder, Table, Server } from 'lucide-react';
import '../styles/er.css';

export interface DatabaseSidebarPanelProps {
  context: SidebarTabRenderContext;
}

function createDefaultDatabaseDocument(): Record<string, unknown> {
  return {
    id: 'db-er-demo',
    name: '数据库ER示意图',
    nodes: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

export function DatabaseSidebarPanel({ context }: DatabaseSidebarPanelProps) {
  const [activeResource, setActiveResource] = useState('local-db');
  const hasAutoOpenedRef = useRef(false);
  const pluginContext = context.environment.pluginContext;
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const storageAccess = useMemo(
    () => (pluginContext ? getPluginStorageAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const feedbackAccess = useMemo(
    () => (pluginContext ? getPluginFeedbackAccess(pluginContext) : undefined),
    [pluginContext],
  );

  const onDragStart = (event: React.DragEvent, tableName: string) => {
    event.dataTransfer.setData('application/reactflow', 'table');
    event.dataTransfer.setData('application/shenbi-table-name', tableName);
    event.dataTransfer.effectAllowed = 'move';
  };

  const ensureDiagramOpen = useCallback(async () => {
    const filesystem = storageAccess?.filesystem;
    if (!filesystem) {
      feedbackAccess?.notifications?.warning?.('当前工作区尚未准备好数据库文件服务。');
      return;
    }

    let fileId: string | undefined;
    const existingDbFile = filesystem.queryFileOptions?.('db')?.[0];
    if (typeof existingDbFile?.rawValue === 'string' && existingDbFile.rawValue.length > 0) {
      fileId = existingDbFile.rawValue;
    } else {
      fileId = await filesystem.createFile('数据库ER示意图', 'db', createDefaultDatabaseDocument());
    }

    if (!fileId) {
      feedbackAccess?.notifications?.error?.('打开数据库ER图失败。');
      return;
    }

    await commandAccess?.execute('tab.open', { fileId });
  }, [commandAccess, feedbackAccess, storageAccess]);

  useEffect(() => {
    if (hasAutoOpenedRef.current) {
      return;
    }
    hasAutoOpenedRef.current = true;
    void ensureDiagramOpen();
  }, [ensureDiagramOpen]);

  return (
    <div className="database-sidebar">
      <div className="database-sidebar__header">
        <Server size={14} />
        <span>Database</span>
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
            onClick={() => {
              void ensureDiagramOpen();
            }}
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
