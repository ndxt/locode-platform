import { useCurrentLocale } from '@shenbi/i18n';
import { gatewayText } from '../i18n';
import React, { useMemo, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { gatewayDocumentToGraph } from '../gateway-document';
import type { GatewayDocumentSchema } from '../types';
import { GatewayCanvas } from './GatewayCanvas';

export interface GatewayDefinitionViewProps {
  document: GatewayDocumentSchema;
}

function GatewayDefinitionCanvas({ document }: GatewayDefinitionViewProps) {
  useCurrentLocale();
  const graph = useMemo(() => gatewayDocumentToGraph(document), [document]);
  const [nodes, setNodes] = useState(graph.nodes);
  const [edges, setEdges] = useState(graph.edges);
  const selectedNodes = nodes.filter((node) => node.selected);
  const selectedEdge = edges.find((edge) => edge.selected);
  const selectedValue = selectedNodes.length
    ? document.nodes.filter((node) => selectedNodes.some((selected) => selected.id === node.id))
    : selectedEdge
      ? document.edges.find((edge) => edge.id === selectedEdge.id)
      : (document.meta ?? { id: document.id, name: document.name });

  return (
    <div
      className="gateway-definition-view"
      data-definition-view="gateway"
      tabIndex={0}
      aria-label={gatewayText('definition.readOnlyView')}
      onKeyDown={(event) => {
        event.stopPropagation();
        if ((event.ctrlKey || event.metaKey) && ['s', 'z', 'y'].includes(event.key.toLowerCase())) {
          event.preventDefault();
        }
      }}
      onKeyUp={(event) => event.stopPropagation()}
    >
      <div className="gateway-definition-view__canvas">
        <ReactFlowProvider>
          <GatewayCanvas
            readOnly
            documentId={document.id}
            documentName={document.name}
            nodes={nodes}
            edges={edges}
            onNodesChange={setNodes}
            onEdgesChange={setEdges}
            {...(graph.viewport ? { initialViewport: graph.viewport } : {})}
            documentParams={document.params}
            documentContextSchema={document.contextSchema}
            documentMeta={document.meta}
          />
        </ReactFlowProvider>
      </div>
      <aside
        className="gateway-definition-view__details"
        aria-label={gatewayText('definition.readOnlyProperties')}
      >
        <strong>{gatewayText('definition.properties')}</strong>
        <pre>{JSON.stringify(selectedValue ?? {}, null, 2)}</pre>
      </aside>
    </div>
  );
}

/** Uses the editor's renderer without host state, business execution or persistence. */
export function GatewayDefinitionView({ document }: GatewayDefinitionViewProps) {
  return <GatewayDefinitionCanvas key={JSON.stringify(document)} document={document} />;
}
