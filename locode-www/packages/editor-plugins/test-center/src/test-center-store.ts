import { useSyncExternalStore } from 'react';
import type { FSTreeNode } from '@shenbi/editor-core';
import type { TestCaseDraft, TestRunResult, TestTargetFile } from './types';

export interface TestCenterState {
  targets: TestTargetFile[];
  targetTree: FSTreeNode[];
  selectedTargetId?: string | undefined;
  activeCaseId?: string | undefined;
  casesByTarget: Record<string, TestCaseDraft[]>;
  resultsByCaseId: Record<string, TestRunResult>;
  loadingTargets: boolean;
  loadingCases: boolean;
  error?: string | undefined;
}

export interface TestCenterStore {
  getState(): TestCenterState;
  subscribe(listener: () => void): () => void;
  setTargets(targets: TestTargetFile[], targetTree?: FSTreeNode[]): void;
  selectTarget(targetId: string | undefined): void;
  setActiveCase(caseId: string | undefined): void;
  setCases(targetFileId: string, cases: TestCaseDraft[]): void;
  upsertCase(testCase: TestCaseDraft): void;
  removeCase(targetFileId: string, caseId: string): void;
  setResult(caseId: string, result: TestRunResult): void;
  setLoading(patch: Partial<Pick<TestCenterState, 'loadingTargets' | 'loadingCases'>>): void;
  setError(error: string | undefined): void;
}

function createInitialState(): TestCenterState {
  return {
    targets: [],
    targetTree: [],
    casesByTarget: {},
    resultsByCaseId: {},
    loadingTargets: false,
    loadingCases: false,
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
      patch({ selectedTargetId, activeCaseId: undefined });
    },
    setActiveCase(activeCaseId) {
      patch({ activeCaseId });
    },
    setCases(targetFileId, cases) {
      const shouldUpdateActiveCase = targetFileId === state.selectedTargetId;
      patch({
        casesByTarget: {
          ...state.casesByTarget,
          [targetFileId]: cases,
        },
        activeCaseId: shouldUpdateActiveCase
          ? state.activeCaseId && cases.some((item) => item.caseId === state.activeCaseId)
            ? state.activeCaseId
            : cases[0]?.caseId
          : state.activeCaseId,
      });
    },
    upsertCase(testCase) {
      const current = state.casesByTarget[testCase.targetFileId] ?? [];
      const index = current.findIndex((item) => item.caseId === testCase.caseId);
      const next = index >= 0 ? [...current] : [...current, testCase];
      if (index >= 0) next[index] = testCase;
      patch({
        casesByTarget: { ...state.casesByTarget, [testCase.targetFileId]: next },
        activeCaseId: testCase.caseId,
      });
    },
    removeCase(targetFileId, caseId) {
      const current = state.casesByTarget[targetFileId] ?? [];
      const next = current.filter((item) => item.caseId !== caseId);
      patch({
        casesByTarget: { ...state.casesByTarget, [targetFileId]: next },
        activeCaseId: state.activeCaseId === caseId ? next[0]?.caseId : state.activeCaseId,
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
