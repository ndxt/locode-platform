import React, { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import {
  ReactFlow,
  type OnNodesChange,
  type OnEdgesChange,
  applyNodeChanges,
  applyEdgeChanges,
  Background,
  MiniMap,
  type Node,
  addEdge,
  type Connection,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';

import { TableNode } from '../nodes/TableNode';
import { RelationEdge } from '../edges/RelationEdge';
import { TableManager } from '../panels/TableManager';
import type {
  TableNode as TypedTableNode,
  RelationEdge as TypedRelationEdge,
  ColumnDef,
  SyncState,
} from '../types';
import '../styles/er.css';

import { CanvasToolRail, CanvasZoomHud, useWorkspaceHost } from '@shenbi/editor-ui';
import { PlusSquare, LayoutDashboard } from 'lucide-react';

const nodeTypes = {
  table: TableNode,
};

const edgeTypes = {
  relation: RelationEdge,
};

export interface ERCanvasRendererProps {
  context: CanvasRendererRenderContext;
}

// Mock Database Schema
const initialNodes: TypedTableNode[] = [
  {
    id: 'EMPLOYEE',
    type: 'table',
    position: { x: 50, y: 50 },
    data: {
      tableName: 'EMPLOYEE',
      columns: [
        { name: 'EMPLOYEE_ID', type: 'INT', isPrimaryKey: true, notNull: true, autoIncrement: true, comment: '员工主键' },
        { name: 'EMPLOYEE_NAME', type: 'VARCHAR(20)', notNull: true, comment: '员工姓名' },
        { name: 'EMAIL', type: 'VARCHAR(50)', comment: '邮箱' },
        { name: 'JOB_ID', type: 'VARCHAR(10)', isForeignKey: true, comment: '职位外键' },
        { name: 'DEPARTMENT_ID', type: 'INT', isForeignKey: true, comment: '部门外键' },
        { name: 'BONUS_PCT', type: 'INT', syncState: 'added', comment: '奖金比例 (新增)' },
      ],
    },
  },
  {
    id: 'JOB',
    type: 'table',
    position: { x: 450, y: 300 },
    data: {
      tableName: 'JOB',
      columns: [
        { name: 'JOB_ID', type: 'VARCHAR(10)', isPrimaryKey: true, comment: '职位ID' },
        { name: 'JOB_TITLE', type: 'TEXT', syncState: 'modified', comment: '类型被修改' },
        { name: 'MIN_SALARY', type: 'INT', comment: '最低薪资' },
        { name: 'LEGACY_TIER', type: 'INT', syncState: 'deleted', comment: '已废弃' },
      ],
    },
  },
  {
    id: 'DEPARTMENT',
    type: 'table',
    position: { x: 450, y: 30 },
    data: {
      tableName: 'DEPARTMENT',
      syncState: 'added',
      columns: [
        { name: 'DEPARTMENT_ID', type: 'INT', isPrimaryKey: true, syncState: 'added', comment: '部门ID' },
        { name: 'DEPARTMENT_NAME', type: 'VARCHAR(30)', syncState: 'added', comment: '部门名称' },
      ],
    },
  },
];

const initialEdges: TypedRelationEdge[] = [
  {
    id: 'EMPLOYEE-JOB',
    type: 'relation',
    source: 'EMPLOYEE',
    target: 'JOB',
    sourceHandle: 'source-JOB_ID',
    targetHandle: 'target-JOB_ID',
    data: { relationType: '1:N' },
    animated: false,
  },
  {
    id: 'EMPLOYEE-DEPARTMENT',
    type: 'relation',
    source: 'EMPLOYEE',
    target: 'DEPARTMENT',
    sourceHandle: 'source-DEPARTMENT_ID',
    targetHandle: 'target-DEPARTMENT_ID',
    data: { relationType: '1:N' },
    animated: false,
  },
];

// ─── DDL Generation Utility ──────────────────────────────────────────
function generateGlobalDDL(nodes: TypedTableNode[]): string[] {
  const statements: string[] = [];

  for (const node of nodes) {
    const { tableName, columns, syncState } = node.data;

    if (syncState === 'added') {
      // Whole table is new → CREATE TABLE
      let ddl = `CREATE TABLE ${tableName} (\n`;
      const parts: string[] = [];
      for (const col of columns) {
        let line = `  ${col.name} ${col.type}`;
        if (col.notNull || col.isPrimaryKey) line += ' NOT NULL';
        if (col.autoIncrement) line += ' AUTO_INCREMENT';
        if (col.defaultValue) line += ` DEFAULT '${col.defaultValue}'`;
        if (col.comment) line += ` COMMENT '${col.comment}'`;
        if (col.isPrimaryKey) line += ' PRIMARY KEY';
        parts.push(line);
      }
      ddl += parts.join(',\n') + '\n);';
      statements.push(ddl);
      continue;
    }

    // Per-column changes on existing tables
    for (const col of columns) {
      if (col.syncState === 'added') {
        let def = `ALTER TABLE ${tableName} ADD COLUMN ${col.name} ${col.type}`;
        if (col.notNull) def += ' NOT NULL';
        if (col.defaultValue) def += ` DEFAULT '${col.defaultValue}'`;
        if (col.comment) def += ` COMMENT '${col.comment}'`;
        def += ';';
        statements.push(def);
      } else if (col.syncState === 'modified') {
        statements.push(`ALTER TABLE ${tableName} MODIFY COLUMN ${col.name} ${col.type};`);
      } else if (col.syncState === 'deleted') {
        statements.push(`ALTER TABLE ${tableName} DROP COLUMN ${col.name};`);
      }
    }
  }

  return statements;
}

function getDDLColor(line: string): string {
  if (line.startsWith('CREATE')) return '#52c41a';
  if (line.includes('ADD COLUMN')) return '#52c41a';
  if (line.includes('MODIFY')) return '#faad14';
  if (line.includes('DROP')) return '#f5222d';
  return '#d4d4d4';
}

// ─── Simple auto-layout using basic grid ──────────────────────────────
function autoLayout(nodes: TypedTableNode[]): TypedTableNode[] {
  const GAP_X = 320;
  const GAP_Y = 260;
  const COLS = 3;
  return nodes.map((n, i) => ({
    ...n,
    position: {
      x: (i % COLS) * GAP_X + 50,
      y: Math.floor(i / COLS) * GAP_Y + 50,
    },
  }));
}

// ─── Main Component ──────────────────────────────────────────────────
export function ERCanvasRenderer({ context }: ERCanvasRendererProps) {
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const [nodes, setNodes] = useState<TypedTableNode[]>(initialNodes);
  const [edges, setEdges] = useState<TypedRelationEdge[]>(initialEdges);
  const [viewport, setViewport] = useState({ x: 0, y: 0, zoom: 1 });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [syncPreviewVisible, setSyncPreviewVisible] = useState(false);
  // Pending connection awaiting relation type selection
  const [pendingConnection, setPendingConnection] = useState<Connection | null>(null);

  const onNodesChange: OnNodesChange<Node> = useCallback(
    (changes) => setNodes((nds) => applyNodeChanges(changes, nds) as TypedTableNode[]),
    [],
  );

  const onEdgesChange: OnEdgesChange = useCallback(
    (changes) => setEdges((eds) => applyEdgeChanges(changes, eds) as TypedRelationEdge[]),
    [],
  );

  // On connect: don't immediately add edge — show relation type picker
  const onConnect = useCallback((connection: Connection) => {
    setPendingConnection(connection);
  }, []);

  const confirmConnection = (relationType: '1:1' | '1:N' | 'N:1' | 'N:N') => {
    if (!pendingConnection) return;
    setEdges((eds: TypedRelationEdge[]) =>
      addEdge(
        {
          ...pendingConnection,
          type: 'relation',
          data: { relationType },
        },
        eds,
      ) as TypedRelationEdge[],
    );
    setPendingConnection(null);
  };

  const handleCreateNewTable = () => {
    const newId = `Table_${Date.now()}`;
    const newTable: TypedTableNode = {
      id: newId,
      type: 'table',
      position: { x: viewport.x * -1 + 200, y: viewport.y * -1 + 200 },
      data: {
        tableName: 'NEW_TABLE',
        syncState: 'added',
        columns: [{ name: 'ID', type: 'INT', isPrimaryKey: true, syncState: 'added', comment: '主键' }],
      },
    };
    setNodes((nds: TypedTableNode[]) => [...nds, newTable]);
    setSelectedNodeId(newId);
  };

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const type = event.dataTransfer.getData('application/reactflow');
      const tableName = event.dataTransfer.getData('application/shenbi-table-name');
      if (!type || !reactFlowWrapper.current) return;

      // Guard: prevent duplicate table
      const alreadyExists = nodes.some(
        (n) => n.data.tableName === tableName || n.id === `Table_${tableName}`,
      );
      if (alreadyExists) {
        console.warn(`[ER] 表 "${tableName}" 已在画布中，跳过重复添加。`);
        return;
      }

      const bounds = reactFlowWrapper.current.getBoundingClientRect();
      const position = {
        x: (event.clientX - bounds.left - viewport.x) / viewport.zoom,
        y: (event.clientY - bounds.top - viewport.y) / viewport.zoom,
      };

      const newId = `Table_${tableName || Date.now()}`;
      const newTable: TypedTableNode = {
        id: newId,
        type: 'table',
        position,
        data: {
          tableName: tableName || 'NEW_TABLE',
          syncState: 'added',
          columns: [{ name: 'ID', type: 'INT', isPrimaryKey: true, syncState: 'added' }],
        },
      };
      setNodes((nds: TypedTableNode[]) => nds.concat(newTable));
    },
    [viewport],
  );

  // ── Callback for TableManager ──
  const handleUpdateColumns = useCallback((nodeId: string, nextColumns: ColumnDef[]) => {
    setNodes((nds) =>
      nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, columns: nextColumns } } : n)),
    );
  }, []);

  const handleUpdateTableName = useCallback((nodeId: string, name: string) => {
    setNodes((nds) =>
      nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, tableName: name.toUpperCase() } } : n)),
    );
  }, []);

  const handleAutoLayout = () => {
    setNodes((nds) => autoLayout(nds));
  };

  const selectedNode = useMemo(() => {
    return selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) || null : null;
  }, [selectedNodeId, nodes]);

  // DDL for global sync
  const syncDDL = useMemo(() => generateGlobalDDL(nodes), [nodes]);
  const hasPendingChanges = syncDDL.length > 0;

  useEffect(() => {
    context.canvasHost.interaction?.onRuntimeReady?.({});
  }, [context]);

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }} ref={reactFlowWrapper}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onDragOver={onDragOver}
        onDrop={onDrop}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onSelectionChange={({ nodes }) => {
          if (nodes.length === 1 && nodes[0]) setSelectedNodeId(nodes[0].id);
          else if (nodes.length === 0) setSelectedNodeId(null);
        }}
        onMove={(_, vp) => setViewport(vp)}
        fitView
        selectNodesOnDrag={false}
      >
        <Background color="rgba(255, 255, 255, 0.05)" gap={16} />
        <MiniMap
          nodeStrokeColor={() => 'var(--color-border)'}
          nodeColor={(node: any) => {
            const s = node.data?.syncState as SyncState | undefined;
            if (s === 'added') return '#52c41a';
            if (s === 'deleted') return '#f5222d';
            return 'var(--color-primary)';
          }}
          maskColor="rgba(0,0,0,0.6)"
          style={{ background: 'var(--color-surface-sunken)' }}
        />
      </ReactFlow>

      {/* ── Toolbar: Left ── */}
      <div style={{ position: 'absolute', top: 16, left: 16, zIndex: 10, display: 'flex', gap: '8px' }}>
        <button
          onClick={handleCreateNewTable}
          style={{
            display: 'flex', alignItems: 'center', gap: '6px',
            background: 'var(--color-primary)', color: '#fff',
            border: 'none', padding: '8px 12px', borderRadius: '4px',
            cursor: 'pointer', fontWeight: 500, fontSize: '13px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
          }}
        >
          <PlusSquare size={16} /> 新建表
        </button>
        <button
          onClick={handleAutoLayout}
          title="自动布局"
          style={{
            display: 'flex', alignItems: 'center', gap: '6px',
            background: 'var(--color-surface)', color: 'var(--color-text)',
            border: '1px solid var(--color-border)', padding: '8px 12px', borderRadius: '4px',
            cursor: 'pointer', fontWeight: 500, fontSize: '13px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
          }}
        >
          <LayoutDashboard size={16} /> 自动布局
        </button>
      </div>

      {/* ── Toolbar: Right ── */}
      <div style={{ position: 'absolute', top: 16, right: 16, zIndex: 10, display: 'flex', gap: '12px', alignItems: 'center' }}>
        {hasPendingChanges && (
          <span style={{ fontSize: '12px', color: '#faad14' }}>
            {syncDDL.length} 项变更待同步
          </span>
        )}
        <button
          onClick={() => setSyncPreviewVisible(true)}
          disabled={!hasPendingChanges}
          style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            background: hasPendingChanges ? '#52c41a' : 'var(--color-surface)',
            color: hasPendingChanges ? '#fff' : 'var(--color-text-muted)',
            border: hasPendingChanges ? 'none' : '1px solid var(--color-border)',
            padding: '8px 16px', borderRadius: '4px',
            cursor: hasPendingChanges ? 'pointer' : 'default',
            fontWeight: 600, fontSize: '13px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
            opacity: hasPendingChanges ? 1 : 0.6,
          }}
        >
          同步到数据库 {hasPendingChanges ? `(${syncDDL.length})` : ''}
        </button>
      </div>

      {/* ── Relation Type Picker Popup ── */}
      {pendingConnection && (
        <div
          style={{
            position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.3)', zIndex: 1001,
            display: 'flex', justifyContent: 'center', alignItems: 'center',
          }}
          onClick={() => setPendingConnection(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--color-surface)', borderRadius: '8px',
              padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px',
              boxShadow: '0 10px 30px rgba(0,0,0,0.3)', minWidth: '240px',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '15px' }}>选择关系类型</h3>
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--color-text-muted)' }}>
              {pendingConnection.source} → {pendingConnection.target}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              {(['1:1', '1:N', 'N:1', 'N:N'] as const).map((rt) => (
                <button
                  key={rt}
                  onClick={() => confirmConnection(rt)}
                  style={{
                    padding: '10px', border: '1px solid var(--color-border)',
                    borderRadius: '6px', background: 'var(--color-surface-sunken)',
                    color: 'var(--color-text)', cursor: 'pointer',
                    fontWeight: 600, fontSize: '14px',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--color-primary)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--color-surface-sunken)')}
                >
                  {rt}
                </button>
              ))}
            </div>
            <button
              onClick={() => setPendingConnection(null)}
              style={{
                padding: '6px', background: 'transparent', border: 'none',
                color: 'var(--color-text-muted)', cursor: 'pointer', fontSize: '12px',
              }}
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* ── Sync Modal with Dynamic DDL ── */}
      {syncPreviewVisible && (
        <div
          style={{
            position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.5)', zIndex: 1000,
            display: 'flex', justifyContent: 'center', alignItems: 'center',
          }}
        >
          <div
            style={{
              background: 'var(--color-surface)', width: '640px', maxHeight: '80%',
              borderRadius: '8px', padding: '24px',
              display: 'flex', flexDirection: 'column', gap: '16px',
              boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '18px' }}>全局同步验证</h2>
            <p style={{ margin: 0, color: 'var(--color-text-muted)', fontSize: '13px' }}>
              以下 {syncDDL.length} 条 DDL 语句将被执行以同步画布变更到目标数据库。
            </p>
            <div
              style={{
                background: '#1e1e1e', color: '#d4d4d4', fontFamily: 'monospace',
                padding: '16px', borderRadius: '4px', flex: 1,
                minHeight: '160px', maxHeight: '300px', overflowY: 'auto',
                fontSize: '12px', lineHeight: '1.6',
              }}
            >
              <div style={{ color: '#6a9955', marginBottom: '8px' }}>-- AUTO GENERATED SYNC SCRIPT</div>
              {syncDDL.length === 0 ? (
                <div style={{ color: '#6a9955' }}>-- No pending changes detected.</div>
              ) : (
                syncDDL.map((line, i) => (
                  <div key={i} style={{ color: getDDLColor(line), whiteSpace: 'pre-wrap', marginBottom: '4px' }}>
                    {line}
                  </div>
                ))
              )}
              <div style={{ color: '#6a9955', marginTop: '8px' }}>-- END OF SCRIPT</div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              <button
                onClick={() => setSyncPreviewVisible(false)}
                style={{
                  padding: '8px 16px', background: 'transparent',
                  border: '1px solid var(--color-border)', color: 'var(--color-text)',
                  borderRadius: '4px', cursor: 'pointer',
                }}
              >
                取消
              </button>
              <button
                onClick={() => setSyncPreviewVisible(false)}
                style={{
                  padding: '8px 16px', background: '#52c41a', border: 'none',
                  color: '#fff', borderRadius: '4px', cursor: 'pointer', fontWeight: 600,
                }}
              >
                确认执行落库
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Zoom HUD ── */}
      <div style={{ position: 'absolute', bottom: 16, left: 16 }}>
        <div
          style={{
            background: 'var(--color-surface)', border: '1px solid var(--color-border)',
            padding: '4px 8px', borderRadius: '4px', fontSize: '12px',
          }}
        >
          {Math.round(viewport.zoom * 100)}%
        </div>
      </div>

      {/* ── Table Manager Drawer ── */}
      {selectedNode && (
        <TableManager
          key={selectedNode.id}
          node={selectedNode}
          onClose={() => setSelectedNodeId(null)}
          onUpdateColumns={handleUpdateColumns}
          onUpdateTableName={handleUpdateTableName}
        />
      )}
    </div>
  );
}
