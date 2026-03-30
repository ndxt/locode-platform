import { create } from 'zustand';
import type { GatewayExecutionResult } from '@shenbi/engine';

export interface ExecutionState {
  isRunning: boolean;
  lastResult: GatewayExecutionResult | null;
  showOutput: boolean;
  
  // Request mechanism
  openTestPanelId: number;
  directExecuteId: number;
  lastRequestParams: { query: string; body: string };
  focusedNodeId: string | null;
  runTargetNodeId: string | null;
  
  // Actions
  requestOpenTestPanel: () => void;
  requestDirectExecute: () => void;
  requestRunToNode: (nodeId: string) => void;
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
  openTestPanelId: 0,
  directExecuteId: 0,
  lastRequestParams: { query: '{}', body: '{}' },
  focusedNodeId: null,
  runTargetNodeId: null,

  requestOpenTestPanel: () => set((state) => ({ openTestPanelId: state.openTestPanelId + 1, runTargetNodeId: null })),
  requestDirectExecute: () => set((state) => ({ directExecuteId: state.directExecuteId + 1 })),
  requestRunToNode: (nodeId) => set((state) => ({ openTestPanelId: state.openTestPanelId + 1, runTargetNodeId: nodeId })),
  setFocusedNodeId: (id) => set({ focusedNodeId: id }),
  setLastRequestParams: (params) => set({ lastRequestParams: params }),
  startExecution: () => set({ isRunning: true, showOutput: true }),
  setExecutionResult: (result) => set({ 
    lastResult: result, 
    isRunning: false,
    showOutput: true 
  }),
  clearResult: () => set({ lastResult: null, isRunning: false, focusedNodeId: null, runTargetNodeId: null }),
  toggleOutput: (show) => set((state) => ({ 
    showOutput: show !== undefined ? show : !state.showOutput 
  })),
}));
