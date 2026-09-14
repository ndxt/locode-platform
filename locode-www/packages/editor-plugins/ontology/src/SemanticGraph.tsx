import React, { useMemo, useRef, useState } from 'react';
import { Background, MarkerType, Position, ReactFlow, type ReactFlowInstance } from '@xyflow/react';
import { CanvasZoomHud } from '@shenbi/editor-ui/canvas-controls';
import { semanticGraph } from './semantic-graph';
import { ActionDetails, ModelEvidence, PolicyDetails } from './SemanticDetails';
import { label, type ModelEntry } from './model-graph';
import { SemanticRuleForm } from './SemanticRuleForm';

export function SemanticGraph({
  model,
  layer,
  readOnly,
  onChange,
  focusObject,
}: {
  model: ModelEntry;
  layer: 'actions' | 'policies';
  readOnly: boolean;
  onChange: (value: object) => void;
  focusObject?: string | undefined;
}) {
  const [localOnly, setLocalOnly] = useState(Boolean(focusObject));
  const graph = useMemo(
    () => semanticGraph(model, layer, localOnly ? focusObject : undefined),
    [model, layer, focusObject, localOnly],
  );
  const [selected, setSelected] = useState(
    () =>
      graph.nodes.find(
        (node) => node.data.collection === 'objects' && node.data.entry.id === focusObject,
      )?.id ?? '',
  );
  const [flow, setFlow] =
    useState<ReactFlowInstance<ReturnType<typeof semanticGraph>['nodes'][number]>>();
  const [scale, setScale] = useState(1);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const node = graph.nodes.find((item) => item.id === selected);
  return (
    <div className="absolute inset-0 flex" style={{ background: 'var(--bg-canvas, #fff)' }}>
      <div
        className="relative flex-1 min-w-0"
        aria-label={layer === 'actions' ? '业务动作图' : '权限关联图'}
      >
        <ReactFlow
          nodes={graph.nodes.map((item) => ({
            ...item,
            sourcePosition: Position.Right,
            targetPosition: Position.Left,
            selected: item.id === selected,
            style: { background: 'var(--node-bg, #fff)', color: 'var(--text-primary, #1e293b)' },
          }))}
          edges={graph.edges.map((item) => ({
            ...item,
            markerEnd: { type: MarkerType.ArrowClosed },
          }))}
          onInit={setFlow}
          onMove={(_, viewport) => setScale(viewport.zoom)}
          nodesDraggable={false}
          nodesConnectable={false}
          deleteKeyCode={null}
          onNodeClick={(_, item) => setSelected(item.id)}
          fitView
          fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
        >
          <Background />
        </ReactFlow>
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
          onToggleMenu={() => setMenuOpen(!menuOpen)}
          onSelectScale={(next) => {
            void flow?.zoomTo(next);
            setMenuOpen(false);
          }}
          onFit={() => {
            void flow?.fitView({ padding: 0.25, maxZoom: 1 });
          }}
          showMinimap={false}
        />
      </div>
      <aside className="w-72 overflow-auto border-l p-3" aria-label="图层业务详情">
        {focusObject && (
          <label>
            <input
              type="checkbox"
              checked={localOnly}
              onChange={(event) => setLocalOnly(event.target.checked)}
            />
            仅看当前对象关联
          </label>
        )}
        <p>
          对象 → {layer === 'actions' ? '业务动作' : '权限策略 → 受约束动作'}
          。连线表示模型定义，不代表平台已经授权。
        </p>
        <label>
          选择图层元素
          <select
            className="w-full border"
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
          >
            <option value="">请选择</option>
            {graph.nodes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.data.label}
              </option>
            ))}
          </select>
        </label>
        {graph.issues.map((issue, index) => (
          <p role="alert" key={index}>
            {issue}
          </p>
        ))}
        {node?.data.collection === 'actions' && (
          <ActionDetails model={model} action={node.data.entry} />
        )}
        {node?.data.collection === 'policies' && <PolicyDetails policy={node.data.entry} />}
        {node?.data.collection === 'objects' && (
          <ModelEvidence model={model} collection="objects" id={label(node.data.entry.id)} />
        )}
        {(node?.data.collection === 'actions' || node?.data.collection === 'policies') && (
          <SemanticRuleForm
            model={model}
            collection={node.data.collection}
            index={Number(node.id.split(':')[1])}
            readOnly={readOnly}
            onChange={onChange}
          />
        )}
      </aside>
    </div>
  );
}
