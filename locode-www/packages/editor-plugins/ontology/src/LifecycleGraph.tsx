import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText } from './i18n';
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
  const locale = useCurrentLocale();
  const graph = useMemo(() => lifecycleGraph(model, lifecycle), [model, lifecycle, locale]);
  const [selected, setSelected] = useState<string>();
  const edge = graph.edges.find((item) => item.id === selected);
  return (
    <section aria-label={ontologyText('lifecycle.graphAria', { id: label(lifecycle.id) })}>
      <h4>
        {label(lifecycle.id)} {ontologyText('lifecycleGraph.LifecycleGraph.stateProperty')}
        {label(lifecycle.stateProperty)}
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
      <p>
        {ontologyText('lifecycleGraph.LifecycleGraph.selectATransitionToViewActionConditionsA')}
      </p>
      <label>
        {ontologyText('lifecycleGraph.LifecycleGraph.stateTransitions')}
        <select
          className="border rounded w-full"
          value={selected ?? ''}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">
            {ontologyText('lifecycleGraph.LifecycleGraph.selectATransition')}
          </option>
          {graph.edges.map((item) => (
            <option key={item.id} value={item.id}>
              {terms(item.data.transition.from)} → {label(item.data.transition.to)} · {item.label}
            </option>
          ))}
        </select>
      </label>
      {edge && (
        <>
          <p>
            {ontologyText('lifecycleGraph.LifecycleGraph.transitionRoles')}
            {terms(edge.data.transition.roles) ||
              ontologyText(
                'lifecycleGraph.LifecycleGraph.notDeclaredReviewTheActionPolicyAndPlatform',
              )}
          </p>
          {edge.data.action ? (
            <ActionDetails model={model} action={edge.data.action} />
          ) : (
            <p role="alert">
              {ontologyText(
                'lifecycleGraph.LifecycleGraph.theActionReferenceIsMissingAmbiguousOrBelongs',
              )}
            </p>
          )}
        </>
      )}
    </section>
  );
}
