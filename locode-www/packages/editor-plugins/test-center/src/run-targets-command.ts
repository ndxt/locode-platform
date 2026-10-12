import { i18n } from './i18n';
import type { BusinessProgressSavedTestRun } from '@local/claude-code-agent-core/browser';
import type { PluginCommandContribution, PluginContext } from '@shenbi/editor-plugin-api';
import { buildCaseStats, loadTestTargetTree } from './file-tree';
import {
  TEST_CENTER_PRIMARY_PANEL_ID,
  TEST_CENTER_RUN_TARGETS_COMMAND_ID,
  buildTestCenterOpenViewPayload,
} from './constants';
import {
  loadEmbeddedTestCases,
  loadTestCaseStatsIndex,
  saveTestCaseStatsForTarget,
} from './storage';
import type { TestCenterGlobalRunStatus, TestCenterStore } from './test-center-store';
import type { TestAssertionResult, TestCaseStats, TestRunResult, TestTargetFile } from './types';

export interface TestCenterRunTargetsInput {
  targetIds?: string[] | undefined;
  activate?: boolean | undefined;
  waitForCompletion?: boolean | undefined;
  timeoutMs?: number | undefined;
}

interface NormalizedRunTargetsInput {
  targetIds: string[];
  activate: boolean;
  waitForCompletion: boolean;
  timeoutMs: number;
}

export interface TestCenterRunFailure {
  targetFileId: string;
  targetName?: string | undefined;
  targetFileType?: string | undefined;
  caseId?: string | undefined;
  caseName?: string | undefined;
  error?: string | undefined;
  logs?: Array<Pick<TestRunResult['logs'][number], 'level' | 'message'>> | undefined;
  requestLogs?: TestRunResult['requestLogs'] | undefined;
  assertionResults?: TestAssertionResult[] | undefined;
}

export interface TestCenterTargetRunResult {
  targetFileId: string;
  targetName?: string | undefined;
  targetFileType?: string | undefined;
  stats: TestCaseStats;
  runtimeRun?: BusinessProgressSavedTestRun;
  nativeTargetFileId?: string;
}

export interface TestCenterRunTargetsResult {
  status: TestCenterGlobalRunStatus | 'failed' | 'timeout' | 'running';
  runId: number;
  totals: TestCaseStats;
  failures: TestCenterRunFailure[];
  targetResults: TestCenterTargetRunResult[];
}

const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_FAILURES = 20;
const MAX_LOGS_PER_FAILURE = 5;
const MAX_REQUEST_LOGS_PER_FAILURE = 3;
const MAX_ASSERTIONS_PER_FAILURE = 5;

const EMPTY_STATS: TestCaseStats = {
  total: 0,
  enabled: 0,
  passed: 0,
  failed: 0,
  skipped: 0,
  notRun: 0,
};

export function createTestCenterRunTargetsCommand(
  store: TestCenterStore,
): PluginCommandContribution {
  return {
    id: TEST_CENTER_RUN_TARGETS_COMMAND_ID,
    get title() {
      return i18n.t('commands.run', { ns: 'pluginTestCenter' });
    },
    get category() {
      return i18n.t('title', { ns: 'pluginTestCenter' });
    },
    get description() {
      return i18n.t('commands.runDescription', { ns: 'pluginTestCenter' });
    },
    execute: (context, payload) => runTestCenterTargets(context, store, payload),
  };
}

