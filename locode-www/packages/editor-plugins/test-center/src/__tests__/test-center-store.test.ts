import { describe, expect, it } from 'vitest';
import { createTestCenterStore } from '../test-center-store';
import type { TestCaseDraft, TestRunResult, TestTargetFile } from '../types';
import type { BusinessProgressRuntimeCase } from '@local/claude-code-agent-core/browser';

function target(id: string, name: string): TestTargetFile {
  return {
    id,
    name,
    fileType: id.startsWith('api') ? 'api' : 'page',
    path: `/${name}.json`,
  };
}

function draft(caseId: string, targetFileId: string): TestCaseDraft {
  return {
    caseId,
    targetFileId,
    targetFileType: targetFileId.startsWith('api') ? 'api' : 'page',
    targetPath: `/${targetFileId}.json`,
    name: caseId,
    enabled: true,
    source: 'manual',
    tags: [],
    content: targetFileId.startsWith('api') ? { kind: 'api' } : { kind: 'page' },
  };
}

function result(status: TestRunResult['status']): TestRunResult {
  return {
    status,
    duration: 1,
    logs: [],
    requestLogs: [],
    assertionResults: [],
  };
}

describe('test center store', () => {
  it('keeps the current runtime denominator and rejects old, duplicate and completed-run receipts', () => {
    const store = createTestCenterStore();
    store.setCases('api-1', [
      { ...draft('case-1', 'api-1'), lastRun: result('passed') },
      { ...draft('case-2', 'api-1'), enabled: false },
      { ...draft('static-case', 'api-1'), content: { kind: 'api-static' } },
    ]);
    store.startGlobalRun({ targetIds: ['api-1'], total: 2 });
    const firstRunId = store.getState().globalRun.runId;
    const receipt: BusinessProgressRuntimeCase = {
      caseId: 'case-1',
      applicationId: 'app-1',
      targetFileId: 'native-api-1',
      targetFileType: 'api',
      kind: 'api',
      executor: 'api-remote',
      outcome: 'completed',
      executedTargetFileIds: ['native-api-1'],
      runId: firstRunId,
      startedAt: 1000,
      completedAt: 1100,
      expectedAssertions: 1,
      result: {
        status: 'passed',
        duration: 100,
        requestLogs: [{ status: 200 }],
        assertionResults: [{ name: 'Status', passed: true }],
      },
    };
    expect(store.getState().globalRun.runtimeReceipts).toEqual({});
    expect(store.getState().globalRun.requiredRuntimeCaseIdsByTarget['api-1']).toEqual(['case-1']);
    store.setCases('api-1', [draft('changed-case', 'api-1')]);
    expect(store.getState().globalRun.requiredRuntimeCaseIdsByTarget['api-1']).toEqual(['case-1']);
    store.recordRuntimeReceipt('api-1', receipt);
    store.recordRuntimeReceipt('api-1', receipt);
    receipt.result.assertionResults[0]!.passed = false;
    expect(store.getState().globalRun.runtimeReceipts['api-1']).toHaveLength(1);
    expect(
      store.getState().globalRun.runtimeReceipts['api-1']![0]!.result.assertionResults[0]!.passed,
    ).toBe(true);
    store.finishGlobalRun('completed');
    store.recordRuntimeReceipt('api-1', { ...receipt, caseId: 'late-case' });
    expect(store.getState().globalRun.runtimeReceipts['api-1']).toHaveLength(1);
    store.startGlobalRun({ targetIds: ['api-1'], total: 1 });
    store.recordRuntimeReceipt('api-1', receipt);
    expect(store.getState().globalRun.runtimeReceipts).toEqual({});
    expect(store.getState().globalRun.requiredRuntimeCaseIdsByTarget['api-1']).toEqual([
      'changed-case',
    ]);
  });

  it('keeps the active case isolated per target file', () => {
    const store = createTestCenterStore();
    store.setTargets([target('api-1', '接口一'), target('page-1', '页面一')]);
    store.setCases('api-1', [draft('api-case-1', 'api-1'), draft('api-case-2', 'api-1')]);
    store.setCases('page-1', [draft('page-case-1', 'page-1'), draft('page-case-2', 'page-1')]);

    store.setActiveCase('api-1', 'api-case-2');
    store.setActiveCase('page-1', 'page-case-1');

    expect(store.getState().activeCaseIdByTarget).toMatchObject({
      'api-1': 'api-case-2',
      'page-1': 'page-case-1',
    });

    store.removeCase('api-1', 'api-case-2');

    expect(store.getState().activeCaseIdByTarget).toMatchObject({
      'api-1': 'api-case-1',
      'page-1': 'page-case-1',
    });
  });

  it('keeps case loading state isolated per target file', () => {
    const store = createTestCenterStore();
    store.setTargets([target('api-1', '接口一'), target('api-2', '接口二')]);

    store.setCaseLoadState('api-1', 'loading');
    store.setCaseLoadState('api-2', 'failed');
    store.setCases('api-1', [draft('api-case-1', 'api-1')]);

    expect(store.getState().caseLoadStateByTarget).toMatchObject({
      'api-1': 'loaded',
      'api-2': 'failed',
    });
  });

  it('clears in-memory and persisted run results for a target file', () => {
    const store = createTestCenterStore();
    const apiCase = { ...draft('api-case-1', 'api-1'), lastRun: result('passed') };
    const anotherApiCase = { ...draft('api-case-2', 'api-1'), lastRun: result('failed') };
    const pageCase = { ...draft('page-case-1', 'page-1'), lastRun: result('passed') };

    store.setCases('api-1', [apiCase, anotherApiCase]);
    store.setCases('page-1', [pageCase]);
    store.setResult('api-case-1', result('passed'));
    store.setResult('page-case-1', result('passed'));

    const cleared = store.clearTargetRunResults('api-1');

    expect(cleared.map((item) => item.lastRun)).toEqual([undefined, undefined]);
    expect(store.getState().casesByTarget['api-1']?.map((item) => item.lastRun)).toEqual([
      undefined,
      undefined,
    ]);
    expect(store.getState().casesByTarget['page-1']?.[0]?.lastRun?.status).toBe('passed');
    expect(store.getState().resultsByCaseId).toEqual({
      'page-case-1': expect.objectContaining({ status: 'passed' }),
    });
  });

  it('tracks global batch run lifecycle and progress', () => {
    const store = createTestCenterStore();

    store.startGlobalRun({ targetIds: ['api-1', 'api-2'], total: 3 });

    expect(store.getState().globalRun).toMatchObject({
      status: 'running',
      targetIds: ['api-1', 'api-2'],
      currentTargetId: 'api-1',
      currentTargetIndex: 0,
      total: 3,
      completed: 0,
    });

    store.setGlobalRunCurrentCase('api-1', 'case-1');
    store.completeGlobalRunCase('case-1', 'passed');
    store.completeGlobalRunCase('case-1', 'passed');

    expect(store.getState().globalRun).toMatchObject({
      currentCaseId: 'case-1',
      completed: 1,
      passed: 1,
      failed: 0,
      skipped: 0,
    });

    store.pauseGlobalRun();
    expect(store.getState().globalRun.status).toBe('paused');

    store.resumeGlobalRun();
    expect(store.getState().globalRun.status).toBe('running');

    store.completeGlobalRunTarget('api-1');
    expect(store.getState().globalRun).toMatchObject({
      status: 'running',
      currentTargetId: 'api-2',
      currentTargetIndex: 1,
      currentCaseId: undefined,
    });

    store.completeGlobalRunCase('case-2', 'failed');
    store.completeGlobalRunCase('case-3', 'skipped');
    store.completeGlobalRunTarget('api-2');

    expect(store.getState().globalRun).toMatchObject({
      status: 'completed',
      currentTargetId: undefined,
      currentCaseId: undefined,
      completed: 3,
      passed: 1,
      failed: 1,
      skipped: 1,
    });
  });

  it('stops a running global batch after the current case is recorded', () => {
    const store = createTestCenterStore();

    store.startGlobalRun({ targetIds: ['api-1', 'api-2'], total: 2 });
    store.setGlobalRunCurrentCase('api-1', 'case-1');
    store.stopGlobalRun();

    expect(store.getState().globalRun).toMatchObject({
      status: 'stopping',
      currentTargetId: 'api-1',
      currentCaseId: 'case-1',
      completed: 0,
    });

    store.completeGlobalRunCase('api-1:case-1', 'passed');
    store.finishGlobalRun('stopped');

    expect(store.getState().globalRun).toMatchObject({
      status: 'stopped',
      currentTargetId: undefined,
      currentCaseId: undefined,
      currentTargetIndex: -1,
      completed: 1,
      passed: 1,
      total: 2,
    });
  });

  it('stops a paused global batch immediately', () => {
    const store = createTestCenterStore();

    store.startGlobalRun({ targetIds: ['api-1', 'api-2'], total: 2 });
    store.pauseGlobalRun();
    store.stopGlobalRun();

    expect(store.getState().globalRun).toMatchObject({
      status: 'stopped',
      currentTargetId: undefined,
      currentCaseId: undefined,
      currentTargetIndex: -1,
      completed: 0,
      total: 2,
    });
  });

  it('reconciles global batch totals with cases loaded from each target', () => {
    const store = createTestCenterStore();

    store.startGlobalRun({
      targetIds: ['api-1', 'api-2'],
      total: 5,
      targetEnabledCounts: { 'api-1': 3, 'api-2': 2 },
    });

    store.syncGlobalRunTargetTotal('api-1', 1);

    expect(store.getState().globalRun).toMatchObject({
      total: 3,
      targetEnabledCounts: { 'api-1': 1, 'api-2': 2 },
    });

    store.syncGlobalRunTargetTotal('api-1', 4);

    expect(store.getState().globalRun.total).toBe(3);

    store.completeGlobalRunCase('api-1:case-1', 'passed');
    store.completeGlobalRunTarget('api-1');
    store.syncGlobalRunTargetTotal('api-2', 0);

    expect(store.getState().globalRun).toMatchObject({
      total: 1,
      completed: 1,
      targetEnabledCounts: { 'api-1': 1, 'api-2': 0 },
    });
  });
});
