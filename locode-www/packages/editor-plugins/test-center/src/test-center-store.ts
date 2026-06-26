import { useSyncExternalStore } from 'react';
import type { FSTreeNode } from '@shenbi/editor-core';
import type { TestCaseDraft, TestCaseStats, TestRunResult, TestTargetFile } from './types';

export type TestCaseLoadState = 'idle' | 'loading' | 'loaded' | 'failed';

export interface TestCenterState {
  targets: TestTargetFile[];
  targetTree: FSTreeNode[];
  selectedTargetId?: string | undefined;
  activeCaseIdByTarget: Record<string, string | undefined>;
  caseLoadStateByTarget: Record<string, TestCaseLoadState>;
  caseStatsByTarget: Record<string, TestCaseStats>;
  casesByTarget: Record<string, TestCaseDraft[]>;
  resultsByCaseId: Record<string, TestRunResult>;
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
  setCases(targetFileId: string, cases: TestCaseDraft[]): void;
  upsertCase(testCase: TestCaseDraft): void;
  removeCase(targetFileId: string, caseId: string): void;
  setResult(caseId: string, result: TestRunResult): void;
  setLoading(patch: Partial<Pick<TestCenterState, 'loadingTargets'>>): void;
  setError(error: string | undefined): void;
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
    setCases(targetFileId, cases) {
      const activeCaseId = state.activeCaseIdByTarget[targetFileId];
      patch({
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
