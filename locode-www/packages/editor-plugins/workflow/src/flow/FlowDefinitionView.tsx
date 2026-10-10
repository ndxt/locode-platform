import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React, { useMemo, useState } from 'react';
import type { CanvasToolMode } from '@shenbi/editor-ui';
import { flowDocumentToGraph, normalizeFlowDocument } from '../flow-document';
import { getFlowStageCode, getFlowStageLayoutDirection } from '../flow-stage-layout';
import type { FlowDocumentSchema, FlowSelection } from '../types';
import { FlowCanvas } from './FlowCanvas';
import '../styles/flow.css';

export interface FlowDefinitionViewProps {
  document: FlowDocumentSchema;
}

const ignoreGraphChange = () => {};

function FlowDefinitionCanvas({ document }: FlowDefinitionViewProps) {
  const locale = useCurrentLocale();
  const normalized = useMemo(
    () => normalizeFlowDocument(document, document.id, document.name),
    [document],
  );
  const graph = useMemo(() => flowDocumentToGraph(normalized), [normalized]);
  const [nodes, setNodes] = useState(graph.nodes);
  const [edges, setEdges] = useState(graph.edges);
  const [selection, setSelection] = useState<FlowSelection>({ kind: 'document' });
  const [activeCanvasTool, setActiveCanvasTool] = useState<CanvasToolMode>('pan');
  const selectedValue = useMemo(() => {
    switch (selection.kind) {
      case 'node':
        return (
          document.nodes.find((node) => node.id === selection.id) ??
          document.groups?.find((group) => group.id === selection.id)
        );
      case 'nodes':
        return document.nodes.filter((node) => selection.ids.includes(node.id));
      case 'edge':
        return document.edges.find((edge) => edge.id === selection.id);
      case 'stage':
        return document.stages?.find((stage) => getFlowStageCode(stage) === selection.stageCode);
      default:
        return document.attrs;
    }
  }, [document, selection]);

  return (
    <div
      className="flow-definition-view"
      data-definition-view="flow"
      tabIndex={0}
      aria-label={workflowText(
        'flowDefinitionView.FlowDefinitionCanvas.aria-label.readOnlyWorkflowDefinition',
      )}
      onKeyDown={(event) => {
        // A definition browser can coexist with the working editor. Its keys must
        // never reach the editor's save/history/delete handlers.
        event.stopPropagation();
        if ((event.ctrlKey || event.metaKey) && ['s', 'z', 'y'].includes(event.key.toLowerCase())) {
          event.preventDefault();
        }
      }}
      onKeyUp={(event) => event.stopPropagation()}
    >
      <div className="flow-definition-view__canvas">
        <FlowCanvas
          documentSnapshot={normalized}
          nodes={nodes}
          edges={edges}
          stages={normalized.stages ?? []}
          stageLayoutDirection={getFlowStageLayoutDirection(
            normalized.layout?.direction ??
              normalized.attrs.layoutDirection ??
              normalized.attrs.stageLayoutDirection,
          )}
          fitOnInit
          activeCanvasTool={activeCanvasTool}
          onActiveCanvasToolChange={setActiveCanvasTool}
          readOnly
          selectedElement={selection}
          onSelectElement={setSelection}
          onNodesChange={setNodes}
          onEdgesChange={setEdges}
          onStagesChange={ignoreGraphChange}
          onGraphChange={ignoreGraphChange}
        />
      </div>
      <aside
        className="flow-definition-view__details"
        aria-label={workflowText(
          'flowDefinitionView.FlowDefinitionCanvas.aria-label.readOnlyWorkflowProperties',
        )}
      >
        <strong>
          {workflowText('flowDefinitionView.FlowDefinitionCanvas.readOnlyProperties')}
        </strong>
        <pre>{JSON.stringify(selectedValue ?? {}, null, 2)}</pre>
      </aside>
    </div>
  );
}

/** Pure definition browsing: no editor history, host provider, context loading or execution. */
export function FlowDefinitionView({ document }: FlowDefinitionViewProps) {
  const locale = useCurrentLocale();
  // Remount display-only routing and selection for every new snapshot. A late
  // local routing result can never be shown as part of another historical version.
  return <FlowDefinitionCanvas key={JSON.stringify(document)} document={document} />;
}