export async function runTestCenterTargets(
  context: PluginContext,
  store: TestCenterStore,
  payload?: unknown,
): Promise<TestCenterRunTargetsResult> {
  const input = normalizeInput(payload);
  const setupFailures: TestCenterRunFailure[] = [];
  const executeCommand = context.commands?.execute;

  const [{ tree, targets }, indexedStats] = await Promise.all([
    loadTestTargetTree(context),
    loadTestCaseStatsIndex(context).catch(() => ({})),
  ]);
  store.setTargets(targets, tree);
  store.mergeCaseStats(indexedStats);

  const targetById = new Map(targets.map((target) => [target.id, target]));
  const selectedTargets = input.targetIds
    .map((targetId) => targetById.get(targetId))
    .filter((target): target is TestTargetFile => Boolean(target));
  for (const targetId of input.targetIds) {
    if (!targetById.has(targetId)) {
      setupFailures.push({
        targetFileId: targetId,
        error: '测试目标文件不存在或不在测试中心文件树中',
      });
    }
  }

  const targetEnabledCounts: Record<string, number> = {};
  for (const target of selectedTargets) {
    try {
      const cases = await loadEmbeddedTestCases(context, target);
      store.setCases(target.id, cases);
      const stats = buildCaseStats(cases, store.getState().resultsByCaseId)[target.id] ?? {
        ...EMPTY_STATS,
      };
      store.setCaseStats(target.id, stats);
      targetEnabledCounts[target.id] = cases.filter((testCase) => testCase.enabled).length;
      void saveTestCaseStatsForTarget(context, target, stats).catch(() => undefined);
    } catch (error) {
      store.setCaseLoadState(target.id, 'failed');
      setupFailures.push({
        targetFileId: target.id,
        targetName: target.name,
        targetFileType: target.fileType,
        error: formatError(error),
      });
      targetEnabledCounts[target.id] = 0;
    }
  }

  const runnableTargetIds = selectedTargets
    .map((target) => target.id)
    .filter((targetId) => (targetEnabledCounts[targetId] ?? 0) > 0);
  const total = runnableTargetIds.reduce(
    (sum, targetId) => sum + (targetEnabledCounts[targetId] ?? 0),
    0,
  );

  if (input.activate) {
    await executeCommand?.('workbench.openPrimaryPanel', { panelId: TEST_CENTER_PRIMARY_PANEL_ID });
  }

  const openedRunTargets = new Set<string>();
  const openRunTarget = async (targetId: string) => {
    if (!input.activate) return;
    const target = targetById.get(targetId);
    await executeCommand?.('workbench.openView', buildTestCenterOpenViewPayload(target, targetId));
  };
  const unsubscribeOpenTarget = store.subscribe(() => {
    const { globalRun } = store.getState();
    if (!globalRun.currentTargetId) return;
    const openKey = `${globalRun.runId}:${globalRun.currentTargetId}`;
    if (openedRunTargets.has(openKey)) return;
    openedRunTargets.add(openKey);
    void openRunTarget(globalRun.currentTargetId);
  });

  try {
    store.startGlobalRun({
      targetIds: runnableTargetIds,
      total,
      targetEnabledCounts,
    });
    const runId = store.getState().globalRun.runId;
    const currentTargetId = store.getState().globalRun.currentTargetId;
    if (currentTargetId) {
      const openKey = `${runId}:${currentTargetId}`;
      openedRunTargets.add(openKey);
      await openRunTarget(currentTargetId);
    }

    if (!input.waitForCompletion) {
      return buildRunTargetsResult(store, selectedTargets, 'running', setupFailures, runId);
    }

    const status = await waitForRunCompletion(store, runId, input.timeoutMs);
    if (status === 'timeout') {
      store.stopGlobalRun();
    }
    return buildRunTargetsResult(store, selectedTargets, status, setupFailures, runId);
  } finally {
    unsubscribeOpenTarget();
  }
}

function normalizeInput(payload: unknown): NormalizedRunTargetsInput {
  const record = isRecord(payload) ? payload : {};
  const targetIds = Array.isArray(record.targetIds)
    ? record.targetIds
        .filter((targetId): targetId is string => typeof targetId === 'string')
        .map((targetId) => targetId.trim())
        .filter(Boolean)
    : [];
  const uniqueTargetIds = Array.from(new Set(targetIds));
  const timeoutMs =
    typeof record.timeoutMs === 'number' &&
    Number.isFinite(record.timeoutMs) &&
    record.timeoutMs > 0
      ? Math.max(1_000, Math.floor(record.timeoutMs))
      : DEFAULT_TIMEOUT_MS;
  return {
    targetIds: uniqueTargetIds,
    activate: record.activate !== false,
    waitForCompletion: record.waitForCompletion !== false,
    timeoutMs,
  };
}

