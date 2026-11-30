import type { CapabilityStore } from './capability-store';
import { createContext, useContext } from 'react';

import type { ActiveAssistantPage, AssistantPageWorkspace } from './assistant-page-workspace';

export interface AssistantOpenTarget {
  applicationId: string;
  pageId: string;
  params: Record<string, string>;
  definitionDigest: string;
}
export interface AgentRuntimeContextValue {
  pageWorkspace?: AssistantPageWorkspace | undefined;
  openActionPage?:
    | ((target: AssistantOpenTarget) => Promise<{ target: ActiveAssistantPage; created: boolean }>)
    | undefined;
  pageInstanceId?: string | undefined;
  navigate?:
    | ((target: {
        applicationId: string;
        pageId: string;
        params: Record<string, string>;
      }) => void | Promise<void>)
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
