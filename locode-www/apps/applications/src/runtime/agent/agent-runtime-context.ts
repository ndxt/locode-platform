import { createContext, useContext } from 'react';

export interface AgentRuntimeContextValue {
  fetcher: typeof fetch;
  basePath?: string | undefined;
  applicationId?: string | undefined;
}

export const AgentRuntimeContext = createContext<AgentRuntimeContextValue>({
  fetcher: (...args) => globalThis.fetch(...args),
});

export function useAgentRuntimeContext(): AgentRuntimeContextValue {
  return useContext(AgentRuntimeContext);
}
