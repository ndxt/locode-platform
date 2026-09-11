import { enforceDebugBudget, registerDebugBudgetSource } from './debug-data-budget';
import { captureDebugValue } from '@shenbi/engine';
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

export function getGatewayDebugTargetKey(target: GatewayDebugTarget | null | undefined): string {
  if (!target) {
    return '';
  }

  return JSON.stringify({
    fileId: target.fileId ?? '',
    taskType: target.taskType ?? '',
    method: target.method ?? '',
    path: target.path ?? '',
    requestBodyType: target.requestBodyType ?? '',
  });
}

export interface ExecutionState {
  setWorkspaceIdentity: (identity: object) => void;
  resultEstimatedBytes: number;
  resultTruncated: boolean;
  isRunning: boolean;
  lastResult: GatewayExecutionResult | null;
  activeExecutionTargetKey: string;
  lastResultTargetKey: string;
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
  startExecution: (target?: GatewayDebugTarget | null | undefined) => void;
  setExecutionResult: (
    result: GatewayExecutionResult,
    target?: GatewayDebugTarget | null | undefined,
  ) => void;
  clearResult: () => void;
  toggleOutput: (show?: boolean) => void;
}

const draftConfigurations = new WeakMap<object, Map<string, GatewayDebugDraft>>();
let executionWorkspace: object = {};
function workspaceDrafts(): Map<string, GatewayDebugDraft> {
  let drafts = draftConfigurations.get(executionWorkspace);
  if (!drafts) {
    drafts = new Map();
    draftConfigurations.set(executionWorkspace, drafts);
  }
  return drafts;
}

export const useExecutionStore = create<ExecutionState>((set, get) => ({
  setWorkspaceIdentity: (identity) => {
    if (identity === executionWorkspace) return;
    const state = get();
    if (state.debugTarget?.fileId)
      workspaceDrafts().set(state.debugTarget.fileId, state.debugDraft);
    executionWorkspace = identity;
    set({
      debugTarget: null,
      debugDraft: DEFAULT_GATEWAY_DEBUG_DRAFT,
      lastRequestParams: { query: '{}', body: '{}' },
      responseSchemaApplyRequest: null,
    });
    get().clearResult();
  },
  resultEstimatedBytes: 0,
  resultTruncated: false,
  isRunning: false,
  lastResult: null,
  activeExecutionTargetKey: '',
  lastResultTargetKey: '',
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
  setDebugTarget: (target) =>
    set((state) => {
      const nextTargetKey = getGatewayDebugTargetKey(target);
      const currentTargetKey = getGatewayDebugTargetKey(state.debugTarget);
      if (nextTargetKey === currentTargetKey) {
        return { debugTarget: target };
      }

      if (state.debugTarget?.fileId)
        workspaceDrafts().set(state.debugTarget.fileId, state.debugDraft);
      const draft = target?.fileId
        ? (workspaceDrafts().get(target.fileId) ?? DEFAULT_GATEWAY_DEBUG_DRAFT)
        : DEFAULT_GATEWAY_DEBUG_DRAFT;

      return {
        debugTarget: target,
        debugDraft: draft,
        lastRequestParams: {
          query: draft.query,
          body: draft.bodyMode === 'formData' ? draft.formData : draft.body,
        },
        responseSchemaApplyRequest: null,
        isRunning: false,
        lastResult: null,
        activeExecutionTargetKey: '',
        lastResultTargetKey: '',
        focusedNodeId: null,
        runTargetNodeId: null,
      };
    }),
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
  startExecution: (target) =>
    set((state) => ({
      isRunning: true,
      lastResult: null,
      activeExecutionTargetKey: getGatewayDebugTargetKey(target ?? state.debugTarget),
      lastResultTargetKey: '',
      showOutput: true,
    })),
  setExecutionResult: (result, target) =>
    set((state) => {
      const resultTargetKey = getGatewayDebugTargetKey(target ?? state.debugTarget);
      const currentTargetKey = getGatewayDebugTargetKey(state.debugTarget);
      if (resultTargetKey && currentTargetKey && resultTargetKey !== currentTargetKey) {
        return {};
      }

      const captured = captureDebugValue(result);
      return {
        resultEstimatedBytes: captured.estimatedBytes,
        resultTruncated: captured.truncated,
        lastResult: {
          ...captured.value,
          status: result.status,
          duration: result.duration,
          logs: captured.value.logs ?? [],
          ...(captured.truncated ? { debugTruncated: true } : {}),
        },
        isRunning: false,
        activeExecutionTargetKey: '',
        lastResultTargetKey: resultTargetKey,
        showOutput: true,
      };
    }),
  clearResult: () =>
    set({
      lastResult: null,
      resultEstimatedBytes: 0,
      resultTruncated: false,
      isRunning: false,
      activeExecutionTargetKey: '',
      lastResultTargetKey: '',
      focusedNodeId: null,
      runTargetNodeId: null,
    }),
  toggleOutput: (show) =>
    set((state) => ({
      showOutput: show !== undefined ? show : !state.showOutput,
    })),
}));

registerDebugBudgetSource(() => [
  {
    bytes: useExecutionStore.getState().lastResult
      ? useExecutionStore.getState().resultEstimatedBytes
      : 0,
    timestamp: Date.now(),
    remove: () => useExecutionStore.getState().clearResult(),
  },
]);
useExecutionStore.subscribe(enforceDebugBudget);
