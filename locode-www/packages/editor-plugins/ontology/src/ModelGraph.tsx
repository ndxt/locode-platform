import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  Handle,
  Position,
  MarkerType,
  applyNodeChanges,
  SelectionMode,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Alert, AutoComplete, Button, Dropdown, Input, Select, Tooltip } from 'antd';
import {
  Database,
  Ellipsis,
  GitBranch,
  KeyRound,
  Plus,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { CanvasToolRail, CanvasZoomHud } from '@shenbi/editor-ui/canvas-controls';
import type { PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { label, modelGraph, objectSemantics, record, rows, type ModelEntry } from './model-graph';
import { semanticGraph } from './semantic-graph';
import { searchModel } from './model-edit';
import { selectedDefinitions } from './model-selection';
import { useModelLayout } from './useModelLayout';
import type { OntologySession, OntologyViewState } from './session-store';
import type { ModelDialog } from './ModelDialogs';
import './ontology.css';

type ModelNode = Node<{
  object?: ModelEntry;
  label?: string;
  count?: string;
  onField?: (index: number) => void;
  highlight?: number;
  query?: string;
}>;
function ObjectCard({ data, selected }: NodeProps<ModelNode>) {
  const object = data.object!;
  const keys =
    record(object.key) && Array.isArray(object.key.properties) ? object.key.properties : [];
  return (
    <div className={`ontology-node ${selected ? 'is-selected' : ''}`}>
      <Handle type="target" position={Position.Left} />
      <div className="ontology-node__header">
        <Database size={16} />
        <div>
          <strong>{label(object.displayName) || label(object.id) || '未命名对象'}</strong>
          <span>{label(object.id)}</span>
        </div>
      </div>
      <div className="ontology-node__fields">
        {rows(object.properties).map((property, index) => (
          <button
            type="button"
            className={`ontology-node__field nodrag nopan ${data.highlight === index ? 'is-highlighted' : ''}`}
            key={index}
            title={`${label(property.displayName)} · ${label(property.id)} · 点击编辑`}
            onClick={(event) => {
              event.stopPropagation();
              data.onField?.(index);
            }}
          >
            <span className="ontology-node__key">
              {keys.includes(property.id) && <KeyRound size={11} aria-label="主键" />}
            </span>
            <span className="ontology-node__name">
              {label(property.displayName) || label(property.id)}
              {property.required === true && <sup aria-label="必填">*</sup>}
            </span>
            <span className="ontology-node__type">
              {label(property.type)}
              {typeof property.scale === 'number' ? `(${property.scale})` : ''}
            </span>
          </button>
        ))}
        {!rows(object.properties).length && (
          <div className="ontology-node__empty">双击对象添加属性</div>
        )}
      </div>
      <div className="ontology-node__footer">{data.count}</div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
const nodeTypes = { businessObject: ObjectCard };
const isInput = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  Boolean(
    target.closest('input,textarea,select,[contenteditable="true"],[role="dialog"],[role="grid"]'),
  );

export function ModelGraph({
  model,
  state,
  session,
  onReveal,
  onDialog,
  onInspector,
  onJSON,
  readOnly,
  persistence,
  layoutKey,
}: {
  model: ModelEntry;
  state: OntologyViewState;
  session: OntologySession;
  readOnly: boolean;
  onReveal: (target: string) => void;
  onDialog: (dialog: ModelDialog) => void;
  onInspector: () => void;
  onJSON: () => void;
  persistence?: PluginPersistenceService | undefined;
  layoutKey?: string | undefined;
}) {
  const graph = useMemo(() => modelGraph(model), [model]);
  const semantic = useMemo(
    () => (state.layer === 'objects' ? undefined : semanticGraph(model, state.layer)),
    [model, state.layer],
  );
  const [flow, setFlow] = useState<ReactFlowInstance<ModelNode>>();
  const [mode, setMode] = useState<'select' | 'pan'>('select');
  const [space, setSpace] = useState(false);
  const [snap, setSnap] = useState(true);
  const [scale, setScale] = useState(1);
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const layout = useModelLayout(session, persistence, layoutKey);
  const [nodes, setNodes] = useState<ModelNode[]>([]);
  const restoring = useRef(true);
  const restoreKey = useRef('');
  const currentLayer = useRef(state.layer);
  currentLayer.current = state.layer;
  const positions = state.positions;
  useEffect(() => {
    const next: ModelNode[] = semantic
      ? semantic.nodes.map((item) => ({
          ...item,
          sourcePosition: Position.Right,
          targetPosition: Position.Left,
          selected: state.selected.includes(item.id),
          className: 'ontology-semantic-node',
          style: {
            background: 'var(--node-bg)',
            color: 'var(--text-primary)',
            borderColor: 'var(--border-ide)',
          },
        }))
      : graph.objects.map((object, index) => {
          const semantics = objectSemantics(model, label(object.id));
          return {
            id: `objects:${index}`,
            type: 'businessObject',
            selected: state.selected.includes(`objects:${index}`),
            position: positions[label(object.id)] ?? {
              x: (index % 3) * 360,
              y: Math.floor(index / 3) * 400,
            },
            data: {
              object,
              count: `动作 ${semantics.actions.length} · 状态图 ${semantics.lifecycles.length} · 权限 ${semantics.policies.length}`,
              onField: (property) => onReveal(`objects:${index}:properties:${property}`),
              ...(state.drawer?.object === index && state.drawer.property !== undefined
                ? { highlight: state.drawer.property }
                : {}),
            },
          };
        });
    setNodes(next);
  }, [graph, model, semantic, positions, state.selected, state.drawer, onReveal]);
  const fit = () => {
    void flow?.fitView({ padding: 0.18, maxZoom: 1, duration: 160 });
  };
  const center = (selection = false) => {
    const selectedNodes = new Set(state.selected);
    graph.edges
      .filter((edge) => state.selected.includes(edge.id))
      .forEach((edge) => {
        selectedNodes.add(edge.source);
        selectedNodes.add(edge.target);
      });
    const visible =
      flow?.getNodes().filter((node) => !selection || selectedNodes.has(node.id)) ?? [];
    if (!visible.length || !flow) return;
    const minX = Math.min(...visible.map((node) => node.position.x));
    const maxX = Math.max(
      ...visible.map((node) => node.position.x + (node.measured?.width ?? 280)),
    );
    const minY = Math.min(...visible.map((node) => node.position.y));
    const maxY = Math.max(
      ...visible.map((node) => node.position.y + (node.measured?.height ?? 120)),
    );
    void flow.setCenter((minX + maxX) / 2, (minY + maxY) / 2, {
      zoom: flow.getZoom(),
      duration: 160,
    });
  };
  useEffect(() => {
    if (!flow || !layout.loaded || !nodes.length) return;
    const key = state.layer;
    if (restoreKey.current === key) return;
    restoreKey.current = key;
    restoring.current = true;
    const viewport = session.get().viewports[key];
    const frame = requestAnimationFrame(() => {
      const result = viewport
        ? flow.setViewport(viewport)
        : flow.fitView({ padding: 0.18, maxZoom: 1 });
      void result.then(() => {
        restoring.current = false;
        setScale(flow.getZoom());
        session.update({ viewports: { ...session.get().viewports, [key]: flow.getViewport() } });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [flow, layout.loaded, state.layer, nodes.length, session]);
  useEffect(() => {
    if (!flow || !state.reveal || !nodes.length) return;
    const node = nodes.find(
      (item) => item.id === state.reveal!.target.split(':').slice(0, 2).join(':'),
    );
    if (!node) return;
    const frame = requestAnimationFrame(() => {
      const zoom = Math.max(0.85, flow.getZoom());
      const drawerOffset = session.get().drawer ? session.get().drawerHeight / 2 / zoom : 0;
      void flow
        .setCenter(node.position.x + 140, node.position.y + 80 + drawerOffset, {
          zoom,
          duration: 180,
        })
        .then(() => {
          if (session.get().reveal?.sequence === state.reveal?.sequence)
            session.update({ reveal: undefined });
        });
    });
    return () => cancelAnimationFrame(frame);
  }, [state.reveal, state.layer, flow, nodes.length, session]);
  useEffect(() => {
    const release = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpace(false);
    };
    const blur = () => setSpace(false);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', blur);
    };
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(selectedDefinitions(model, state.selected), null, 2),
      );
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法访问剪贴板');
    }
  };
  const paste = async () => {
    try {
      const fragment: unknown = JSON.parse(await navigator.clipboard.readText());
      if (
        !record(fragment) ||
        Object.keys(fragment).some((key) => !['objects', 'links'].includes(key)) ||
        ['objects', 'links'].some(
          (key) =>
            fragment[key] !== undefined &&
            (!Array.isArray(fragment[key]) || !fragment[key].every(record)),
        )
      )
        throw new Error('剪贴板须包含 objects / links 定义片段');
      onDialog({ kind: 'paste', fragment });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '剪贴板不可读取');
    }
  };
  const arrange = (horizontal: boolean) => {
    const ranks = new Map(graph.objects.map((_, index) => [`objects:${index}`, 0]));
    const visited = new Set<string>();
    const visit = (id: string, rank: number) => {
      if (visited.has(id)) return;
      visited.add(id);
      ranks.set(id, rank);
      graph.edges
        .filter((edge) => edge.source === id)
        .forEach((edge) => visit(edge.target, rank + 1));
    };
    graph.objects.forEach((_, index) => {
      const id = `objects:${index}`;
      if (!graph.edges.some((edge) => edge.target === id)) visit(id, 0);
    });
    graph.objects.forEach((_, index) => visit(`objects:${index}`, 0));
    const bottoms = new Map<number, number>();
    const next = Object.fromEntries(
      graph.objects.map((object, index) => {
        const rank = horizontal ? ranks.get(`objects:${index}`)! : index % 3;
        const y = bottoms.get(rank) ?? 0;
        bottoms.set(rank, y + 150 + rows(object.properties).length * 28);
        return [label(object.id), { x: rank * 370, y }];
      }),
    );
    layout.changed({ positions: next });
    requestAnimationFrame(() => requestAnimationFrame(fit));
  };
  const locked = readOnly || state.layer !== 'objects';
  const disabledReason = readOnly
    ? '当前模型只读'
    : state.layer !== 'objects'
      ? '此图层仅浏览关联；选择动作或权限可在属性栏维护现有条件'
      : '';
  return (
    <div
      className="ontology-model"
      ref={root}
      tabIndex={0}
      aria-label="本体论画布"
      onPointerDownCapture={() => {
        layout.touch();
        if (!layout.loaded && flow) {
          restoring.current = false;
          session.update({
            viewports: { ...session.get().viewports, [state.layer]: flow.getViewport() },
          });
        }
      }}
      onKeyDown={(event) => {
        if (isInput(event.target)) return;
        layout.touch();
        if (!layout.loaded) restoring.current = false;
        const key = event.key.toLowerCase();
        if ((event.ctrlKey || event.metaKey) && key === 'c' && state.selected.length) {
          event.preventDefault();
          void copy();
        } else if ((event.ctrlKey || event.metaKey) && key === 'v' && !locked) {
          event.preventDefault();
          void paste();
        } else if (event.ctrlKey || event.metaKey || event.altKey) return;
        else if ((key === 'delete' || key === 'backspace') && !locked && state.selected.length) {
          event.preventDefault();
          onDialog({ kind: 'delete', targets: state.selected });
        } else if (key === 'v') setMode('select');
        else if (key === 'h') setMode('pan');
        else if (key === ' ') {
          event.preventDefault();
          setSpace(true);
        } else if (key === 'escape') {
          session.update({ drawer: undefined, selected: [] });
        } else if (event.shiftKey && event.code === 'Digit1') {
          event.preventDefault();
          fit();
        } else if (event.shiftKey && event.code === 'Digit2') {
          event.preventDefault();
          center();
        } else if (event.shiftKey && event.code === 'Digit3') {
          event.preventDefault();
          center(true);
        }
      }}
    >
      <div className="ontology-toolbar" role="toolbar" aria-label="模型工具栏">
        <Select
          size="small"
          aria-label="语义图层"
          value={state.layer}
          onChange={(layer) => {
            restoring.current = true;
            session.update((previous) => ({
              layer,
              selectedByLayer: { ...previous.selectedByLayer, [previous.layer]: previous.selected },
              selected:
                previous.selectedByLayer[layer] ??
                previous.selected.filter((target) => target.startsWith('objects:')),
            }));
          }}
          options={[
            { value: 'objects', label: '对象与关系' },
            { value: 'actions', label: '业务动作' },
            { value: 'policies', label: '权限关联' },
          ]}
        />
        <AutoComplete
          size="small"
          className="ontology-search"
          aria-label="查找对象或属性"
          value={state.search}
          onChange={(search) => session.update({ search })}
          options={searchModel(model, state.search).map((result) => ({
            value: result.target,
            label: (
              <span>
                <small>{result.kind}</small> {result.label}
              </span>
            ),
          }))}
          onSelect={(target) => {
            const query = state.search;
            onReveal(target);
            session.update({ search: query });
          }}
        >
          <Input
            size="small"
            prefix={<Search size={13} />}
            placeholder="查找对象 / 字段"
            aria-label="查找对象或属性"
          />
        </AutoComplete>
        <Tooltip title={disabledReason}>
          <Button
            disabled={locked}
            size="small"
            icon={<Plus size={14} />}
            onClick={() => onDialog({ kind: 'object' })}
          >
            新增对象
          </Button>
        </Tooltip>
        <Tooltip
          title={disabledReason || (graph.objects.length ? '新增有方向的业务关系' : '请先新增对象')}
        >
          <Button
            disabled={locked || !graph.objects.length}
            size="small"
            icon={<GitBranch size={14} />}
            onClick={() => onDialog({ kind: 'relation' })}
          >
            新增关系
          </Button>
        </Tooltip>
        <Tooltip title="打开属性栏">
          <Button
            size="small"
            aria-label="打开属性栏"
            icon={<SlidersHorizontal size={14} />}
            onClick={onInspector}
          />
        </Tooltip>
        <Dropdown
          menu={{
            items: [
              {
                key: 'copy',
                label: '复制选中定义',
                disabled: !state.selected.length || state.layer !== 'objects',
                onClick: () => {
                  void copy();
                },
              },
              {
                key: 'paste',
                label: '粘贴定义…',
                disabled: locked,
                onClick: () => {
                  void paste();
                },
              },
              {
                key: 'delete',
                label: '删除选中定义…',
                danger: true,
                disabled: locked || !state.selected.length,
                onClick: () => onDialog({ kind: 'delete', targets: state.selected }),
              },
              { type: 'divider' },
              {
                key: 'layout',
                label: '横向自动布局',
                disabled: state.layer !== 'objects',
                onClick: () => arrange(true),
              },
              {
                key: 'reset',
                label: '重置布局',
                disabled: state.layer !== 'objects',
                onClick: () => arrange(false),
              },
              {
                key: 'snap',
                label: `${snap ? '✓ ' : ''}网格吸附`,
                onClick: () => setSnap((value) => !value),
              },
              { key: 'json', label: '高级规则 · JSON', onClick: onJSON },
            ],
          }}
          trigger={['click']}
        >
          <Button size="small" aria-label="更多操作" icon={<Ellipsis size={16} />} />
        </Dropdown>
      </div>
      {(error || layout.error) && (
        <Alert
          type="error"
          showIcon
          title={error || layout.error}
          closable
          onClose={() => setError('')}
          action={
            layout.error ? (
              <Button size="small" onClick={layout.save}>
                重试保存布局
              </Button>
            ) : undefined
          }
        />
      )}
      {disabledReason && (
        <div className="ontology-layer-notice" role="status">
          {disabledReason}
        </div>
      )}
      <div
        className="ontology-flow"
        onPointerDown={() => root.current?.focus({ preventScroll: true })}
      >
        <ReactFlow<ModelNode>
          key={state.layer}
          nodes={nodes}
          edges={(semantic?.edges ?? graph.edges).map((edge) => ({
            ...edge,
            selected: state.selected.includes(edge.id),
            markerEnd: { type: MarkerType.ArrowClosed },
            style: {
              stroke: state.selected.includes(edge.id)
                ? 'var(--color-primary)'
                : 'var(--text-secondary)',
            },
            labelStyle: { fill: 'var(--text-primary)', fontSize: 11 },
            labelBgStyle: { fill: 'var(--bg-panel)' },
          }))}
          nodeTypes={nodeTypes}
          onInit={(instance) => {
            restoreKey.current = '';
            setFlow(instance);
          }}
          onNodesChange={(changes) => {
            setNodes((previous) => applyNodeChanges(changes, previous));
            const selections = changes.filter((change) => change.type === 'select');
            if (selections.length) {
              const selected = new Set(session.get().selected);
              selections.forEach((change) => {
                if (change.selected) selected.add(change.id);
                else selected.delete(change.id);
              });
              if ([...selected].join('|') !== session.get().selected.join('|'))
                session.update({ selected: [...selected] });
            }
          }}
          onNodeClick={() => onInspector()}
          onEdgeClick={(_, edge) => {
            if (state.layer === 'objects') {
              session.update({ selected: [edge.id] });
              onInspector();
            }
          }}
          onPaneClick={() => session.update({ selected: [] })}
          onNodeDoubleClick={(_, node) => {
            if (node.id.startsWith('objects:')) onReveal(`${node.id}:properties`);
          }}
          onNodeDragStop={(_, _node, dragged) => {
            if (state.layer !== 'objects') return;
            const next = { ...session.get().positions };
            dragged.forEach((node) => {
              const id = label(node.data.object?.id);
              if (id && graph.objects.filter((object) => object.id === id).length === 1)
                next[id] = node.position;
            });
            layout.changed({ positions: next });
          }}
          onConnect={(connection) => {
            if (locked) return;
            const from = graph.objects[Number(connection.source.split(':')[1])];
            const to = graph.objects[Number(connection.target.split(':')[1])];
            if (from && to) onDialog({ kind: 'relation', from: label(from.id), to: label(to.id) });
          }}
          onMove={(event, viewport) => {
            if (event) restoring.current = false;
            setScale(viewport.zoom);
            if (!restoring.current)
              session.update({
                viewports: { ...session.get().viewports, [currentLayer.current]: viewport },
              });
          }}
          onMoveEnd={(_, viewport) => {
            if (!restoring.current)
              layout.changed({
                viewports: { ...session.get().viewports, [currentLayer.current]: viewport },
              });
          }}
          nodesDraggable={state.layer === 'objects' && mode === 'select' && !space}
          nodesConnectable={!locked && mode === 'select' && !space}
          panOnDrag={mode === 'pan' || space ? true : [1, 2]}
          selectionOnDrag={mode === 'select' && !space}
          selectionMode={SelectionMode.Partial}
          multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
          deleteKeyCode={null}
          selectionKeyCode={null}
          panActivationKeyCode={null}
          snapToGrid={snap}
          snapGrid={[16, 16]}
          minZoom={0.15}
          maxZoom={2}
          fitView={false}
        >
          <Background gap={16} color="var(--border-ide)" />
        </ReactFlow>
        {!nodes.length && (
          <div className="ontology-empty">
            <Database size={32} />
            <strong>开始构建业务模型</strong>
            <span>新增对象，再定义字段与对象之间的关系</span>
            <Button type="primary" disabled={locked} onClick={() => onDialog({ kind: 'object' })}>
              新增对象
            </Button>
          </div>
        )}
        <CanvasToolRail
          activeTool={mode}
          spacePanActive={space}
          focusSelectionDisabled={!state.selected.length}
          onSelectTool={() => setMode('select')}
          onPanTool={() => setMode('pan')}
          onFit={fit}
          onCenter={() => center()}
          onFocusSelection={() => center(true)}
        />
        <CanvasZoomHud
          scale={scale}
          menuOpen={menuOpen}
          menuRef={menuRef}
          onZoomIn={() => {
            void flow?.zoomIn();
          }}
          onZoomOut={() => {
            void flow?.zoomOut();
          }}
          onToggleMenu={() => setMenuOpen((value) => !value)}
          onSelectScale={(zoom) => {
            void flow?.zoomTo(zoom);
            setMenuOpen(false);
          }}
          onFit={fit}
          showMinimap={false}
        />
        {(semantic?.issues ?? graph.issues).length > 0 && (
          <details className="ontology-graph-issues">
            <summary>模型问题 · {(semantic?.issues ?? graph.issues).length}</summary>
            {(semantic?.issues ?? graph.issues).map((issue, index) => (
              <p key={index}>{issue}</p>
            ))}
            <Button size="small" onClick={onJSON}>
              查看 JSON
            </Button>
          </details>
        )}
        {layout.status && (
          <span className="ontology-layout-status" role="status">
            {layout.status}
          </span>
        )}
      </div>
    </div>
  );
}
