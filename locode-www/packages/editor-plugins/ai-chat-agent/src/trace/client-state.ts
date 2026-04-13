import { useSyncExternalStore } from 'react';
import type { AgentTraceBreakpointPolicy } from '@shenbi/ai-contracts';

export interface AgentTraceClientState {
  currentSessionId?: string | undefined;
  selectedSessionId?: string | undefined;
  selectedTurnId?: string | undefined;
  followCurrentSession: boolean;
  followCurrentTurn: boolean;
  selectionPinnedByUser: boolean;
  runState: 'idle' | 'running' | 'paused';
  breakpointPolicy: AgentTraceBreakpointPolicy;
}

const listeners = new Set<() => void>();

let state: AgentTraceClientState = {
  followCurrentSession: true,
  followCurrentTurn: true,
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
    followCurrentSession: true,
    followCurrentTurn: true,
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
  const nextState: AgentTraceClientState = {
    ...state,
    ...patch,
  };
  if (Object.prototype.hasOwnProperty.call(patch, 'selectionPinnedByUser')) {
    if (patch.selectionPinnedByUser) {
      if (!Object.prototype.hasOwnProperty.call(patch, 'followCurrentSession')) {
        nextState.followCurrentSession = false;
      }
      if (!Object.prototype.hasOwnProperty.call(patch, 'followCurrentTurn')) {
        nextState.followCurrentTurn = false;
      }
    } else {
      if (!Object.prototype.hasOwnProperty.call(patch, 'followCurrentSession')) {
        nextState.followCurrentSession = true;
      }
      if (!Object.prototype.hasOwnProperty.call(patch, 'followCurrentTurn')) {
        nextState.followCurrentTurn = true;
      }
    }
  }
  nextState.selectionPinnedByUser = !(nextState.followCurrentSession && nextState.followCurrentTurn);
  state = nextState;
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
