import { useSyncExternalStore } from 'react';
import {
  cloneBusinessProgressRuntimeCase,
  type BusinessProgressRuntimeCase,
} from '@local/claude-code-agent-core/browser';
import type { FSTreeNode } from '@shenbi/editor-core';
import type {
  TestCaseDraft,
  TestCaseStats,
  TestRunResult,
  TestRunStatus,
  TestTargetFile,
} from './types';

export type TestCaseLoadState = 'idle' | 'loading' | 'loaded' | 'failed';
export type TestCenterGlobalRunStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'stopping'
  | 'stopped'
  | 'completed';

export interface TestCenterGlobalRunState {
  status: TestCenterGlobalRunStatus;
  runId: number;
  targetIds: string[];
  targetEnabledCounts: Record<string, number>;
  syncedTargetIds: string[];
  currentTargetIndex: number;
  currentTargetId?: string | undefined;
  currentCaseId?: string | undefined;
  total: number;
  completed: number;
  passed: number;
  failed: number;
  skipped: number;
  completedCaseIds: string[];
  runtimeReceipts: Record<string, BusinessProgressRuntimeCase[]>;
  requiredRuntimeCaseIdsByTarget: Record<string, string[]>;
}

export interface TestCenterState {
  targets: TestTargetFile[];
  targetTree: FSTreeNode[];
  selectedTargetId?: string | undefined;
  activeCaseIdByTarget: Record<string, string | undefined>;
  caseLoadStateByTarget: Record<string, TestCaseLoadState>;
  caseStatsByTarget: Record<string, TestCaseStats>;
  casesByTarget: Record<string, TestCaseDraft[]>;
  resultsByCaseId: Record<string, TestRunResult>;
  globalRun: TestCenterGlobalRunState;
  loadingTargets: boolean;
  error?: string | undefined;
}

export interface TestCenterStore {
  getState(): TestCenterState;
  subscribe(listener: () => void): () => void;
  setTargets(targets: TestTargetFile[], targetTree?: FSTreeNode[]): void;
  selectTarget(targetId: string | undefined): void;
  setActiveCase(targetFileId: string, caseId: string | undefined): void;
  setCaseLoadState(targetFileId: string, loadState: TestCaseLoadState): void;
  setCaseStats(targetFileId: string, stats: TestCaseStats | undefined): void;
  mergeCaseStats(statsByTarget: Record<string, TestCaseStats>): void;
  setCases(
    targetFileId: string,
    cases: TestCaseDraft[],
    options?: { useSavedResults?: boolean },
  ): void;
  upsertCase(testCase: TestCaseDraft): void;
  removeCase(targetFileId: string, caseId: string): void;
  setResult(caseId: string, result: TestRunResult): void;
  recordRuntimeReceipt(targetFileId: string, receipt: BusinessProgressRuntimeCase): void;
  clearTargetRunResults(targetFileId: string): TestCaseDraft[];
  startGlobalRun(input: {
    targetIds: string[];
    total: number;
    targetEnabledCounts?: Record<string, number>;
  }): void;
  pauseGlobalRun(): void;
  resumeGlobalRun(): void;
  stopGlobalRun(): void;
  setGlobalRunCurrentCase(targetFileId: string, caseId: string | undefined): void;
  syncGlobalRunTargetTotal(targetFileId: string, enabledCount: number): void;
  completeGlobalRunCase(caseId: string, status: TestRunStatus | 'failed'): void;
  completeGlobalRunTarget(targetFileId: string): void;
  finishGlobalRun(status?: Extract<TestCenterGlobalRunStatus, 'completed' | 'stopped'>): void;
  setLoading(patch: Partial<Pick<TestCenterState, 'loadingTargets'>>): void;
  setError(error: string | undefined): void;
}

function createInitialGlobalRunState(runId = 0): TestCenterGlobalRunState {
  return {
    status: 'idle',
    runId,
    targetIds: [],
    targetEnabledCounts: {},
    syncedTargetIds: [],
    currentTargetIndex: -1,
    total: 0,
    completed: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    completedCaseIds: [],
    runtimeReceipts: {},
    requiredRuntimeCaseIdsByTarget: {},
  };
}

function createInitialState(): TestCenterState {
  return {
    targets: [],
    targetTree: [],
    activeCaseIdByTarget: {},
    caseLoadStateByTarget: {},
    caseStatsByTarget: {},
    casesByTarget: {},
    resultsByCaseId: {},
    globalRun: createInitialGlobalRunState(),
    loadingTargets: false,
  };
}

