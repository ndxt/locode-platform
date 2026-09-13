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
          position: { x: (index % 3) * 380, y: Math.floor(index / 3) * 430 },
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
    if (selected)
      void flow?.fitView({
        nodes: object
          ? [{ id: selected }]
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
  if (
    !Array.isArray(model.objects) ||
    !model.objects.every(record) ||
    (model.links !== undefined && (!Array.isArray(model.links) || !model.links.every(record)))
  )
    return <p role="alert">对象或关系集合格式不正确，请通过 JSON 修正；原文已保留。</p>;
  if (layer !== 'objects')
    return (
      <div className="flex flex-col flex-1 min-h-0">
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
          />
        </div>
      </div>
    );
  return (
    <div className="flex flex-1 min-h-0" style={{ minHeight: 390 }}>
      <div
        className="relative flex-1 min-w-0"
        aria-label="业务对象逻辑画布"
        tabIndex={0}
        onKeyDown={(event) => {
          if (
            (event.target as HTMLElement).closest(
              'input, textarea, select, [contenteditable="true"]',
            ) ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey
          )
            return;
          if (event.key.toLowerCase() === 'v') {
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
          nodes={nodes.map((node) => ({ ...node, selected: node.id === selected }))}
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
          onNodeClick={(_, node) => setSelected(node.id)}
          onEdgeClick={(_, edge) => setSelected(edge.id)}
          onPaneClick={() => setSelected(undefined)}
          onMove={(_, viewport) => setScale(viewport.zoom)}
          nodesDraggable={mode === 'select'}
          nodesConnectable={false}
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
          focusSelectionDisabled={!selected}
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
