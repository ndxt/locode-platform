import { create } from 'zustand';
import type { GatewayExecutionResult } from '@shenbi/engine';

export interface ExecutionState {
  isRunning: boolean;
  lastResult: GatewayExecutionResult | null;
  showOutput: boolean;
  
  // Request mechanism
  executionRequestId: number;
  lastRequestParams: { query: string; body: string };
  focusedNodeId: string | null;
  
  // Actions
  requestExecute: () => void;
  setFocusedNodeId: (id: string | null) => void;
  setLastRequestParams: (params: { query: string; body: string }) => void;
  startExecution: () => void;
  setExecutionResult: (result: GatewayExecutionResult) => void;
  clearResult: () => void;
  toggleOutput: (show?: boolean) => void;
}

export const useExecutionStore = create<ExecutionState>((set) => ({
  isRunning: false,
  lastResult: null,
  showOutput: false,
  executionRequestId: 0,
  lastRequestParams: { query: '{}', body: '{}' },
  focusedNodeId: null,

  requestExecute: () => set((state) => ({ executionRequestId: state.executionRequestId + 1 })),
  setFocusedNodeId: (id) => set({ focusedNodeId: id }),
  setLastRequestParams: (params) => set({ lastRequestParams: params }),
  startExecution: () => set({ isRunning: true, showOutput: true }),
  setExecutionResult: (result) => set({ 
    lastResult: result, 
    isRunning: false,
    showOutput: true 
  }),
  clearResult: () => set({ lastResult: null, isRunning: false }),
  toggleOutput: (show) => set((state) => ({ 
    showOutput: show !== undefined ? show : !state.showOutput 
  })),
}));
