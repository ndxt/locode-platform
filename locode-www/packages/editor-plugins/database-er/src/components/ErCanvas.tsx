import React, { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import {
  ReactFlow,
  type OnNodesChange,
  type OnEdgesChange,
  type ReactFlowInstance,
  applyNodeChanges,
  applyEdgeChanges,
  Background,
  Controls,
  type Node,
  addEdge,
  type Connection,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';

import { TableNode } from '../nodes/TableNode';
import { RelationEdge } from '../edges/RelationEdge';
import { TableManager } from '../panels/TableManager';
import type { TableNode as TypedTableNode, RelationEdge as TypedRelationEdge } from '../types';
import '../styles/er.css';

// We import these only conceptually, assuming they exist in `@shenbi/editor-ui`
// because the Gateway plugin uses them.
import { CanvasToolRail, CanvasZoomHud, useWorkspaceHost } from '@shenbi/editor-ui';
import { PlusSquare } from 'lucide-react';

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
    position: { x: 100, y: 100 },
    data: {
      tableName: 'EMPLOYEE',
      columns: [
        { name: 'EMPLOYEE_ID', type: 'INT', isPrimaryKey: true },
        { name: 'EMPLOYEE_NAME', type: 'VARCHAR(20)' },
        { name: 'EMAIL', type: 'VARCHAR(50)' },
        { name: 'JOB_ID', type: 'VARCHAR(10)', isForeignKey: true },
        { name: 'DEPARTMENT_ID', type: 'INT', isForeignKey: true },
        // A newly added field not yet committed to DB
        { name: 'BONUS_PCT', type: 'INT', syncState: 'added' },
      ],
    },
  },
  {
    id: 'JOB',
    type: 'table',
    position: { x: 500, y: 300 },
    data: {
      tableName: 'JOB',
      columns: [
        { name: 'JOB_ID', type: 'VARCHAR(10)', isPrimaryKey: true },
        // User changed type from VARCHAR to TEXT but not synced
        { name: 'JOB_TITLE', type: 'TEXT', syncState: 'modified' },
        { name: 'MIN_SALARY', type: 'INT' },
        // DB erased this column, the ER still holds it -> sync deleted
        { name: 'LEGACY_TIER', type: 'INT', syncState: 'deleted' },
      ],
    },
  },
  {
    id: 'DEPARTMENT',
    type: 'table',
    position: { x: 500, y: 50 },
    data: {
      tableName: 'DEPARTMENT',
      // The whole table was generated on the canvas but not written yet
      syncState: 'added',
      columns: [
        { name: 'DEPARTMENT_ID', type: 'INT', isPrimaryKey: true, syncState: 'added' },
        { name: 'DEPARTMENT_NAME', type: 'VARCHAR(30)', syncState: 'added' },
      ],
    },
  }
];

const initialEdges: TypedRelationEdge[] = [
  {
    id: 'EMPLOYEE-JOB',
    type: 'relation',
    source: 'EMPLOYEE',
    target: 'JOB',
    sourceHandle: 'source-JOB_ID',
    targetHandle: 'target-JOB_ID',
    animated: false,
  },
  {
    id: 'EMPLOYEE-DEPARTMENT',
    type: 'relation',
    source: 'EMPLOYEE',
    target: 'DEPARTMENT',
    sourceHandle: 'source-DEPARTMENT_ID',
    targetHandle: 'target-DEPARTMENT_ID',
    animated: false,
  }
];

