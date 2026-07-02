import { createContext, useContext } from 'react';

export interface AgentRuntimeContextValue {
  fetcher: typeof fetch;
  applicationId?: string | undefined;
}

export const AgentRuntimeContext = createContext<AgentRuntimeContextValue>({
  fetcher: (...args) => fetch(...args),
});

export function useAgentRuntimeContext(): AgentRuntimeContextValue {
  return useContext(AgentRuntimeContext);
}
