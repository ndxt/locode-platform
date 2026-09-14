import React, { useMemo, useState } from 'react';
import { Background, MarkerType, ReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { label, type ModelEntry } from './model-graph';
import { lifecycleGraph } from './lifecycle-graph';
import { ActionDetails, terms } from './SemanticDetails';

export function LifecycleGraph({
  model,
  lifecycle,
  expanded = false,
}: {
  model: ModelEntry;
  lifecycle: ModelEntry;
  expanded?: boolean;
}) {
  const graph = useMemo(() => lifecycleGraph(model, lifecycle), [model, lifecycle]);
  const [selected, setSelected] = useState<string>();
  const edge = graph.edges.find((item) => item.id === selected);
  return (
    <section aria-label={`状态图 ${label(lifecycle.id)}`}>
      <h4>
        {label(lifecycle.id)} · 状态属性 {label(lifecycle.stateProperty)}
      </h4>
      <div style={{ height: expanded ? 480 : 260 }}>
        <ReactFlow
          nodes={graph.nodes.map((node) => ({
            ...node,
            style: {
              background: 'var(--node-bg, #fff)',
              color: 'var(--text-primary, #1e293b)',
              borderColor: 'var(--border-ide, #94a3b8)',
            },
          }))}
          edges={graph.edges.map((item) => ({
            ...item,
            selected: item.id === selected,
            markerEnd: { type: MarkerType.ArrowClosed },
            style: { stroke: 'var(--text-secondary, #64748b)' },
          }))}
          onEdgeClick={(_, item) => setSelected(item.id)}
          nodesDraggable={false}
          nodesConnectable={false}
          deleteKeyCode={null}
          fitView
          fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
        >
          <Background />
        </ReactFlow>
      </div>
      <p>选择转换查看动作条件；无出边不自动认定为业务终态。</p>
      <label>
        状态转换
        <select
          className="border rounded w-full"
          value={selected ?? ''}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">选择转换</option>
          {graph.edges.map((item) => (
            <option key={item.id} value={item.id}>
              {terms(item.data.transition.from)} → {label(item.data.transition.to)} · {item.label}
            </option>
          ))}
        </select>
      </label>
      {edge && (
        <>
          <p>转换角色：{terms(edge.data.transition.roles) || '未声明，须核对动作策略与平台授权'}</p>
          {edge.data.action ? (
            <ActionDetails model={model} action={edge.data.action} />
          ) : (
            <p role="alert">动作引用不存在、不唯一或不属于当前对象，不能推断执行规则。</p>
          )}
        </>
      )}
    </section>
  );
}
