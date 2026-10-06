import { useCurrentLocale } from '@shenbi/i18n';
import React, { createContext, useContext } from 'react';
import type { FlowCanvasCallbacks } from '../types';

const FlowCanvasContext = createContext<FlowCanvasCallbacks>({});

export function FlowCanvasProvider({
  value,
  children,
}: {
  value: FlowCanvasCallbacks;
  children: React.ReactNode;
}) {
  const locale = useCurrentLocale();
  return <FlowCanvasContext.Provider value={value}>{children}</FlowCanvasContext.Provider>;
}

export function useFlowCanvasCallbacks(): FlowCanvasCallbacks {
  return useContext(FlowCanvasContext);
}