export function createTestCenterStore(): TestCenterStore {
  let state = createInitialState();
  const listeners = new Set<() => void>();

  function emit(next: TestCenterState) {
    state = next;
    for (const listener of listeners) listener();
  }

  function patch(patchState: Partial<TestCenterState>) {
    emit({ ...state, ...patchState });
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setTargets(targets, targetTree) {
      const selectedTargetId =
        state.selectedTargetId && targets.some((target) => target.id === state.selectedTargetId)
          ? state.selectedTargetId
          : targets[0]?.id;
      patch({ targets, ...(targetTree ? { targetTree } : {}), selectedTargetId });
    },
    selectTarget(selectedTargetId) {
      if (state.selectedTargetId === selectedTargetId) return;
      patch({ selectedTargetId });
    },
    setActiveCase(targetFileId, caseId) {
      patch({
        activeCaseIdByTarget: {
          ...state.activeCaseIdByTarget,
          [targetFileId]: caseId,
        },
      });
    },
    setCaseLoadState(targetFileId, loadState) {
      if (state.caseLoadStateByTarget[targetFileId] === loadState) return;
      patch({
        caseLoadStateByTarget: {
          ...state.caseLoadStateByTarget,
          [targetFileId]: loadState,
        },
      });
    },
    setCaseStats(targetFileId, stats) {
      const next = { ...state.caseStatsByTarget };
      if (stats) {
        next[targetFileId] = stats;
      } else {
        delete next[targetFileId];
      }
      patch({ caseStatsByTarget: next });
    },
    mergeCaseStats(statsByTarget) {
      patch({
        caseStatsByTarget: {
          ...state.caseStatsByTarget,
          ...statsByTarget,
        },
      });
    },
    setCases(targetFileId, cases, options) {
      const activeCaseId = state.activeCaseIdByTarget[targetFileId];
      const results = { ...state.resultsByCaseId };
      if (options?.useSavedResults) {
        for (const item of [...(state.casesByTarget[targetFileId] ?? []), ...cases])
          delete results[item.caseId];
      }
      patch({
        ...(options?.useSavedResults ? { resultsByCaseId: results } : {}),
        caseLoadStateByTarget: {
          ...state.caseLoadStateByTarget,
          [targetFileId]: 'loaded',
        },
        casesByTarget: {
          ...state.casesByTarget,
          [targetFileId]: cases,
        },
        activeCaseIdByTarget: {
          ...state.activeCaseIdByTarget,
          [targetFileId]:
            activeCaseId && cases.some((item) => item.caseId === activeCaseId)
              ? activeCaseId
              : cases[0]?.caseId,
        },
      });
    },
    upsertCase(testCase) {
      const current = state.casesByTarget[testCase.targetFileId] ?? [];
      const index = current.findIndex((item) => item.caseId === testCase.caseId);
      const next = index >= 0 ? [...current] : [...current, testCase];
      if (index >= 0) next[index] = testCase;
      patch({
        casesByTarget: { ...state.casesByTarget, [testCase.targetFileId]: next },
        activeCaseIdByTarget: {
          ...state.activeCaseIdByTarget,
          [testCase.targetFileId]: testCase.caseId,
        },
      });
    },
    removeCase(targetFileId, caseId) {
      const current = state.casesByTarget[targetFileId] ?? [];
      const next = current.filter((item) => item.caseId !== caseId);
      patch({
        casesByTarget: { ...state.casesByTarget, [targetFileId]: next },
        activeCaseIdByTarget: {
          ...state.activeCaseIdByTarget,
          [targetFileId]:
            state.activeCaseIdByTarget[targetFileId] === caseId
              ? next[0]?.caseId
              : state.activeCaseIdByTarget[targetFileId],
        },
      });
    },
    setResult(caseId, result) {
      patch({
        resultsByCaseId: { ...state.resultsByCaseId, [caseId]: result },
      });
    },
    recordRuntimeReceipt(targetFileId, receipt) {
      const run = state.globalRun;
      if (
        run.runId !== receipt.runId ||
        !run.targetIds.includes(targetFileId) ||
        !['running', 'paused', 'stopping'].includes(run.status)
      )
        return;
      const existing = run.runtimeReceipts[targetFileId] ?? [];
      if (existing.some((item) => item.caseId === receipt.caseId)) return;
      patch({
        globalRun: {
          ...run,
          runtimeReceipts: {
            ...run.runtimeReceipts,
            [targetFileId]: [...existing, cloneBusinessProgressRuntimeCase(receipt)],
          },
        },
      });
    },
    clearTargetRunResults(targetFileId) {
      const current = state.casesByTarget[targetFileId] ?? [];
      const clearedCaseIds = new Set(current.map((testCase) => testCase.caseId));
      const clearedCases = current.map((testCase) => {
        if (testCase.lastRun === undefined) return testCase;
        const next = { ...testCase };
        delete next.lastRun;
        return next;
      });
      const nextResults = { ...state.resultsByCaseId };
      for (const caseId of clearedCaseIds) {
        delete nextResults[caseId];
      }
      patch({
        casesByTarget: { ...state.casesByTarget, [targetFileId]: clearedCases },
        resultsByCaseId: nextResults,
      });
      return clearedCases;
    },
    startGlobalRun(input) {
      const targetIds = Array.from(new Set(input.targetIds)).filter(Boolean);
      const total = Math.max(0, input.total);
      const targetEnabledCounts = targetIds.reduce<Record<string, number>>((acc, targetId) => {
        const count = input.targetEnabledCounts?.[targetId];
        acc[targetId] =
          typeof count === 'number' && Number.isFinite(count) && count >= 0 ? count : 0;
        return acc;
      }, {});
      patch({
        globalRun: {
          ...createInitialGlobalRunState(state.globalRun.runId + 1),
          status: targetIds.length > 0 && total > 0 ? 'running' : 'completed',
          targetIds,
          targetEnabledCounts,
          requiredRuntimeCaseIdsByTarget: Object.fromEntries(
            targetIds.map((targetId) => [
              targetId,
              (state.casesByTarget[targetId] ?? [])
                .filter(
                  (item) =>
                    item.enabled && (item.content.kind === 'api' || item.content.kind === 'page'),
                )
                .map((item) => item.caseId),
            ]),
          ),
          currentTargetIndex: targetIds.length > 0 && total > 0 ? 0 : -1,
          currentTargetId: targetIds.length > 0 && total > 0 ? targetIds[0] : undefined,
          total,
        },
      });
    },
    pauseGlobalRun() {
      if (state.globalRun.status !== 'running') return;
      patch({ globalRun: { ...state.globalRun, status: 'paused' } });
    },
    resumeGlobalRun() {
      if (state.globalRun.status !== 'paused') return;
      patch({ globalRun: { ...state.globalRun, status: 'running' } });
    },
    stopGlobalRun() {
      if (state.globalRun.status === 'running' && state.globalRun.currentCaseId) {
        patch({ globalRun: { ...state.globalRun, status: 'stopping' } });
        return;
      }
      if (
        state.globalRun.status !== 'running' &&
        state.globalRun.status !== 'paused' &&
        state.globalRun.status !== 'stopping'
      ) {
        return;
      }
      patch({
        globalRun: {
          ...state.globalRun,
          status: 'stopped',
          currentTargetIndex: -1,
          currentTargetId: undefined,
          currentCaseId: undefined,
        },
      });
    },
    setGlobalRunCurrentCase(targetFileId, caseId) {
      if (state.globalRun.currentTargetId !== targetFileId) return;
      if (state.globalRun.currentCaseId === caseId) return;
      patch({ globalRun: { ...state.globalRun, currentCaseId: caseId } });
    },
    syncGlobalRunTargetTotal(targetFileId, enabledCount) {
      if (!targetFileId || !state.globalRun.targetIds.includes(targetFileId)) return;
      if (state.globalRun.syncedTargetIds.includes(targetFileId)) return;
      const normalizedCount =
        typeof enabledCount === 'number' && Number.isFinite(enabledCount) && enabledCount >= 0
          ? Math.floor(enabledCount)
          : 0;
      const previousCount = state.globalRun.targetEnabledCounts[targetFileId] ?? 0;
      const nextTotal = Math.max(
        state.globalRun.completed,
        state.globalRun.total - previousCount + normalizedCount,
      );
      patch({
        globalRun: {
          ...state.globalRun,
          total: nextTotal,
          targetEnabledCounts: {
            ...state.globalRun.targetEnabledCounts,
            [targetFileId]: normalizedCount,
          },
          syncedTargetIds: [...state.globalRun.syncedTargetIds, targetFileId],
        },
      });
    },
    completeGlobalRunCase(caseId, status) {
      if (!caseId || state.globalRun.completedCaseIds.includes(caseId)) return;
      const statusKey =
        status === 'skipped' ? 'skipped' : status === 'passed' ? 'passed' : 'failed';
      patch({
        globalRun: {
          ...state.globalRun,
          completed: Math.min(state.globalRun.total, state.globalRun.completed + 1),
          passed: state.globalRun.passed + (statusKey === 'passed' ? 1 : 0),
          failed: state.globalRun.failed + (statusKey === 'failed' ? 1 : 0),
          skipped: state.globalRun.skipped + (statusKey === 'skipped' ? 1 : 0),
          completedCaseIds: [...state.globalRun.completedCaseIds, caseId],
        },
      });
    },
    completeGlobalRunTarget(targetFileId) {
      if (state.globalRun.currentTargetId !== targetFileId) return;
      if (state.globalRun.status === 'stopping') {
        patch({
          globalRun: {
            ...state.globalRun,
            status: 'stopped',
            currentTargetIndex: -1,
            currentTargetId: undefined,
            currentCaseId: undefined,
          },
        });
        return;
      }
      const nextIndex = state.globalRun.currentTargetIndex + 1;
      const nextTargetId = state.globalRun.targetIds[nextIndex];
      patch({
        globalRun: {
          ...state.globalRun,
          status: nextTargetId ? state.globalRun.status : 'completed',
          currentTargetIndex: nextTargetId ? nextIndex : -1,
          currentTargetId: nextTargetId,
          currentCaseId: undefined,
        },
      });
    },
    finishGlobalRun(status = 'completed') {
      patch({
        globalRun: {
          ...state.globalRun,
          status,
          currentTargetIndex: -1,
          currentTargetId: undefined,
          currentCaseId: undefined,
        },
      });
    },
    setLoading(loadingPatch) {
      patch(loadingPatch);
    },
    setError(error) {
      patch({ error });
    },
  };
}

export function useTestCenterState(store: TestCenterStore): TestCenterState {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}
