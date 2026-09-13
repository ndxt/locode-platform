import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  Handle,
  Position,
  MarkerType,
  applyNodeChanges,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { CanvasToolRail, CanvasZoomHud } from '@shenbi/editor-ui/canvas-controls';
import { label, modelGraph, objectSemantics, record, rows, type ModelEntry } from './model-graph';
import { ActionDetails, ModelEvidence, PolicyDetails } from './SemanticDetails';
import { LifecycleGraph } from './LifecycleGraph';
import { SemanticGraph } from './SemanticGraph';
import type { PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { addModelLink } from './model-link';
import { selectedDefinitions, deleteDefinitions, pasteDefinitions } from './model-selection';
import './ontology.css';

type ObjectNode = Node<
  { object: ModelEntry; actions: number; states: number; policies: number },
  'businessObject'
>;
function ObjectCard({ data, selected }: NodeProps<ObjectNode>) {
  const keys =
    record(data.object.key) && Array.isArray(data.object.key.properties)
      ? data.object.key.properties
      : [];
  return (
    <div
      style={{
        width: 270,
        border: `2px solid ${selected ? '#3b82f6' : 'var(--border-color, #94a3b8)'}`,
        borderRadius: 8,
        background: 'var(--node-bg, #fff)',
        color: 'var(--text-primary, #1e293b)',
        overflow: 'hidden',
      }}
    >
      <Handle type="target" position={Position.Left} />
      <div style={{ padding: '10px 12px', background: 'var(--bg-panel, #eff6ff)' }}>
        <strong>{label(data.object.displayName) || label(data.object.id) || '未命名对象'}</strong>
        <div style={{ fontSize: 11, opacity: 0.65 }}>{label(data.object.id)}</div>
      </div>
      <div style={{ padding: '6px 12px', fontSize: 12 }}>
        {rows(data.object.properties).map((property, index) => (
          <div
            key={index}
            style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '3px 0' }}
          >
            <span>
              {keys.includes(property.id) ? '◆ ' : ''}
              {label(property.displayName) || label(property.id)}
              {property.required === true ? ' *' : ''}
            </span>
            <span style={{ opacity: 0.7 }}>
              {label(property.type)}
              {typeof property.scale === 'number' ? `(${property.scale})` : ''}{' '}
              {label(property.unit)}
            </span>
          </div>
        ))}
        {!rows(data.object.properties).length && <p>尚未定义属性</p>}
      </div>
      <div
        style={{
          padding: '8px 12px',
          borderTop: '1px solid var(--border-ide, #cbd5e1)',
          fontSize: 11,
        }}
      >
        动作 {data.actions} · 状态模型 {data.states} · 权限策略 {data.policies}
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
const nodeTypes = { businessObject: ObjectCard };
const constraintNames: Record<string, string> = {
  gt: '大于',
  gte: '大于或等于',
  lt: '小于',
  lte: '小于或等于',
  eq: '等于',
  neq: '不等于',
  in: '允许值',
  pattern: '格式匹配',
  length: '长度',
};

export function ModelGraph({
  value,
  onChange,
  readOnly,
  reveal,
  onEdit,
  persistence,
  layoutKey,
}: {
  value: object;
  onChange: (value: object) => void;
  readOnly: boolean;
  reveal?: { target: string; requestId: number } | undefined;
  onEdit: (target?: string) => void;
  persistence?: PluginPersistenceService | undefined;
  layoutKey?: string | undefined;
}) {
  const model = record(value) ? value : {};
  const graph = useMemo(() => modelGraph(model), [value]);
  const [selected, setSelected] = useState<string>();
  const [query, setQuery] = useState('');
  const [layer, setLayer] = useState<'objects' | 'actions' | 'policies'>('objects');
  const [newLink, setNewLink] = useState<ModelEntry>();
  const [linkError, setLinkError] = useState('');
  const [pasteSource, setPasteSource] = useState<string>();
  const [selectionError, setSelectionError] = useState('');
  const [mode, setMode] = useState<'select' | 'pan'>('select');
  const [flow, setFlow] = useState<ReactFlowInstance<ObjectNode>>();
  const [scale, setScale] = useState(1);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const layoutTouched = useRef(false);
  const [layoutStatus, setLayoutStatus] = useState('');
  const [savingLayout, setSavingLayout] = useState(false);
  const initial = useMemo(
    () =>
      graph.objects.map((object, index): ObjectNode => {
        const semantics = objectSemantics(model, label(object.id));
        return {
          id: `objects:${index}`,
          type: 'businessObject',
          position: {
            x: (index % 3) * 380,
            y: graph.objects
              .slice(0, index - (index % 3))
              .reduce(
                (height, _, i) =>
                  i % 3
                    ? height
                    : height +
                      Math.max(
                        ...graph.objects
                          .slice(i, i + 3)
                          .map((entry) => 160 + rows(entry.properties).length * 26),
                      ),
                0,
              ),
          },
          data: {
            object,
            actions: semantics.actions.length,
            states: semantics.lifecycles.length,
            policies: semantics.policies.length,
          },
        };
      }),
    [graph],
  );
  const [nodes, setNodes] = useState<ObjectNode[]>(initial);
  const pointerSelection = useRef<string[]>([]);
  useEffect(() => {
    let active = true;
    layoutTouched.current = false;
    if (!persistence || !layoutKey) return;
    void persistence
      .getJSON<unknown>('ontology-layout', layoutKey)
      .then((saved) => {
        if (!active || layoutTouched.current || !record(saved)) return;
        setNodes((current) =>
          current.map((node) => {
            const id = label(node.data.object.id);
            const position = saved[id];
            if (
              !id ||
              current.filter((item) => item.data.object.id === id).length !== 1 ||
              !record(position) ||
              typeof position.x !== 'number' ||
              typeof position.y !== 'number' ||
              !Number.isFinite(position.x) ||
              !Number.isFinite(position.y)
            )
              return node;
            return { ...node, position: { x: position.x, y: position.y } };
          }),
        );
        setLayoutStatus('已恢复本机布局');
      })
      .catch(() => {
        if (active) setLayoutStatus('布局读取失败，可继续使用默认布局');
      });
    return () => {
      active = false;
    };
  }, [persistence, layoutKey]);
  const saveLayout = async () => {
    if (!persistence || !layoutKey || savingLayout) return;
    setSavingLayout(true);
    try {
      const entries = nodes
        .filter(
          (node) =>
            label(node.data.object.id) &&
            nodes.filter((item) => item.data.object.id === node.data.object.id).length === 1,
        )
        .map((node) => [label(node.data.object.id), node.position]);
      await persistence.setJSON('ontology-layout', layoutKey, Object.fromEntries(entries));
      setLayoutStatus('本机布局已保存，不改变模型正文');
    } catch {
      setLayoutStatus('布局保存失败，请重试');
    } finally {
      setSavingLayout(false);
    }
  };
  useEffect(() => {
    if (layoutStatus === '已恢复本机布局') void flow?.fitView({ padding: 0.25, maxZoom: 1 });
  }, [layoutStatus, flow]);
  useEffect(() => {
    setNodes((previous) =>
      initial.map((node) => ({
        ...node,
        selected:
          previous.find((old) => old.data.object.id === node.data.object.id && old.id === node.id)
            ?.selected ?? false,
        position:
          previous.find((old) => old.id === node.id && old.data.object.id === node.data.object.id)
            ?.position ?? node.position,
      })),
    );
  }, [initial]);
  useEffect(() => {
    if (!reveal) return;
    setLayer('objects');
    const target = reveal.target.split(':').slice(0, 2).join(':');
    setSelected(target);
    setNodes((current) => current.map((node) => ({ ...node, selected: node.id === target })));
    const edge = graph.edges.find((item) => item.id === target);
    void flow?.fitView({
      nodes: edge ? [{ id: edge.source }, { id: edge.target }] : [{ id: target }],
      padding: 0.3,
      maxZoom: 1,
    });
  }, [reveal, flow]);
  const objectIndex = selected?.startsWith('objects:') ? Number(selected.split(':')[1]) : -1;
  const object = graph.objects[objectIndex];
  const linkIndex = selected?.startsWith('links:') ? Number(selected.split(':')[1]) : -1;
  const link = rows(model.links)[linkIndex];
  const item = object ?? link;
  const semantics = object ? objectSemantics(model, label(object.id)) : undefined;
  const matches = graph.objects
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) =>
      [
        entry.id,
        entry.displayName,
        ...rows(entry.properties).flatMap((property) => [property.id, property.displayName]),
      ].some((text) => label(text).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())),
    );
  const fit = () => {
    void flow?.fitView({ padding: 0.2, maxZoom: 1 });
  };
  const focus = () => {
    if (selected || nodes.some((node) => node.selected))
      void flow?.fitView({
        nodes: nodes.some((node) => node.selected)
          ? nodes.filter((node) => node.selected).map((node) => ({ id: node.id }))
          : (() => {
              const edge = graph.edges.find((item) => item.id === selected);
              return edge ? [{ id: edge.source }, { id: edge.target }] : [];
            })(),
        padding: 0.3,
        maxZoom: 1,
      });
  };
  const patch = (field: string, next: string) => {
    if (!item || readOnly || graph.issues.length) return;
    const collection = object ? 'objects' : 'links';
    const index = object ? objectIndex : linkIndex;
    onChange({
      ...model,
      [collection]: rows(model[collection]).map((entry, i) =>
        i === index ? { ...entry, [field]: next } : entry,
      ),
    });
  };
  const selectedTargets = nodes.filter((node) => node.selected).map((node) => node.id);
  if (selected?.startsWith('links:')) selectedTargets.push(selected);
  const removeSelection = () => {
    if (readOnly || !selectedTargets.length) return;
    try {
      onChange(deleteDefinitions(model, selectedTargets));
      setSelected(undefined);
      setSelectionError('');
    } catch (error) {
      setSelectionError(error instanceof Error ? error.message : '删除失败');
    }
  };
  const copySelection = async () => {
    if (!selectedTargets.length) return;
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(selectedDefinitions(model, selectedTargets), null, 2),
      );
      setSelectionError('');
    } catch {
      setSelectionError('复制失败，请在 JSON 视图使用系统复制');
    }
  };
  const beginPaste = async () => {
    if (readOnly) return;
    try {
      setPasteSource(await navigator.clipboard.readText());
      setSelectionError('');
    } catch {
      setPasteSource('');
      setSelectionError('请在下方粘贴定义片段');
    }
  };
  if (
    !Array.isArray(model.objects) ||
    !model.objects.every(record) ||
    (model.links !== undefined && (!Array.isArray(model.links) || !model.links.every(record)))
  )
    return <p role="alert">对象或关系集合格式不正确，请通过 JSON 修正；原文已保留。</p>;
  if (layer !== 'objects')
    return (
      <div className="ontology-model flex flex-col flex-1 min-h-0">
        <label>
          语义图层
          <select
            className="border"
            value={layer}
            onChange={(event) => setLayer(event.target.value as typeof layer)}
          >
            <option value="objects">对象与关系</option>
            <option value="actions">业务动作</option>
            <option value="policies">权限关联</option>
          </select>
        </label>
        <div className="relative flex-1 min-h-0" style={{ minHeight: 390 }}>
          <SemanticGraph
            key={layer}
            model={model}
            layer={layer}
            readOnly={readOnly}
            onChange={onChange}
            focusObject={object ? label(object.id) : undefined}
          />
        </div>
      </div>
    );
  return (
    <div className="ontology-model flex flex-1 min-h-0" style={{ minHeight: 390 }}>
      <div
        className="relative flex-1 min-w-0"
        aria-label="业务对象逻辑画布"
        onPointerDownCapture={() => {
          pointerSelection.current = nodes.filter((node) => node.selected).map((node) => node.id);
        }}
        tabIndex={0}
        onKeyDown={(event) => {
          if (
            (event.target as HTMLElement).closest(
              'input, textarea, select, [contenteditable="true"]',
            ) ||
            event.altKey
          )
            return;
          if (event.ctrlKey || event.metaKey) {
            if (event.key.toLowerCase() === 'c' || event.key.toLowerCase() === 'v') {
              event.preventDefault();
              event.stopPropagation();
              if (event.key.toLowerCase() === 'c') void copySelection();
              else void beginPaste();
            }
            return;
          }
          if (event.key === 'Escape') {
            setNewLink(undefined);
            setPasteSource(undefined);
            setSelectionError('');
            setSelected(undefined);
            setNodes((current) => current.map((node) => ({ ...node, selected: false })));
          } else if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault();
            event.stopPropagation();
            removeSelection();
          } else if (event.key.toLowerCase() === 'v') {
            event.preventDefault();
            setMode('select');
          } else if (event.key.toLowerCase() === 'h') {
            event.preventDefault();
            setMode('pan');
          } else if (event.shiftKey && event.code === 'Digit1') {
            event.preventDefault();
            fit();
          } else if (event.shiftKey && event.code === 'Digit2') {
            event.preventDefault();
            fit();
          } else if (event.shiftKey && event.code === 'Digit3') {
            event.preventDefault();
            focus();
          }
        }}
      >
        <ReactFlow<ObjectNode>
          nodes={nodes}
          edges={graph.edges.map((edge) => ({
            ...edge,
            selected: edge.id === selected,
            markerEnd: { type: MarkerType.ArrowClosed },
          }))}
          nodeTypes={nodeTypes}
          onInit={setFlow}
          onNodesChange={(changes) => {
            if (changes.some((change) => change.type === 'position' && change.position))
              layoutTouched.current = true;
            setNodes((current) => applyNodeChanges(changes, current));
          }}
          onNodeClick={(event, node) => {
            const ids = event.shiftKey ? new Set(pointerSelection.current) : new Set<string>();
            if (event.shiftKey && ids.has(node.id)) ids.delete(node.id);
            else ids.add(node.id);
            setNodes((current) => current.map((item) => ({ ...item, selected: ids.has(item.id) })));
            setSelected(ids.has(node.id) ? node.id : undefined);
          }}
          onEdgeClick={(_, edge) => {
            setSelected(edge.id);
            setNodes((current) => current.map((node) => ({ ...node, selected: false })));
          }}
          onPaneClick={() => {
            setSelected(undefined);
            setNodes((current) => current.map((node) => ({ ...node, selected: false })));
          }}
          multiSelectionKeyCode="Shift"
          selectionKeyCode={null}
          onMove={(_, viewport) => setScale(viewport.zoom)}
          nodesDraggable={mode === 'select'}
          nodesConnectable={!readOnly && mode === 'select'}
          onConnect={(connection) => {
            if (readOnly) return;
            setLinkError('');
            setNewLink({
              id: '',
              displayName: '',
              from: graph.objects[Number(connection.source.split(':')[1])]?.id,
              to: graph.objects[Number(connection.target.split(':')[1])]?.id,
              cardinality: '',
            });
          }}
          deleteKeyCode={null}
          panOnDrag={mode === 'pan' ? true : [1, 2]}
          selectionOnDrag={mode === 'select'}
          fitView
          fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
          minZoom={0.15}
          maxZoom={2}
        >
          <Background />
        </ReactFlow>
        <CanvasToolRail
          activeTool={mode}
          spacePanActive={false}
          focusSelectionDisabled={!selected && !nodes.some((node) => node.selected)}
          onSelectTool={() => setMode('select')}
          onPanTool={() => setMode('pan')}
          onFit={fit}
          onCenter={fit}
          onFocusSelection={focus}
        />
        <CanvasZoomHud
          scale={scale}
          menuOpen={menuOpen}
          menuRef={menuRef}
          onZoomOut={() => {
            void flow?.zoomOut();
          }}
          onZoomIn={() => {
            void flow?.zoomIn();
          }}
          onToggleMenu={() => setMenuOpen(!menuOpen)}
          onSelectScale={(next) => {
            void flow?.zoomTo(next);
            setMenuOpen(false);
          }}
          onFit={fit}
          showMinimap={false}
        />
        {!graph.objects.length && (
          <div className="absolute top-8 left-16 bg-white border rounded p-4">
            <p>尚无业务对象。从需求开始定义对象及其关联。</p>
            <button onClick={() => onEdit()}>维护对象与关系</button>
          </div>
        )}
      </div>
      <aside
        className="border-l p-3 overflow-auto space-y-3"
        style={{ width: 320 }}
        aria-label="业务语义详情"
      >
        <strong>{item ? label(item.displayName) || label(item.id) : '业务模型'}</strong>
        <div>
          <button
            disabled={!selectedTargets.length}
            onClick={() => {
              void copySelection();
            }}
          >
            复制选中定义
          </button>
          <button
            disabled={readOnly}
            onClick={() => {
              void beginPaste();
            }}
          >
            粘贴定义
          </button>
          <button disabled={readOnly || !selectedTargets.length} onClick={removeSelection}>
            删除选中定义
          </button>
        </div>
        {selectionError && <p role="alert">{selectionError}</p>}
        {pasteSource !== undefined && (
          <section aria-label="核对粘贴定义">
            <p>填写新的语义 ID 并核对属性、来源与关系端点；粘贴不会复制业务批准。</p>
            <textarea
              aria-label="待粘贴定义"
              className="border w-full"
              rows={10}
              value={pasteSource}
              onChange={(event) => setPasteSource(event.target.value)}
            />
            <button
              disabled={readOnly}
              onClick={() => {
                if (readOnly) return;
                try {
                  onChange(pasteDefinitions(model, pasteSource));
                  setPasteSource(undefined);
                  setSelectionError('');
                } catch (error) {
                  setSelectionError(error instanceof Error ? error.message : '粘贴失败');
                }
              }}
            >
              确认粘贴
            </button>
            <button onClick={() => setPasteSource(undefined)}>取消粘贴</button>
          </section>
        )}
        {newLink && (
          <section role="dialog" aria-label="确认业务关系" className="border rounded p-2">
            <p>
              {label(newLink.from)} → {label(newLink.to)}。确认业务含义后创建。
            </p>
            <label>
              关系 ID
              <input
                value={label(newLink.id)}
                onChange={(event) => setNewLink({ ...newLink, id: event.target.value })}
              />
            </label>
            <label>
              关系业务名称
              <input
                value={label(newLink.displayName)}
                onChange={(event) => setNewLink({ ...newLink, displayName: event.target.value })}
              />
            </label>
            <label>
              关系基数
              <select
                value={label(newLink.cardinality)}
                onChange={(event) => setNewLink({ ...newLink, cardinality: event.target.value })}
              >
                <option value="">请选择</option>
                <option value="one-to-one">一对一</option>
                <option value="one-to-many">一对多</option>
                <option value="many-to-one">多对一</option>
                <option value="many-to-many">多对多</option>
              </select>
            </label>
            {linkError && <p role="alert">{linkError}</p>}
            <button
              disabled={readOnly}
              onClick={() => {
                if (readOnly) return;
                try {
                  onChange(addModelLink(model, newLink));
                  setNewLink(undefined);
                } catch (error) {
                  setLinkError(error instanceof Error ? error.message : '关系创建失败');
                }
              }}
            >
              创建关系
            </button>
            <button onClick={() => setNewLink(undefined)}>取消连线</button>
          </section>
        )}
        {persistence && layoutKey && (
          <button
            disabled={savingLayout}
            onClick={() => {
              void saveLayout();
            }}
          >
            保存本机布局
          </button>
        )}
        {layoutStatus && <p role="status">{layoutStatus}</p>}
        <label className="block">
          语义图层
          <select
            className="w-full border"
            value={layer}
            onChange={(event) => setLayer(event.target.value as typeof layer)}
          >
            <option value="objects">对象与关系</option>
            <option value="actions">业务动作</option>
            <option value="policies">权限关联</option>
          </select>
        </label>
        <label className="block">
          查找对象或属性
          <input
            className="border rounded w-full p-1"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {query.trim() && (
          <div aria-label="对象搜索结果">
            {matches.map(({ entry, index }) => (
              <button
                className="block"
                key={index}
                onClick={() => {
                  setSelected(`objects:${index}`);
                  setNodes((current) =>
                    current.map((node) => ({ ...node, selected: node.id === `objects:${index}` })),
                  );
                  void flow?.fitView({
                    nodes: [{ id: `objects:${index}` }],
                    padding: 0.3,
                    maxZoom: 1,
                  });
                }}
              >
                定位：{label(entry.displayName) || label(entry.id)}
              </button>
            ))}
            {!matches.length && <p role="status">没有匹配的对象或属性</p>}
            <p className="text-xs">仅搜索当前模型的对象及属性，不改变正文。</p>
          </div>
        )}
        <p className="text-xs">
          选择对象或关系查看业务含义。◆ 主键，* 必填。布局拖拽仅用于当前视图，不改变业务规则。
        </p>
        {graph.issues.map((issue, index) => (
          <p role="alert" key={index}>
            {issue}
          </p>
        ))}
        {item && (
          <>
            <label className="block">
              名称
              <input
                className="border rounded w-full p-1"
                value={label(item.displayName)}
                readOnly={readOnly}
                onChange={(event) => patch('displayName', event.target.value)}
              />
            </label>
            <label className="block">
              业务说明
              <textarea
                className="border rounded w-full p-1"
                value={label(item.description)}
                readOnly={readOnly}
                onChange={(event) => patch('description', event.target.value)}
              />
            </label>
            {link && (
              <p>
                {label(link.from)} → {label(link.to)} · {label(link.cardinality) || '基数待确认'}
              </p>
            )}
            <button onClick={() => onEdit(selected)}>维护属性与关系</button>
            <ModelEvidence
              model={model}
              collection={object ? 'objects' : 'links'}
              id={label(item.id)}
            />
          </>
        )}
        {semantics && (
          <>
            <section aria-label="关联对象">
              <h3>关联对象</h3>
              {graph.edges
                .filter((edge) => edge.source === selected || edge.target === selected)
                .map((edge) => {
                  const target = edge.source === selected ? edge.target : edge.source;
                  const neighbor = graph.objects[Number(target.split(':')[1])];
                  return (
                    <button
                      className="block"
                      key={edge.id}
                      onClick={() => {
                        setSelected(target);
                        setNodes((current) =>
                          current.map((node) => ({ ...node, selected: node.id === target })),
                        );
                        void flow?.fitView({
                          nodes: [{ id: edge.source }, { id: edge.target }],
                          padding: 0.3,
                          maxZoom: 1,
                        });
                      }}
                    >
                      {edge.label} → {label(neighbor?.displayName) || label(neighbor?.id)}
                    </button>
                  );
                })}
            </section>
            <section aria-label="属性业务规则">
              <h3>属性与约束</h3>
              {rows(object?.properties).map((property, index) => (
                <details key={index}>
                  <summary>{label(property.displayName) || label(property.id)}</summary>
                  <p>{label(property.description)}</p>
                  <p>
                    {label(property.type)} · {property.required === true ? '必填' : '未声明必填'} ·
                    单位 {label(property.unit) || '未声明'}
                    {typeof property.scale === 'number' ? ` · 小数位 ${property.scale}` : ''}
                  </p>
                  {rows(property.constraints).map((constraint, i) => (
                    <p key={i}>
                      {constraintNames[label(constraint.rule)] || label(constraint.rule)}：
                      {JSON.stringify(constraint.value) ?? label(constraint.expression)}{' '}
                      {label(constraint.message)}
                    </p>
                  ))}
                  <ModelEvidence
                    model={model}
                    collection="properties"
                    id={`${label(object?.id)}.${label(property.id)}`}
                  />
                  <button onClick={() => onEdit(`${selected}:properties:${index}`)}>
                    维护此属性
                  </button>
                </details>
              ))}
            </section>
            <section>
              <h3>业务动作</h3>
              {!semantics.actions.length && <p>尚未定义正式动作</p>}
              {semantics.actions.map((action, i) => (
                <ActionDetails key={i} model={model} action={action} />
              ))}
            </section>
            <section>
              <h3>状态与业务流转</h3>
              {!semantics.lifecycles.length && <p>尚未定义状态转换</p>}
              {semantics.lifecycles.map((lifecycle, i) => (
                <LifecycleGraph key={i} model={model} lifecycle={lifecycle} />
              ))}
            </section>
            <section>
              <h3>角色与权限</h3>
              {!semantics.policies.length && <p>尚未配置权限策略，不代表允许访问</p>}
              {semantics.policies.map((policy, i) => (
                <PolicyDetails key={i} policy={policy} />
              ))}
              <p className="text-xs">模型权限用于需求确认；实际执行仍须平台授权。</p>
            </section>
            {!!semantics.intents.length && (
              <section>
                <h3>候选动作（未确认为正式动作）</h3>
                {semantics.intents.map((intent, i) => (
                  <p key={i}>
                    {label(intent.id)}：{label(intent.note)}
                  </p>
                ))}
              </section>
            )}
          </>
        )}
        <section>
          <h3>待澄清问题</h3>
          {Array.isArray(model['x-open-questions']) && model['x-open-questions'].length ? (
            model['x-open-questions'].map((question, i) => (
              <p key={i}>
                {typeof question === 'string'
                  ? question
                  : record(question)
                    ? label(question.question) || label(question.description) || label(question.id)
                    : '未识别的问题格式，请核对 JSON'}
              </p>
            ))
          ) : (
            <p>未记录待澄清问题；不代表业务已经确认。</p>
          )}
        </section>
      </aside>
    </div>
  );
}
