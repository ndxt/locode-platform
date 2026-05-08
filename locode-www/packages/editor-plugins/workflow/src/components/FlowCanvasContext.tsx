import React, { createContext, useContext } from 'react';

export interface FlowEdgeAddNodePayload {
  edgeId: string;
  sourceNodeId: string;
  targetNodeId: string;
  position: { x: number; y: number };
}

export interface FlowCanvasCallbacks {
  onAddNodeFromEdge?: ((payload: FlowEdgeAddNodePayload) => void) | undefined;
  onSelectEdge?: ((edgeId: string) => void) | undefined;
}

const FlowCanvasContext = createContext<FlowCanvasCallbacks>({});

export function FlowCanvasProvider({
  value,
  children,
}: {
  value: FlowCanvasCallbacks;
  children: React.ReactNode;
}) {
  return <FlowCanvasContext.Provider value={value}>{children}</FlowCanvasContext.Provider>;
}

export function useFlowCanvasCallbacks(): FlowCanvasCallbacks {
  return useContext(FlowCanvasContext);
}