function waitForRunCompletion(
  store: TestCenterStore,
  runId: number,
  timeoutMs: number,
): Promise<TestCenterGlobalRunStatus | 'timeout'> {
  return new Promise((resolve) => {
    let settled = false;
    let unsubscribe: (() => void) | undefined;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      unsubscribe?.();
      resolve('timeout');
    }, timeoutMs);
    const finish = (status: TestCenterGlobalRunStatus | 'timeout') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsubscribe?.();
      resolve(status);
    };
    const check = () => {
      const { globalRun } = store.getState();
      if (globalRun.runId !== runId) {
        finish('stopped');
        return;
      }
      if (globalRun.status === 'completed' || globalRun.status === 'stopped') {
        finish(globalRun.status);
      }
    };
    unsubscribe = store.subscribe(check);
    check();
  });
}

function buildRunTargetsResult(
  store: TestCenterStore,
  targets: TestTargetFile[],
  status: TestCenterRunTargetsResult['status'],
  setupFailures: TestCenterRunFailure[],
  runId: number,
): TestCenterRunTargetsResult {
  const state = store.getState();
  const targetResults = targets.map((target) => {
    const cases = state.casesByTarget[target.id] ?? [];
    const stats = buildCaseStats(cases, state.resultsByCaseId)[target.id] ??
      state.caseStatsByTarget[target.id] ?? { ...EMPTY_STATS };
    const receipts =
      state.globalRun.runId === runId ? (state.globalRun.runtimeReceipts[target.id] ?? []) : [];
    const nativeIds = [...new Set(receipts.map((item) => item.targetFileId))];
    return {
      targetFileId: target.id,
      targetName: target.name,
      targetFileType: target.fileType,
      stats,
      ...(nativeIds.length === 1 ? { nativeTargetFileId: nativeIds[0] } : {}),
      runtimeRun: {
        status:
          status === 'completed' && state.globalRun.runId === runId
            ? 'completed'
            : status === 'timeout'
              ? 'timeout'
              : status === 'running'
                ? 'running'
                : 'failed',
        runId,
        requiredCaseIds:
          state.globalRun.runId === runId
            ? (state.globalRun.requiredRuntimeCaseIdsByTarget[target.id] ?? [])
            : [],
        cases: receipts,
      } satisfies BusinessProgressSavedTestRun,
    };
  });
  const totals = targetResults.reduce<TestCaseStats>(
    (acc, item) => {
      acc.total += item.stats.total;
      acc.enabled += item.stats.enabled;
      acc.passed += item.stats.passed;
      acc.failed += item.stats.failed;
      acc.skipped += item.stats.skipped;
      acc.notRun += item.stats.notRun;
      return acc;
    },
    { ...EMPTY_STATS },
  );
  const failures = [...setupFailures, ...collectRunFailures(store, targets)].slice(0, MAX_FAILURES);

  return {
    status,
    runId,
    totals,
    failures,
    targetResults,
  };
}

function collectRunFailures(
  store: TestCenterStore,
  targets: TestTargetFile[],
): TestCenterRunFailure[] {
  const state = store.getState();
  const failures: TestCenterRunFailure[] = [];
  for (const target of targets) {
    const cases = state.casesByTarget[target.id] ?? [];
    for (const testCase of cases) {
      const result = state.resultsByCaseId[testCase.caseId] ?? testCase.lastRun;
      if (result?.status !== 'failed') continue;
      failures.push({
        targetFileId: target.id,
        targetName: target.name,
        targetFileType: target.fileType,
        caseId: testCase.caseId,
        caseName: testCase.name,
        error: result.error,
        logs: result.logs
          .slice(0, MAX_LOGS_PER_FAILURE)
          .map((entry) => ({ level: entry.level, message: entry.message })),
        requestLogs: result.requestLogs.slice(0, MAX_REQUEST_LOGS_PER_FAILURE),
        assertionResults: result.assertionResults.slice(0, MAX_ASSERTIONS_PER_FAILURE),
      });
    }
  }
  return failures;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
