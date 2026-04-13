import { useSyncExternalStore } from 'react';
import type { AgentTraceBreakpointPolicy } from '@shenbi/ai-contracts';

export interface AgentTraceClientState {
  currentSessionId?: string;
  selectedSessionId?: string;
  selectionPinnedByUser: boolean;
  runState: 'idle' | 'running' | 'paused';
  breakpointPolicy: AgentTraceBreakpointPolicy;
}

const listeners = new Set<() => void>();

let state: AgentTraceClientState = {
  selectionPinnedByUser: false,
  runState: 'idle',
  breakpointPolicy: 'none',
};

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getAgentTraceClientState(): AgentTraceClientState {
  return state;
}

export function resetAgentTraceClientState(): AgentTraceClientState {
  state = {
    selectionPinnedByUser: false,
    runState: 'idle',
    breakpointPolicy: 'none',
  };
  emit();
  return state;
}

export function setAgentTraceClientState(
  patch: Partial<AgentTraceClientState>,
): AgentTraceClientState {
  state = {
    ...state,
    ...patch,
  };
  emit();
  return state;
}

export function subscribeAgentTraceClientState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAgentTraceClientState(): AgentTraceClientState {
  return useSyncExternalStore(subscribeAgentTraceClientState, getAgentTraceClientState);
}
