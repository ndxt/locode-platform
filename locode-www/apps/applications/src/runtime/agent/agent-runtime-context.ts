import type { CapabilityStore } from './capability-store';
import { createContext, useContext } from 'react';

export interface AgentRuntimeContextValue {
  pageInstanceId?: string | undefined;
  navigate?:
    | ((target: { applicationId: string; pageId: string; params: Record<string, string> }) => void)
    | undefined;
  capabilityStore?: CapabilityStore | undefined;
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
