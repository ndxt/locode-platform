// @vitest-environment jsdom
import { expect, it } from 'vitest';
import type { PluginContext, PluginFileExecutionResult } from '@shenbi/editor-plugin-api';
import type { BusinessProgressRuntimeCase } from '@local/claude-code-agent-core/browser';
import { executeTestCase } from '../test-case-executor';
import type { TestCaseDraft } from '../types';

function draft(content: TestCaseDraft['content']): TestCaseDraft {
  return {
    caseId: 'case-1',
    applicationId: 'app-1',
    targetFileId: 'node-api',
    targetFileType: 'api',
    name: 'saved case',
    enabled: true,
    source: 'manual',
    tags: [],
    content,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  };
}

async function run(
  result: PluginFileExecutionResult,
  content: TestCaseDraft['content'] = {
    kind: 'api',
    executionMode: 'remoteDebug',
    assertions: [{ target: 'status', operator: 'equals', expected: 200 }],
  },
) {
  const receipts: BusinessProgressRuntimeCase[] = [];
  const context = { filesystem: { executeFile: async () => result } } as unknown as PluginContext;
  const returned = await executeTestCase({
    context,
    testCase: draft(content),
    capture: {
      applicationId: 'app-1',
      targetFileId: 'node-api',
      targetFileType: 'api',
      runId: 7,
      record: (receipt) => receipts.push(receipt),
    },
  });
  return { returned, receipt: receipts[0]! };
}

it('captures resolved native API identity and saved assertions from the actual host executor', async () => {
  const { returned, receipt } = await run({
    status: 200,
    data: { accessToken: 'secret' },
    logs: [],
    duration: 1,
    nativeExecution: {
      applicationId: 'app-1',
      fileId: 'native-api',
      executor: 'gateway-draft',
      outcome: 'completed',
    },
  });
  expect(returned.status).toBe('passed');
  expect(receipt).toMatchObject({
    targetFileId: 'native-api',
    executor: 'api-remote',
    runId: 7,
    executedTargetFileIds: ['native-api'],
    expectedAssertions: 1,
    outcome: 'completed',
  });
  expect(JSON.stringify(receipt)).not.toContain('secret');
});

it('preserves normal successful display without certifying an executor missing provenance', async () => {
  const { returned, receipt } = await run({ status: 200, data: {}, logs: [], duration: 1 });
  expect(returned.status).toBe('passed');
  expect(receipt.outcome).toBe('unavailable');
  expect(receipt.executedTargetFileIds).toEqual([]);
});

it('does not turn a transport error flattened to UI status 500 into native runtime evidence', async () => {
  const { receipt } = await run({
    status: 500,
    data: {},
    logs: [],
    duration: 1,
    error: new Error('Response lost'),
    nativeExecution: {
      applicationId: 'app-1',
      fileId: 'native-api',
      executor: 'gateway-draft',
      outcome: 'unknown',
    },
  });
  expect(receipt.outcome).toBe('unknown');
});

it('does not replace the target owner with a lifecycle dependency invocation', async () => {
  const { receipt } = await run(
    {
      status: 200,
      data: {},
      logs: [],
      duration: 1,
      nativeExecution: {
        applicationId: 'app-1',
        fileId: 'other-native-api',
        executor: 'gateway-draft',
        outcome: 'completed',
      },
    },
    {
      kind: 'api',
      steps: [
        {
          fileId: 'other-node',
          assertions: [{ target: 'status', operator: 'equals', expected: 200 }],
        },
      ],
    },
  );
  expect(receipt.targetFileId).toBe('node-api');
  expect(receipt.executedTargetFileIds).toEqual(['other-native-api']);
});

it('records the local SchemaPreview DOM as static rather than application runtime', async () => {
  const receipts: BusinessProgressRuntimeCase[] = [];
  const root = document.createElement('div');
  root.innerHTML = '<span>Preview title</span>';
  const testCase = {
    ...draft({
      kind: 'page',
      steps: [{ type: 'assertText' as const, locator: { css: 'span' }, expected: 'Preview title' }],
    }),
    targetFileType: 'page' as const,
  };
  await executeTestCase({
    context: {} as PluginContext,
    testCase,
    previewRoot: root,
    capture: {
      applicationId: 'app-1',
      targetFileId: 'page-1',
      targetFileType: 'page',
      runId: 7,
      record: (receipt) => receipts.push(receipt),
    },
  });
  expect(receipts[0]!.executor).toBe('static');
  expect(receipts[0]!.executedTargetFileIds).toEqual([]);
});
