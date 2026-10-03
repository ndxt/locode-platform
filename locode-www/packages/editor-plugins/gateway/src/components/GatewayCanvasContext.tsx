// ---------------------------------------------------------------------------
// GatewayCanvasContext — provides dynamic callbacks to node/edge components
// without making nodeTypes/edgeTypes unstable.
// ---------------------------------------------------------------------------

import React, { useContext } from 'react';
import type { NodeMenuAction } from '../nodes/BaseNode';
import type { TypedEdgeAddNodePayload } from '../edges/TypedEdge';
import type { GatewayAutoLayoutDirection } from './gateway-auto-layout';

export interface GatewayCanvasCallbacks {
  readOnly?: boolean | undefined;
  onAddNode?: (sourceNodeId: string, sourceHandle: string) => void;
  onNodeMenuAction?: (nodeId: string, action: NodeMenuAction) => void;
  onAddNodeFromEdge?: (payload: TypedEdgeAddNodePayload) => void;
  onUpdateConfig?: (
    nodeId: string,
    config: Record<string, unknown>,
    patch?: { label?: string },
  ) => void;
  onRunToNode?: (nodeId: string) => void;
  layoutDirection?: GatewayAutoLayoutDirection;
}

const GatewayCanvasContext = React.createContext<GatewayCanvasCallbacks>({});

export const GatewayCanvasProvider = GatewayCanvasContext.Provider;

export function useGatewayCanvasCallbacks(): GatewayCanvasCallbacks {
  return useContext(GatewayCanvasContext);
}