export function ERCanvasRenderer({ context }: ERCanvasRendererProps) {
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const [nodes, setNodes] = useState<TypedTableNode[]>(initialNodes);
  const [edges, setEdges] = useState<TypedRelationEdge[]>(initialEdges);
  const [viewport, setViewport] = useState({ x: 0, y: 0, zoom: 1 });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [syncPreviewVisible, setSyncPreviewVisible] = useState(false);

  const onNodesChange: OnNodesChange<Node> = useCallback(
    (changes) => setNodes((nds) => applyNodeChanges(changes, nds) as TypedTableNode[]),
    []
  );

  const onEdgesChange: OnEdgesChange = useCallback(
    (changes) => setEdges((eds) => applyEdgeChanges(changes, eds) as TypedRelationEdge[]),
    []
  );

  const onConnect = useCallback(
    (connection: Connection) => setEdges((eds: TypedRelationEdge[]) => addEdge({ 
      ...connection, 
      type: 'relation', 
      data: { relationType: '1:N' } 
    }, eds) as TypedRelationEdge[]),
    [setEdges]
  );

  const handleCreateNewTable = () => {
    const newId = `Table_${Date.now()}`;
    const newTable: TypedTableNode = {
      id: newId,
      type: 'table',
      position: { x: viewport.x * -1 + 200, y: viewport.y * -1 + 200 }, // rough center
      data: {
        tableName: 'NEW_TABLE',
        columns: [
          { name: 'ID', type: 'INT', isPrimaryKey: true },
        ],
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

      if (!type || !reactFlowWrapper.current) {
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
          columns: [
            { name: 'ID', type: 'INT', isPrimaryKey: true, syncState: 'added' },
          ],
          syncState: 'added'
        },
      };

      setNodes((nds: TypedTableNode[]) => nds.concat(newTable));
    },
    [viewport]
  );

  const selectedNode = useMemo(() => {
    return selectedNodeId ? nodes.find(n => n.id === selectedNodeId) || null : null;
  }, [selectedNodeId, nodes]);

  // Use the runtime to notify the host that it's ready, just like canvas does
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
          if (nodes.length === 1) {
            setSelectedNodeId(nodes[0].id);
          } else if (nodes.length === 0) {
            setSelectedNodeId(null);
          }
        }}
        onMove={(_, vp) => setViewport(vp)}
        fitView
        selectNodesOnDrag={false}
      >
        <Background color="rgba(255, 255, 255, 0.05)" gap={16} />
      </ReactFlow>

      {/* Floating Canvas Tools */}
      <div style={{ position: 'absolute', top: 16, left: 16, zIndex: 10 }}>
        <button 
          onClick={handleCreateNewTable}
          style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            background: 'var(--color-primary)', color: '#fff',
            border: 'none', padding: '8px 12px', borderRadius: '4px',
            cursor: 'pointer', fontWeight: 500, fontSize: '13px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.2)'
          }}
        >
          <PlusSquare size={16} /> New Table
        </button>
      </div>

      {/* Global Sync Action */}
      <div style={{ position: 'absolute', top: 16, right: 16, zIndex: 10 }}>
        <button 
          onClick={() => setSyncPreviewVisible(true)}
          style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            background: '#52c41a', color: '#fff',
            border: 'none', padding: '8px 16px', borderRadius: '4px',
            cursor: 'pointer', fontWeight: 600, fontSize: '13px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.2)'
          }}
        >
          Sync to Database
        </button>
      </div>

      {syncPreviewVisible && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, 
          background: 'rgba(0,0,0,0.5)', zIndex: 1000,
          display: 'flex', justifyContent: 'center', alignItems: 'center'
        }}>
          <div style={{
            background: 'var(--color-surface)', width: '600px', borderRadius: '8px',
            padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.3)'
          }}>
            <h2 style={{margin: 0, fontSize: '18px'}}>Global Sync Validation</h2>
            <p style={{margin: 0, color: 'var(--color-text-muted)', fontSize: '13px'}}>Previewing DDL execution commands for all detected Schema modifications.</p>
            <div style={{
               background: '#1e1e1e', color: '#d4d4d4', fontFamily: 'monospace',
               padding: '16px', borderRadius: '4px', height: '200px', overflowY: 'auto',
               fontSize: '12px'
            }}>
              -- AUTO GENERATED SYNC SCRIPT<br/>
              <span style={{color: '#52c41a'}}>CREATE TABLE DEPARTMENT (...);</span><br/>
              <span style={{color: '#faad14'}}>ALTER TABLE JOB MODIFY COLUMN JOB_TITLE TEXT;</span><br/>
              <span style={{color: '#f5222d'}}>ALTER TABLE JOB DROP COLUMN LEGACY_TIER;</span><br/>
              <span style={{color: '#52c41a'}}>ALTER TABLE EMPLOYEE ADD COLUMN BONUS_PCT INT;</span><br/>
              -- Execute to commit changes.
            </div>
            <div style={{display: 'flex', justifyContent: 'flex-end', gap: '12px'}}>
              <button 
                onClick={() => setSyncPreviewVisible(false)}
                style={{padding: '8px 16px', background: 'transparent', border: '1px solid var(--color-border)', color: 'var(--color-text)', borderRadius: '4px', cursor: 'pointer'}}
              >
                Cancel
              </button>
              <button 
                onClick={() => setSyncPreviewVisible(false)}
                style={{padding: '8px 16px', background: '#52c41a', border: 'none', color: '#fff', borderRadius: '4px', cursor: 'pointer', fontWeight: 600}}
              >
                Commit to Database
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Integrate Common Zoom/Tool Utilities from editor-ui if needed (mocked equivalent) */}
      <div style={{ position: 'absolute', bottom: 16, right: 16 }}>
         {/* Could be <CanvasZoomHud zoom={viewport.zoom} /> Native tools missing exports possibly, use Controls. */}
         <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: '4px', borderRadius: '4px', fontSize: '12px' }}>
            {Math.round(viewport.zoom * 100)}%
         </div>
      </div>

      {/* Drawer mapped to selection */}
      {selectedNode && (
        <TableManager node={selectedNode} onClose={() => setSelectedNodeId(null)} />
      )}
    </div>
  );
}
