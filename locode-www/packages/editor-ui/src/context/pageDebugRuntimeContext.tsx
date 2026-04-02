import React from 'react';

export interface PageDebugRuntimeContextValue {
  debugActive: boolean;
  debugRunEpoch: number;
}

const DEFAULT_PAGE_DEBUG_RUNTIME_CONTEXT: PageDebugRuntimeContextValue = {
  debugActive: false,
  debugRunEpoch: 0,
};

const PageDebugRuntimeContext = React.createContext<PageDebugRuntimeContextValue>(
  DEFAULT_PAGE_DEBUG_RUNTIME_CONTEXT,
);

export function PageDebugRuntimeProvider({
  value,
  children,
}: {
  value: PageDebugRuntimeContextValue;
  children: React.ReactNode;
}) {
  return (
    <PageDebugRuntimeContext.Provider value={value}>{children}</PageDebugRuntimeContext.Provider>
  );
}

export function usePageDebugRuntimeContext(): PageDebugRuntimeContextValue {
  return React.useContext(PageDebugRuntimeContext);
}
