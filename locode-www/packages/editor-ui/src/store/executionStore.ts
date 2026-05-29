import { create } from 'zustand';
import type { GatewayExecutionResult } from '@shenbi/engine';
import type { ContextValueSchema } from '@shenbi/schema';

export interface GatewayDebugTarget {
  fileId?: string | undefined;
  fileName?: string | undefined;
  taskType?: string | undefined;
  method?: string | undefined;
  path?: string | undefined;
  requestBodyType?: string | undefined;
  paramsSchema?: Record<string, ContextValueSchema> | undefined;
  canRun?: boolean | undefined;
  unsupportedReason?: string | undefined;
}

export interface GatewayDebugDraft {
  query: string;
  body: string;
  bodyMode: 'json' | 'formData';
  formData: string;
  headers: string;
  cookies: string;
  urlParams: string;
  fileName: string;
  message: string;
  moduleParams: string;
  timerParams: string;
}

export interface GatewayResponseSchemaApplyRequest {
  id: number;
  fileId?: string | undefined;
  schema: ContextValueSchema;
}

export const DEFAULT_GATEWAY_DEBUG_DRAFT: GatewayDebugDraft = {
  query: '{}',
  body: '{}',
  bodyMode: 'json',
  formData: '{}',
  headers: '{}',
  cookies: '{}',
  urlParams: '{}',
  fileName: '',
  message: '{}',
  moduleParams: '{}',
  timerParams: '{}',
};

export interface ExecutionState {
  isRunning: boolean;
  lastResult: GatewayExecutionResult | null;
  showOutput: boolean;

  // Request mechanism
  openTestPanelId: number;
  directExecuteId: number;
  debugTarget: GatewayDebugTarget | null;
  debugDraft: GatewayDebugDraft;
  lastRequestParams: { query: string; body: string };
  focusedNodeId: string | null;
  runTargetNodeId: string | null;
  responseSchemaApplyRequest: GatewayResponseSchemaApplyRequest | null;

  // Actions
  requestOpenTestPanel: () => void;
  requestDirectExecute: () => void;
  requestRunToNode: (nodeId: string) => void;
  setFocusedNodeId: (id: string | null) => void;
  setDebugTarget: (target: GatewayDebugTarget | null) => void;
  setDebugDraft: (draft: Partial<GatewayDebugDraft>) => void;
  setLastRequestParams: (params: { query: string; body: string }) => void;
  requestApplyResponseSchema: (schema: ContextValueSchema, fileId?: string | undefined) => void;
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
  debugTarget: null,
  debugDraft: DEFAULT_GATEWAY_DEBUG_DRAFT,
  lastRequestParams: { query: '{}', body: '{}' },
  focusedNodeId: null,
  runTargetNodeId: null,
  responseSchemaApplyRequest: null,

  requestOpenTestPanel: () =>
    set((state) => ({ openTestPanelId: state.openTestPanelId + 1, runTargetNodeId: null })),
  requestDirectExecute: () => set((state) => ({ directExecuteId: state.directExecuteId + 1 })),
  requestRunToNode: (nodeId) =>
    set((state) => ({ openTestPanelId: state.openTestPanelId + 1, runTargetNodeId: nodeId })),
  setFocusedNodeId: (id) => set({ focusedNodeId: id }),
  setDebugTarget: (target) => set({ debugTarget: target }),
  setDebugDraft: (draft) =>
    set((state) => {
      const nextDraft = {
        ...state.debugDraft,
        ...draft,
      };
      return {
        debugDraft: nextDraft,
        lastRequestParams: {
          query: nextDraft.query,
          body: nextDraft.bodyMode === 'formData' ? nextDraft.formData : nextDraft.body,
        },
      };
    }),
  setLastRequestParams: (params) =>
    set((state) => ({
      lastRequestParams: params,
      debugDraft: {
        ...state.debugDraft,
        query: params.query,
        body: params.body,
        bodyMode: 'json',
      },
    })),
  requestApplyResponseSchema: (schema, fileId) =>
    set((state) => ({
      responseSchemaApplyRequest: {
        id: (state.responseSchemaApplyRequest?.id ?? 0) + 1,
        ...(fileId ? { fileId } : {}),
        schema,
      },
    })),
  startExecution: () => set({ isRunning: true, showOutput: true }),
  setExecutionResult: (result) =>
    set({
      lastResult: result,
      isRunning: false,
      showOutput: true,
    }),
  clearResult: () =>
    set({ lastResult: null, isRunning: false, focusedNodeId: null, runTargetNodeId: null }),
  toggleOutput: (show) =>
    set((state) => ({
      showOutput: show !== undefined ? show : !state.showOutput,
    })),
}));
