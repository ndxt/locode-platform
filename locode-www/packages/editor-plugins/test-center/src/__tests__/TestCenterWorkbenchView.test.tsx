/**
 * @vitest-environment jsdom
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PluginContext, WorkbenchViewRenderContext } from '@shenbi/editor-plugin-api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestCenterWorkbenchView } from '../TestCenterWorkbenchView';
import { changeLanguage } from '@shenbi/i18n/core';
import { createTestCenterStore } from '../test-center-store';
import type {
  ApiTestCaseContent,
  TestCaseDraft,
  TestCaseContent,
  TestRunResult,
  TestTargetFile,
} from '../types';

const executeTestCaseMock = vi.hoisted(() => vi.fn());

vi.mock('../test-case-executor', () => ({
  executeTestCase: executeTestCaseMock,
}));

vi.mock('@shenbi/monaco-tools', async () => {
  const ReactModule = await import('react');
  type MockMonacoProps = {
    value?: string | undefined;
    readOnly?: boolean | undefined;
    onChange?: ((value: string) => void) | undefined;
  };
  return {
    MonacoContent: ({ value = '', readOnly, onChange }: MockMonacoProps) =>
      ReactModule.createElement('textarea', {
        value,
        readOnly,
        onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => onChange?.(event.target.value),
      }),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

afterEach(async () => {
  await act(async () => {
    await changeLanguage('zh-CN');
  });
  executeTestCaseMock.mockReset();
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

async function clickElement(container: HTMLElement, selector: string) {
  const element = container.querySelector<HTMLElement>(selector);
  expect(element, selector).toBeTruthy();
  await act(async () => {
    element!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await Promise.resolve();
  });
}

async function expandDetails(container: HTMLElement) {
  expect(container.querySelector('.test-center-detail-toggle')?.getAttribute('aria-expanded')).toBe(
    'false',
  );
  await clickElement(container, '.test-center-detail-toggle');
  expect(container.querySelector('.test-center-detail-toggle')?.getAttribute('aria-expanded')).toBe(
    'true',
  );
}

function createCase(target: TestTargetFile, content: TestCaseContent): TestCaseDraft {
  const base: TestCaseDraft = {
    caseId: `case-${target.id}`,
    targetFileId: target.id,
    targetFileType: target.fileType,
    name: target.fileType === 'api' ? '正常查询第一页' : '页面基础可见性',
    enabled: true,
    source: 'manual',
    tags: ['manual'],
    content,
  };
  return target.path ? { ...base, targetPath: target.path } : base;
}

function createTab(target: TestTargetFile): WorkbenchViewRenderContext {
  return {
    fileId: `${target.id}-tests`,
    fileName: `${target.name} · 用例`,
    viewId: 'test-center.workbench',
    instanceId: target.id,
    params: {
      targetFileId: target.id,
      targetFileType: target.fileType,
      targetName: target.name,
      targetPath: target.path,
    },
  };
}

function changeTextareaValue(textarea: HTMLTextAreaElement, value: string) {
  const valueSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  valueSetter?.call(textarea, value);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function createTestPointerEvent(
  type: string,
  point: { x: number; y: number },
): PointerEvent | MouseEvent {
  const EventCtor =
    typeof PointerEvent === 'function'
      ? PointerEvent
      : (MouseEvent as unknown as typeof PointerEvent);
  const event = new EventCtor(type, {
    bubbles: true,
    clientX: point.x,
    clientY: point.y,
    pointerId: 1,
  });
  if (!('pointerId' in event)) {
    Object.defineProperty(event, 'pointerId', { value: 1 });
  }
  return event;
}

async function dragSeparator(
  container: HTMLElement,
  label: string,
  start: { x: number; y: number },
  end: { x: number; y: number },
) {
  const separator = container.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  expect(separator).toBeTruthy();
  separator!.setPointerCapture = vi.fn();
  separator!.releasePointerCapture = vi.fn();
  await act(async () => {
    separator?.dispatchEvent(createTestPointerEvent('pointerdown', start));
    await Promise.resolve();
  });
  await act(async () => {
    separator?.dispatchEvent(createTestPointerEvent('pointermove', end));
    await Promise.resolve();
  });
  await act(async () => {
    separator?.dispatchEvent(createTestPointerEvent('pointerup', end));
    await Promise.resolve();
  });
}

async function renderWorkbench(options: {
  target: TestTargetFile;
  testCase: TestCaseDraft;
  testCases?: TestCaseDraft[] | undefined;
  result?: TestRunResult | undefined;
  fileContent?: Record<string, unknown> | undefined;
  reloadFile?: ((fileId: string) => Promise<Record<string, unknown> | string>) | undefined;
  backendRequest?: ((path: string, options?: unknown) => Promise<unknown>) | undefined;
}) {
  const { target, testCase, testCases, result, fileContent } = options;
  const initialCases = testCases ?? [testCase];
  const store = createTestCenterStore();
  store.setTargets([target]);
  store.setCases(target.id, initialCases);
  store.setActiveCase(target.id, testCase.caseId);
  if (result) store.setResult(testCase.caseId, result);
  const writeFile = vi.fn(async (_fileId: string, _content: unknown) => undefined);
  const readFile = vi.fn(async (_fileId: string) => fileContent ?? { tests: initialCases });

  const context = {
    filesystem: {
      readFile,
      writeFile,
      ...(options.reloadFile ? { reloadFile: options.reloadFile } : {}),
    },
    ...(options.backendRequest
      ? { backend: { applicationId: 'app1', request: options.backendRequest } }
      : {}),
  } as unknown as PluginContext;

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);

  await act(async () => {
    root.render(
      <TestCenterWorkbenchView context={context} tab={createTab(target)} store={store} />,
    );
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
  return Object.assign(container, { readFile, writeFile, store });
}

function createRunResult(status: TestRunResult['status']): TestRunResult {
  return {
    status,
    duration: 8,
    logs: [],
    requestLogs: [],
    assertionResults: [],
  };
}

async function flushWorkbenchEffects(count = 8) {
  for (let index = 0; index < count; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

describe('TestCenterWorkbenchView result panel', () => {
  it.each([
    ['lifecycle step failed', '主请求失败'],
    ['cleanup failed', '清理失败'],
    ['lifecycle step failed; cleanup failed', '主请求失败；清理失败'],
  ])('distinguishes lifecycle failure %s and keeps the main response', async (error, message) => {
    const target: TestTargetFile = { id: 'lifecycle-api', name: 'Lifecycle API', fileType: 'api' };
    const testCase = createCase(target, {
      kind: 'api',
      executionMode: 'remoteDebug',
      steps: [{ name: '主步骤', method: 'POST', path: '/create' }],
      cleanupSteps: [
        { name: '清理步骤', fileId: 'cleanup-api', method: 'DELETE', path: '/delete' },
      ],
    });
    const primary = { items: [] };
    const result: TestRunResult = {
      ...createRunResult('failed'),
      duration: 30,
      error,
      snapshot: primary,
      requestLogs: [
        { method: 'POST', path: '/create', status: 200, response: primary, duration: 10 },
        {
          method: 'DELETE',
          path: '/delete',
          status: 405,
          response: { error: 'cleanup rejected' },
          duration: 9876,
        },
      ],
      assertionResults: [
        { name: '主步骤 / 返回值', target: '$.data', passed: false, message: '主返回值不符' },
        { name: '清理步骤 / status', target: 'status', passed: false, message: '清理请求被拒绝' },
      ],
    };
    const container = await renderWorkbench({ target, testCase, result });

    expect(container.querySelector('.test-center-error')?.textContent).toBe(message);
    expect(container.querySelector('.test-center-result-compact')?.textContent).not.toContain(
      '9876 ms',
    );
    const actualEditor = container
      .querySelectorAll('.test-center-json-pane')[1]!
      .querySelector('textarea')!;
    expect(JSON.parse(actualEditor.value)).toEqual(primary);
    await expandDetails(container);
    expect(
      container.querySelectorAll('.test-center-assertion-table-row')[0]?.textContent,
    ).toContain('主步骤 / 返回值');
    expect(
      container.querySelectorAll('.test-center-assertion-table-row')[1]?.textContent,
    ).toContain('清理步骤 / status');
    expect(container.textContent).toContain('主返回值不符');
    expect(container.textContent).toContain('清理请求被拒绝');
    if (error === 'lifecycle step failed; cleanup failed') {
      await act(async () => {
        await changeLanguage('en-US');
      });
      expect(container.querySelector('.test-center-error')?.textContent).toBe(
        'Main request failed; cleanup failed',
      );
      expect(container.textContent).toContain('主步骤 / 返回值');
    }
    expect(container.writeFile).not.toHaveBeenCalled();
  });

  it('does not present a cleanup-only response as a missing main response', async () => {
    const target: TestTargetFile = { id: 'no-main-response', name: 'No response', fileType: 'api' };
    const testCase = createCase(target, {
      kind: 'api',
      executionMode: 'remoteDebug',
      steps: [{ method: 'POST', path: '/create' }],
      cleanupSteps: [{ fileId: 'cleanup-api', method: 'DELETE', path: '/delete' }],
    });
    const result: TestRunResult = {
      ...createRunResult('failed'),
      error: 'lifecycle step failed',
      requestLogs: [
        {
          method: 'DELETE',
          path: '/delete',
          status: 200,
          response: { cleaned: true },
          duration: 9876,
        },
      ],
    };
    const container = await renderWorkbench({ target, testCase, result });

    expect(
      container.querySelector('.test-center-json-pane .test-center-json-empty')?.textContent,
    ).toBeTruthy();
    expect(
      container.querySelectorAll('.test-center-json-pane')[1]?.querySelector('textarea'),
    ).toBeNull();
    expect(container.querySelector('.test-center-result-compact')?.textContent).not.toContain(
      '9876 ms',
    );
    expect(container.writeFile).not.toHaveBeenCalled();
  });

  it.each([
    { applicationId: 'foreign-application' },
    { targetFileId: 'foreign-target' },
    { targetFileType: 'page' },
    { content: { kind: 'page', steps: [] } },
  ])(
    'rejects native case scope %j and disables execution without replacing known cases or writing zero stats',
    async (patch) => {
      const target: TestTargetFile = { id: 'scoped-api', name: 'Scoped API', fileType: 'api' };
      const testCase = createCase(target, { kind: 'api-static', checks: ['graph'] });
      const reloadFile = vi.fn(async () => ({ tests: [testCase] }));
      const request = vi.fn(async () => ({}));
      const container = await renderWorkbench({
        target,
        testCase,
        reloadFile,
        backendRequest: request,
      });
      await flushWorkbenchEffects();
      reloadFile.mockImplementation(async () => ({ tests: [{ ...testCase, ...patch }] }) as never);
      await clickElement(container, 'button[aria-label="刷新用例"]');
      await flushWorkbenchEffects();
      expect(container.store.getState().caseLoadStateByTarget[target.id]).toBe('failed');
      expect(
        container.store.getState().casesByTarget[target.id]?.map((item) => item.caseId),
      ).toEqual([testCase.caseId]);
      const runCase = container.querySelector<HTMLButtonElement>(
        'button[aria-label="执行当前用例"]',
      );
      const runAll = container.querySelector<HTMLButtonElement>(
        'button[aria-label="批量执行启用用例"]',
      );
      expect(runCase?.disabled).toBe(true);
      expect(runAll?.disabled).toBe(true);
      await clickElement(container, 'button[aria-label="更新统计"]');
      await flushWorkbenchEffects();
      expect(request).not.toHaveBeenCalled();
      expect(container.writeFile).not.toHaveBeenCalled();
      expect(executeTestCaseMock).not.toHaveBeenCalled();
    },
  );

  it('updates only native saved statistics through the explicit action and ignores old runner results', async () => {
    const target: TestTargetFile = { id: 'saved-stats-api', name: 'Saved API', fileType: 'api' };
    const testCase = {
      ...createCase(target, { kind: 'api-static', checks: ['graph'] }),
      lastRun: createRunResult('passed'),
    };
    const native = { id: target.id, nodes: [], edges: [], tests: [testCase] };
    let summary: unknown = { total: 0 };
    const request = vi.fn(async (_path: string, options?: unknown) => {
      const opt = options as { method?: string; body?: unknown } | undefined;
      if (opt?.method === 'PUT') {
        summary = opt.body;
        return undefined;
      }
      return { statsByTargetId: { [target.id]: summary } };
    });
    const reloadFile = vi.fn(async () => native);
    const container = await renderWorkbench({
      target,
      testCase,
      result: createRunResult('failed'),
      reloadFile,
      backendRequest: request,
    });
    await flushWorkbenchEffects();
    expect(request).not.toHaveBeenCalled();
    expect(container.store.getState().resultsByCaseId[testCase.caseId]).toBeUndefined();
    expect(container.store.getState().caseStatsByTarget[target.id]).toMatchObject({
      total: 1,
      passed: 1,
      failed: 0,
    });
    await clickElement(container, 'button[aria-label="更新统计"]');
    await flushWorkbenchEffects();
    const puts = request.mock.calls.filter(
      ([, options]) => (options as { method?: string })?.method === 'PUT',
    );
    expect(puts).toHaveLength(1);
    expect(puts[0]).toEqual([
      '/app/document/test-stats/app1/saved-stats-api',
      {
        method: 'PUT',
        body: {
          targetFileType: 'api',
          total: 1,
          enabled: 1,
          passed: 1,
          failed: 0,
          skipped: 0,
          notRun: 0,
          lastStatus: 'passed',
        },
      },
    ]);
    expect(reloadFile).toHaveBeenCalledTimes(3);
    expect(container.writeFile).not.toHaveBeenCalled();
    expect(container.readFile).not.toHaveBeenCalled();
    expect(executeTestCaseMock).not.toHaveBeenCalled();
    reloadFile.mockRejectedValueOnce(new Error('dirty target'));
    await clickElement(container, 'button[aria-label="更新统计"]');
    await flushWorkbenchEffects();
    expect(container.textContent).toContain('dirty target');
    expect(
      request.mock.calls.filter(
        ([, options]) => (options as { method?: string })?.method === 'PUT',
      ),
    ).toHaveLength(1);
  });

  it('opens and refreshes native cases without cached reads, execution, saves or statistics PUT', async () => {
    const target: TestTargetFile = { id: 'api-native', name: 'Native API', fileType: 'api' };
    const first = createCase(target, { kind: 'api-static', checks: ['graph'] });
    const second = {
      ...first,
      caseId: 'native-runtime',
      name: 'Native runtime',
      content: { kind: 'api' as const },
    };
    const native = {
      id: target.id,
      type: 'api-gateway',
      nodes: [{ id: 'fresh' }],
      edges: [],
      tests: [first, second],
    };
    const reloadFile = vi.fn(async () => native);
    const backendRequest = vi.fn(async () => ({}));
    const container = await renderWorkbench({
      target,
      testCase: first,
      fileContent: { tests: [] },
      reloadFile,
      backendRequest,
    });
    await flushWorkbenchEffects();
    expect(container.store.getState().casesByTarget[target.id]?.map((item) => item.caseId)).toEqual(
      [first.caseId, second.caseId],
    );
    expect(reloadFile).toHaveBeenCalledExactlyOnceWith(target.id);
    expect(container.readFile).not.toHaveBeenCalled();
    await clickElement(container, 'button[aria-label="刷新用例"]');
    await flushWorkbenchEffects();
    expect(reloadFile.mock.calls).toEqual([[target.id], [target.id]]);
    expect(container.store.getState().caseStatsByTarget[target.id]?.total).toBe(2);
    expect(backendRequest).not.toHaveBeenCalled();
    expect(container.writeFile).not.toHaveBeenCalled();
    expect(executeTestCaseMock).not.toHaveBeenCalled();
  });

  it('preserves loaded cases and stats when native refresh fails or returns malformed tests', async () => {
    const target: TestTargetFile = { id: 'api-protected', name: 'Protected API', fileType: 'api' };
    const testCase = createCase(target, { kind: 'api-static', checks: ['graph'] });
    const reloadFile = vi.fn(async () => ({ tests: [testCase] }));
    const backendRequest = vi.fn(async () => ({}));
    const container = await renderWorkbench({
      target,
      testCase,
      fileContent: { tests: [] },
      reloadFile,
      backendRequest,
    });
    await flushWorkbenchEffects();
    reloadFile.mockRejectedValueOnce(new Error('Pending local content was preserved.'));
    await clickElement(container, 'button[aria-label="刷新用例"]');
    await flushWorkbenchEffects();
    expect(container.store.getState().caseLoadStateByTarget[target.id]).toBe('failed');
    expect(container.store.getState().casesByTarget[target.id]?.map((item) => item.caseId)).toEqual(
      [testCase.caseId],
    );
    expect(container.store.getState().caseStatsByTarget[target.id]?.total).toBe(1);
    expect(container.textContent).toContain('Pending local content was preserved.');
    reloadFile.mockResolvedValueOnce({ tests: { malformed: true } } as never);
    await clickElement(container, 'button[aria-label="刷新用例"]');
    await flushWorkbenchEffects();
    expect(container.store.getState().caseLoadStateByTarget[target.id]).toBe('failed');
    expect(container.store.getState().casesByTarget[target.id]).toHaveLength(1);
    expect(container.store.getState().caseStatsByTarget[target.id]?.total).toBe(1);
    expect(backendRequest).not.toHaveBeenCalled();
    expect(container.readFile).not.toHaveBeenCalled();
    expect(container.writeFile).not.toHaveBeenCalled();
    expect(executeTestCaseMock).not.toHaveBeenCalled();
  });

  it('opening a page and editing its case never executes page lifecycle or a test', async () => {
    const target: TestTargetFile = { id: 'idle-page', name: 'Idle page', fileType: 'page' };
    const testCase = createCase(target, {
      kind: 'page',
      steps: [{ type: 'assertVisible', locator: { nodeId: 'idle-button' } }],
    });
    const container = await renderWorkbench({
      target,
      testCase,
      fileContent: {
        tests: [testCase],
        body: { id: 'idle-button', component: 'Button', children: 'Idle' },
        lifecycle: { onLoad: [{ type: 'callGateway', gatewayFileId: 'business-api' }] },
      },
    });
    expect(executeTestCaseMock).not.toHaveBeenCalled();
    await expandDetails(container);
    const textarea = container.querySelector<HTMLTextAreaElement>('textarea:not([readonly])');
    expect(textarea).toBeTruthy();
    await act(async () => {
      changeTextareaValue(textarea!, JSON.stringify(testCase.content));
    });
    expect(executeTestCaseMock).not.toHaveBeenCalled();
    expect(container.writeFile).not.toHaveBeenCalled();
  });
  it('shows API result-card summary with input, actual output and assertion rows', async () => {
    const target: TestTargetFile = {
      id: 'api-1',
      name: '空白证申请查询',
      fileType: 'api',
      path: '/api/list.api.json',
    };
    const response = { code: 0, data: { total: 0, list: [] } };
    const testCase = createCase(target, {
      kind: 'api',
      executionMode: 'sandbox',
      method: 'GET',
      path: '/api/list',
      query: { pageNo: 1, pageSize: 15 },
      expected: { status: 200, response },
      assertions: [
        { target: 'status', operator: 'equals', expected: 200 },
        { target: '$.data', operator: 'exists' },
        { target: '$.data.list', operator: 'typeOf', expected: 'array' },
      ],
    });
    const result: TestRunResult = {
      status: 'passed',
      duration: 18,
      logs: [{ level: 'info', message: '开始执行接口用例', timestamp: '2026-06-26T10:00:00.000Z' }],
      requestLogs: [{ method: 'GET', path: '/api/list', status: 200, response, duration: 12 }],
      assertionResults: [
        {
          name: 'status',
          target: 'status',
          operator: 'equals',
          passed: true,
          expected: 200,
          actual: 200,
        },
        {
          name: '$.data',
          target: '$.data',
          operator: 'exists',
          passed: true,
          expected: undefined,
          actual: response.data,
        },
        {
          name: '$.data.list',
          target: '$.data.list',
          operator: 'typeOf',
          passed: true,
          expected: 'array',
          actual: 'array',
        },
      ],
      snapshot: response,
    };

    const container = await renderWorkbench({ target, testCase, result });
    expect(container.querySelector('.test-center-assertion-table')).toBeNull();
    await expandDetails(container);
    const text = container.textContent ?? '';
    const headerSummary = container.querySelector<HTMLElement>('.test-center-result-card');

    expect(text).not.toContain('通过率');
    expect(text).not.toContain('断言数');
    expect(text).not.toContain('响应时间');
    expect(text).not.toContain('执行耗时');
    expect(headerSummary?.textContent).toContain('通过');
    expect(headerSummary?.textContent).toContain('100%');
    expect(headerSummary?.textContent).toContain('3 断言');
    expect(headerSummary?.textContent).toContain('12 ms');
    expect(headerSummary?.textContent).toContain('18 ms');
    expect(headerSummary?.textContent).toContain('2026-06-26');
    expect(headerSummary?.textContent).toContain('执行模式：Sandbox 本地模拟');
    expect(text).toContain('输入参数（JSON）');
    expect(text).toContain('实际结果 Actual');
    expect(text).toContain('字段路径');
    expect(text).toContain('实际');
    expect(container.querySelector('[aria-label="断言结果列表"]')).toBeTruthy();
    expect(text).toContain('运行日志');
    expect(text).toContain('$.data.list');
    expect(text).toContain('预期结果 Expected');
    expect(text).toContain('预期结果 vs 实际结果');
    expect(container.querySelector('.test-center-top-row')).toBeTruthy();
    expect(container.querySelector('.test-center-io-row')).toBeNull();
    expect(container.querySelector('.test-center-io-compare')).toBeTruthy();
    expect(container.querySelector('button[aria-label="展开输入参数和执行结果"]')).toBeNull();
    expect(container.querySelector('button[aria-label="展开预期和实际结果"]')).toBeNull();
    expect(text).toContain('断言明细');
    expect(container.querySelector('.test-center-inline-json')?.textContent).toContain(
      '"total": 0',
    );
    const runLogTable = container.querySelector<HTMLElement>('.test-center-run-log-table');
    expect(runLogTable?.textContent).toContain('时间');
    expect(runLogTable?.textContent).toContain('级别');
    expect(runLogTable?.textContent).toContain('日志内容');
    const loggedTime = new Date(result.logs[0]!.timestamp).toLocaleTimeString('en-GB', {
      hour12: false,
    });
    expect(runLogTable?.textContent).toContain(loggedTime);
    expect(runLogTable?.querySelector('time')?.dateTime).toBe(result.logs[0]!.timestamp);
    expect(runLogTable?.textContent).toContain(result.logs[0]!.message);
    const textareas = Array.from(container.querySelectorAll('textarea'));
    expect(textareas[0]?.value).toContain('"pageNo": 1');
    expect(textareas[0]?.value).not.toContain('"method"');
    expect(textareas[0]?.value).not.toContain('"path"');
    expect(textareas[0]?.value).not.toContain('"executionMode"');
    expect(textareas.some((item) => item.value.includes('"code": 0'))).toBe(true);
  });

  it('shows dynamic and static check type badges in the case list', async () => {
    const target: TestTargetFile = {
      id: 'api-kind-badge',
      name: '采购批次详情',
      fileType: 'api',
      path: '/api/detail.api.json',
    };
    const dynamicCase: TestCaseDraft = {
      ...createCase(target, {
        kind: 'api',
        executionMode: 'remoteDebug',
        method: 'GET',
        path: '/oil/purchase-batch/detail',
        query: { id: 900000050004 },
        assertions: [{ target: '$.data', operator: 'exists' }],
      }),
      name: '存在主键详情',
      source: 'ai',
      tags: ['ai'],
    };
    const staticCase: TestCaseDraft = {
      ...dynamicCase,
      caseId: 'case-api-kind-badge-static',
      name: '静态结构检查',
      content: {
        kind: 'api-static',
        validatorVersion: 1,
        checks: ['graph'],
      },
    };

    const container = await renderWorkbench({
      target,
      testCase: dynamicCase,
      testCases: [dynamicCase, staticCase],
    });
    const badges = Array.from(
      container.querySelectorAll<HTMLElement>('.test-center-case-type-badge'),
    );

    expect(badges.map((item) => item.textContent)).toEqual(['接口动态测试', '接口静态检查']);
    expect(badges[0]?.classList.contains('is-dynamic')).toBe(true);
    expect(badges[1]?.classList.contains('is-static')).toBe(true);
  });

  it('shows configured assertions before the case is executed', async () => {
    const target: TestTargetFile = {
      id: 'api-unexecuted',
      name: '未执行接口',
      fileType: 'api',
      path: '/api/unexecuted.api.json',
    };
    const testCase = createCase(target, {
      kind: 'api',
      executionMode: 'sandbox',
      method: 'GET',
      path: '/api/unexecuted',
      query: { pageNo: 1 },
      assertions: [
        { target: '$.code', operator: 'equals', expected: 0 },
        { target: '$.data.list', operator: 'typeOf', expected: 'array' },
      ],
    });

    const container = await renderWorkbench({ target, testCase });
    const storedBefore = JSON.stringify(container.store.getState().casesByTarget[target.id]);
    expect(container.store.getState().resultsByCaseId[testCase.caseId]).toBeUndefined();
    await expandDetails(container);
    const text = container.textContent ?? '';
    const headerSummary = container.querySelector<HTMLElement>('.test-center-result-card');

    expect(headerSummary?.textContent).toContain('未执行');
    expect(headerSummary?.textContent).toContain('2 断言');
    expect(text).toContain('$.code');
    expect(text).toContain('$.data.list');
    expect(text).toContain('值相等');
    expect(text).toContain('类型正确');
    expect(text).toContain('未执行');
    const rows = container.querySelectorAll('.test-center-assertion-table-row');
    expect(rows).toHaveLength(2);
    expect([...rows].every((row) => row.classList.contains('is-pending'))).toBe(true);
    expect([...rows].map((row) => row.children[3]?.textContent)).toEqual(['-', '-']);
    expect(container.store.getState().resultsByCaseId[testCase.caseId]).toBeUndefined();
    expect(JSON.stringify(container.store.getState().casesByTarget[target.id])).toBe(storedBefore);
    expect(container.writeFile).not.toHaveBeenCalled();
    expect(executeTestCaseMock).not.toHaveBeenCalled();
    const executed: TestRunResult = {
      status: 'failed',
      duration: 7,
      logs: [],
      requestLogs: [],
      assertionResults: [
        {
          name: '$.code',
          target: '$.code',
          operator: 'equals',
          expected: 0,
          actual: 0,
          passed: true,
        },
        {
          name: '$.data.list',
          target: '$.data.list',
          operator: 'typeOf',
          expected: 'array',
          actual: 'object',
          passed: false,
          message: '真实执行结果原文',
        },
      ],
      snapshot: { code: 0, data: { list: { id: 1 } } },
    };
    executeTestCaseMock.mockResolvedValueOnce(executed);
    await clickElement(container, 'button[aria-label="执行当前用例"]');
    await flushWorkbenchEffects();
    expect(executeTestCaseMock).toHaveBeenCalledTimes(1);
    expect(executeTestCaseMock.mock.calls[0]?.[0]?.testCase.content).toEqual(testCase.content);
    expect(container.querySelectorAll('.test-center-assertion-table-row.is-pending')).toHaveLength(
      0,
    );
    await expandDetails(container);
    expect(container.querySelectorAll('.test-center-assertion-table-row')).toHaveLength(2);
    expect(
      container.querySelector('.test-center-assertion-table-row.is-failed')?.textContent,
    ).toContain('真实执行结果原文');
    expect(container.querySelector('.test-center-result-card')?.textContent).toContain('50%');
    expect(container.writeFile).toHaveBeenCalledTimes(1);
    const saved = container.writeFile.mock.calls[0]?.[1] as { tests: TestCaseDraft[] };
    expect(saved.tests[0]?.lastRun).toEqual(executed);
    expect(saved.tests[0]?.content).toEqual(testCase.content);
  });

  it('resizes API panels with drag separators', async () => {
    const target: TestTargetFile = {
      id: 'api-resize',
      name: '可拖动接口',
      fileType: 'api',
      path: '/api/resize.api.json',
    };
    const response = { code: 0, data: { total: 1, list: [{ id: 1 }] } };
    const testCase = createCase(target, {
      kind: 'api',
      executionMode: 'sandbox',
      method: 'GET',
      path: '/api/resize',
      query: { pageNo: 1, pageSize: 15 },
      expected: { status: 200, response },
      assertions: [{ target: '$.data.list', operator: 'typeOf', expected: 'array' }],
    });
    const result: TestRunResult = {
      status: 'passed',
      duration: 18,
      logs: [{ level: 'info', message: '开始执行接口用例', timestamp: '2026-06-26T10:00:00.000Z' }],
      requestLogs: [{ method: 'GET', path: '/api/resize', status: 200, response, duration: 12 }],
      assertionResults: [
        {
          name: '$.data.list',
          target: '$.data.list',
          operator: 'typeOf',
          passed: true,
          expected: 'array',
          actual: 'array',
        },
      ],
      snapshot: response,
    };

    const container = await renderWorkbench({ target, testCase, result });
    const workbench = container.querySelector<HTMLElement>('.test-center-workbench')!;
    const layout = container.querySelector<HTMLElement>('.test-center-detail-grid')!;

    await dragSeparator(container, '调整用例目录宽度', { x: 340, y: 160 }, { x: 380, y: 160 });
    expect(workbench.style.getPropertyValue('--test-center-case-width')).toBe('380px');
    expect(container.querySelector('[aria-label="调整输入和执行结果宽度"]')).toBeNull();

    await dragSeparator(container, '调整顶部区域高度', { x: 500, y: 220 }, { x: 500, y: 280 });
    expect(layout.style.getPropertyValue('--test-center-top-height')).toBe('280px');

    const comparison = container.querySelector<HTMLElement>('.test-center-io-compare')!;
    vi.spyOn(comparison, 'getBoundingClientRect').mockReturnValue({ width: 1012 } as DOMRect);
    await dragSeparator(
      container,
      '调整预期和实际结果宽度',
      { x: 600, y: 520 },
      { x: 720, y: 520 },
    );
    expect(layout.style.getPropertyValue('--test-center-compare-left')).toBe('0.62');

    expect(layout.classList.contains('test-center-detail-grid--details-open')).toBe(false);
    expect(container.querySelector('[aria-label="调整断言区域高度"]')).toBeNull();
    await expandDetails(container);
    expect(layout.classList.contains('test-center-detail-grid--details-open')).toBe(true);
    await dragSeparator(container, '调整断言区域高度', { x: 500, y: 600 }, { x: 500, y: 540 });
    expect(layout.style.getPropertyValue('--test-center-assertion-height')).toBe('276px');
    expect(layout.style.getPropertyValue('--test-center-compare-height')).toBe('');
  });

  it('shows actual output area when expected.response is missing', async () => {
    const target: TestTargetFile = {
      id: 'api-2',
      name: '查询接口',
      fileType: 'api',
      path: '/api/query.api.json',
    };
    const testCase = createCase(target, {
      kind: 'api',
      executionMode: 'sandbox',
      method: 'GET',
      path: '/api/query',
      expected: { status: 200 },
      assertions: [{ target: '$.data.list', operator: 'typeOf', expected: 'array' }],
    });
    const result: TestRunResult = {
      status: 'passed',
      duration: 8,
      logs: [],
      requestLogs: [
        {
          method: 'GET',
          path: '/api/query',
          status: 200,
          response: { code: 0, data: { list: [] } },
          duration: 8,
        },
      ],
      assertionResults: [
        {
          name: '$.data.list',
          target: '$.data.list',
          operator: 'typeOf',
          passed: true,
          expected: 'array',
          actual: 'array',
        },
      ],
      snapshot: { code: 0, data: { list: [] } },
    };

    const container = await renderWorkbench({ target, testCase, result });

    expect(container.textContent).toContain('预期结果 Expected');
    expect(container.textContent).toContain('实际结果 Actual');
    const panes = container.querySelectorAll('.test-center-json-pane');
    const expectedEditor = panes[0]!.querySelector('textarea')!;
    const actualEditor = panes[1]!.querySelector('textarea')!;
    expect(expectedEditor.readOnly).toBe(false);
    expect(expectedEditor.value).toBe('');
    expect(actualEditor.readOnly).toBe(true);
    expect(JSON.parse(actualEditor.value)).toEqual(result.snapshot);
    expect(container.writeFile).not.toHaveBeenCalled();
    expect(
      Array.from(container.querySelectorAll('textarea')).some((item) =>
        item.value.includes('"list": []'),
      ),
    ).toBe(true);
  });

  it('shows failed assertion details with expected and actual values', async () => {
    const target: TestTargetFile = {
      id: 'api-3',
      name: '失败接口',
      fileType: 'api',
      path: '/api/fail.api.json',
    };
    const testCase = createCase(target, {
      kind: 'api',
      executionMode: 'sandbox',
      method: 'GET',
      path: '/api/fail',
      assertions: [{ target: '$.data.list', operator: 'typeOf', expected: 'array' }],
    });
    const result: TestRunResult = {
      status: 'failed',
      duration: 5,
      logs: [],
      requestLogs: [
        {
          method: 'GET',
          path: '/api/fail',
          status: 200,
          response: { code: 0, data: { list: { id: 1 } } },
          duration: 5,
        },
      ],
      assertionResults: [
        {
          name: '$.data.list',
          target: '$.data.list',
          operator: 'typeOf',
          passed: false,
          expected: 'array',
          actual: 'object',
          message: '$.data.list 类型断言失败，期望 array，实际 object',
        },
      ],
      snapshot: { code: 0, data: { list: { id: 1 } } },
    };

    const container = await renderWorkbench({ target, testCase, result });
    const text = container.textContent ?? '';
    expect(container.querySelector('.test-center-assertion-table-row')).toBeNull();
    await expandDetails(container);
    const expandedText = container.textContent ?? '';

    expect(text).toContain('失败');
    expect(expandedText).toContain('array');
    expect(expandedText).toContain('object');
    expect(expandedText).toContain('$.data.list 类型断言失败，期望 array，实际 object');
    const row = container.querySelector('.test-center-assertion-table-row.is-failed')!;
    expect(row.children[2]?.textContent).toBe('array');
    expect(row.children[3]?.textContent).toBe('object');
    await clickElement(container, '.test-center-detail-toggle');
    expect(container.querySelector('.test-center-assertion-table-row')).toBeNull();
    expect(
      container.querySelector('.test-center-detail-toggle')?.getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('saves GET input JSON back to query', async () => {
    const target: TestTargetFile = {
      id: 'api-4',
      name: 'GET 接口',
      fileType: 'api',
      path: '/api/get.api.json',
    };
    const testCase = createCase(target, {
      kind: 'api',
      executionMode: 'sandbox',
      method: 'GET',
      path: '/api/get',
      query: { pageNo: 1 },
      expected: { status: 200, response: { code: 0 } },
      assertions: [],
    });

    const container = await renderWorkbench({ target, testCase });
    const inputEditor = container.querySelectorAll('textarea')[0]!;
    await act(async () => {
      changeTextareaValue(inputEditor, '{ "pageNo": 2, "pageSize": 10 }');
    });
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="保存用例"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    const saved = container.writeFile.mock.calls.at(-1)?.[1] as { tests?: TestCaseDraft[] };
    const content = saved.tests?.[0]?.content as ApiTestCaseContent;
    expect(content.query).toEqual({ pageNo: 2, pageSize: 10 });
    expect(content.body).toBeUndefined();
  });

  it('saves POST input JSON back to body and keeps existing expected.response', async () => {
    const target: TestTargetFile = {
      id: 'api-5',
      name: 'POST 接口',
      fileType: 'api',
      path: '/api/post.api.json',
    };
    const testCase = createCase(target, {
      kind: 'api',
      executionMode: 'sandbox',
      method: 'POST',
      path: '/api/post',
      body: { name: '旧值' },
      expected: { status: 200, response: { code: 0, data: { name: '旧值' } } },
      assertions: [],
    });

    const container = await renderWorkbench({ target, testCase });
    const textareas = container.querySelectorAll('textarea');
    await act(async () => {
      changeTextareaValue(textareas[0]!, '{ "name": "新值" }');
    });
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="保存用例"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    const saved = container.writeFile.mock.calls.at(-1)?.[1] as { tests?: TestCaseDraft[] };
    const content = saved.tests?.[0]?.content as ApiTestCaseContent;
    expect(content.body).toEqual({ name: '新值' });
    expect(content.query).toBeUndefined();
    expect(content.expected?.status).toBe(200);
    expect(content.expected?.response).toEqual({ code: 0, data: { name: '旧值' } });
  });

  it('saves lifecycle input JSON back to steps and cleanupSteps', async () => {
    const target: TestTargetFile = {
      id: 'api-lifecycle',
      name: '生命周期接口',
      fileType: 'api',
      path: '/api/lifecycle.api.json',
    };
    const testCase = createCase(target, {
      kind: 'api',
      executionMode: 'remoteDebug',
      method: 'POST',
      path: '/api/save',
      steps: [
        {
          id: 'create',
          name: '创建',
          method: 'POST',
          path: '/api/save',
          body: { code: 'AI_TEST_001' },
        },
      ],
      cleanupSteps: [
        {
          id: 'cleanup',
          name: '清理',
          method: 'DELETE',
          path: '/api/delete',
          query: { id: '{{createdId}}' },
        },
      ],
      expected: { status: 200, response: { code: 0 } },
      assertions: [],
    });

    const container = await renderWorkbench({ target, testCase });
    const inputEditor = container.querySelectorAll('textarea')[0]!;
    expect(inputEditor.value).toContain('cleanupSteps');
    await act(async () => {
      changeTextareaValue(
        inputEditor,
        JSON.stringify(
          {
            steps: [
              {
                id: 'create',
                method: 'POST',
                path: '/api/save',
                body: { code: 'AI_TEST_002' },
              },
            ],
            cleanupSteps: [
              {
                id: 'cleanup',
                method: 'DELETE',
                path: '/api/delete',
                query: { id: '{{createdId}}' },
              },
            ],
          },
          null,
          2,
        ),
      );
    });
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="保存用例"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    const saved = container.writeFile.mock.calls.at(-1)?.[1] as { tests?: TestCaseDraft[] };
    const content = saved.tests?.[0]?.content as ApiTestCaseContent;
    expect(content.steps?.[0]?.body).toEqual({ code: 'AI_TEST_002' });
    expect(content.cleanupSteps?.[0]?.query).toEqual({ id: '{{createdId}}' });
    expect(content.expected?.response).toEqual({ code: 0 });
  });

  it('keeps the page preview path outside the API output comparison', async () => {
    const target: TestTargetFile = {
      id: 'page-1',
      name: '查询页面',
      fileType: 'page',
      path: '/page/query.page.json',
    };
    const testCase = createCase(target, {
      kind: 'page',
      steps: [{ type: 'assertVisible', locator: { css: '[data-shenbi-node-id]' } }],
    });

    const container = await renderWorkbench({
      target,
      testCase,
      fileContent: {
        body: { id: 'root', component: 'Container', props: { children: '页面根节点' } },
        tests: [testCase],
      },
    });
    const text = container.textContent ?? '';

    expect(text).toContain('页面运行预览');
    expect(text).not.toContain('预期结果 vs 实际结果');
  });

  it('provides real create, preset, refresh and batch actions without writing when creation is cancelled', async () => {
    const target: TestTargetFile = {
      id: 'api-actions',
      name: '操作接口',
      fileType: 'api',
      path: '/api/actions.api.json',
    };
    const testCase = createCase(target, {
      kind: 'api',
      executionMode: 'sandbox',
      method: 'GET',
      path: '/api/actions',
      assertions: [],
    });

    const container = await renderWorkbench({ target, testCase });

    expect(container.querySelector('button[aria-label="新增用例"]')).toBeTruthy();
    expect(container.querySelector('button[aria-label="重新生成预置用例"]')).toBeTruthy();
    expect(container.querySelector('button[aria-label="刷新用例"]')).toBeTruthy();
    expect(container.querySelector('button[aria-label="批量执行启用用例"]')).toBeTruthy();
    await clickElement(container, 'button[aria-label="新增用例"]');
    expect(container.querySelector('[role="dialog"]')).toBeTruthy();
    await clickElement(container, 'button[aria-label="关闭新增用例"]');
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.writeFile).not.toHaveBeenCalled();
    expect(container.store.getState().casesByTarget[target.id]?.map((item) => item.caseId)).toEqual(
      [testCase.caseId],
    );
    const readsBeforeRefresh = container.readFile.mock.calls.length;
    await clickElement(container, 'button[aria-label="刷新用例"]');
    await flushWorkbenchEffects();
    expect(container.readFile.mock.calls.length).toBeGreaterThan(readsBeforeRefresh);
    expect(
      container.readFile.mock.calls
        .slice(readsBeforeRefresh)
        .every(([fileId]) => fileId === target.id),
    ).toBe(true);
    expect(container.writeFile).not.toHaveBeenCalled();
    expect(container.store.getState().casesByTarget[target.id]?.map((item) => item.caseId)).toEqual(
      [testCase.caseId],
    );
  });

  it('makes current-file batch execution visible by selecting each enabled case', async () => {
    const target: TestTargetFile = {
      id: 'api-local-batch',
      name: '当前文件批量接口',
      fileType: 'api',
      path: '/api/local-batch.api.json',
    };
    const first = createCase(target, { kind: 'api', path: '/api/local-batch' });
    const second: TestCaseDraft = {
      ...createCase(target, { kind: 'api', path: '/api/local-batch/second' }),
      caseId: 'case-local-second',
      name: '第二个用例',
    };
    const disabled: TestCaseDraft = {
      ...createCase(target, { kind: 'api', path: '/api/local-batch/disabled' }),
      caseId: 'case-local-disabled',
      name: '禁用用例',
      enabled: false,
    };
    executeTestCaseMock.mockResolvedValue(createRunResult('passed'));

    const container = await renderWorkbench({
      target,
      testCase: first,
      testCases: [first, second, disabled],
    });
    const runButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="批量执行启用用例"]',
    );
    expect(runButton).toBeTruthy();

    await act(async () => {
      runButton?.click();
      await Promise.resolve();
    });
    await flushWorkbenchEffects();

    expect(executeTestCaseMock).toHaveBeenCalledTimes(2);
    expect(executeTestCaseMock.mock.calls.map((call) => call[0].testCase.caseId)).toEqual([
      first.caseId,
      second.caseId,
    ]);
    expect(container.store.getState().activeCaseIdByTarget[target.id]).toBe(second.caseId);
  });

  it('clears old target results before current-file batch execution starts', async () => {
    const target: TestTargetFile = {
      id: 'api-local-clear',
      name: '清理旧结果接口',
      fileType: 'api',
      path: '/api/local-clear.api.json',
    };
    const first = {
      ...createCase(target, { kind: 'api', path: '/api/local-clear' }),
      lastRun: createRunResult('passed'),
    };
    const disabled: TestCaseDraft = {
      ...createCase(target, { kind: 'api', path: '/api/local-clear/disabled' }),
      caseId: 'case-local-clear-disabled',
      name: '禁用但有旧结果',
      enabled: false,
      lastRun: createRunResult('passed'),
    };
    let resolveRun: ((value: TestRunResult) => void) | undefined;
    executeTestCaseMock.mockImplementationOnce(
      () =>
        new Promise<TestRunResult>((resolve) => {
          resolveRun = resolve;
        }),
    );

    const container = await renderWorkbench({
      target,
      testCase: first,
      testCases: [first, disabled],
      result: createRunResult('passed'),
    });
    const runButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="批量执行启用用例"]',
    );

    await act(async () => {
      runButton?.click();
      await Promise.resolve();
    });
    await flushWorkbenchEffects(2);

    const state = container.store.getState();
    expect(state.resultsByCaseId[first.caseId]).toBeUndefined();
    expect(state.casesByTarget[target.id]?.map((item) => item.lastRun)).toEqual([
      undefined,
      undefined,
    ]);
    expect(container.writeFile).toHaveBeenCalledWith(
      target.id,
      expect.objectContaining({
        tests: expect.arrayContaining([
          expect.not.objectContaining({ lastRun: expect.anything() }),
        ]),
      }),
    );

    await act(async () => {
      resolveRun?.(createRunResult('passed'));
      await Promise.resolve();
    });
    await flushWorkbenchEffects();
  });

  it('runs global batch cases in enabled order and skips disabled cases', async () => {
    const target: TestTargetFile = {
      id: 'api-global',
      name: '批量接口',
      fileType: 'api',
      path: '/api/global.api.json',
    };
    const first = createCase(target, { kind: 'api', path: '/api/global' });
    const second: TestCaseDraft = {
      ...createCase(target, { kind: 'api', path: '/api/global/second' }),
      caseId: 'case-second',
      name: '第二个用例',
    };
    const disabled: TestCaseDraft = {
      ...createCase(target, { kind: 'api', path: '/api/global/disabled' }),
      caseId: 'case-disabled',
      name: '禁用用例',
      enabled: false,
    };
    executeTestCaseMock.mockImplementation(async ({ testCase }: { testCase: TestCaseDraft }) =>
      createRunResult(testCase.caseId === 'case-second' ? 'failed' : 'passed'),
    );

    const container = await renderWorkbench({
      target,
      testCase: first,
      testCases: [first, second, disabled],
    });
    const store = container.store;

    await act(async () => {
      store.startGlobalRun({ targetIds: [target.id], total: 2 });
      await Promise.resolve();
    });
    await flushWorkbenchEffects();

    expect(executeTestCaseMock).toHaveBeenCalledTimes(2);
    expect(executeTestCaseMock.mock.calls.map((call) => call[0].testCase.caseId)).toEqual([
      first.caseId,
      second.caseId,
    ]);
    expect(store.getState().globalRun).toMatchObject({
      status: 'completed',
      completed: 2,
      passed: 1,
      failed: 1,
      skipped: 0,
    });
  });

  it('clears old target results before a global batch starts that target', async () => {
    const target: TestTargetFile = {
      id: 'api-global-clear',
      name: '全局清理接口',
      fileType: 'api',
      path: '/api/global-clear.api.json',
    };
    const first = {
      ...createCase(target, { kind: 'api', path: '/api/global-clear' }),
      lastRun: createRunResult('passed'),
    };
    let resolveRun: ((value: TestRunResult) => void) | undefined;
    executeTestCaseMock.mockImplementationOnce(
      () =>
        new Promise<TestRunResult>((resolve) => {
          resolveRun = resolve;
        }),
    );

    const container = await renderWorkbench({
      target,
      testCase: first,
      testCases: [first],
      result: createRunResult('passed'),
    });
    const store = container.store;

    await act(async () => {
      store.startGlobalRun({ targetIds: [target.id], total: 1 });
      await Promise.resolve();
    });
    await flushWorkbenchEffects(2);

    expect(store.getState().resultsByCaseId[first.caseId]).toBeUndefined();
    expect(store.getState().casesByTarget[target.id]?.[0]?.lastRun).toBeUndefined();

    await act(async () => {
      resolveRun?.(createRunResult('passed'));
      await Promise.resolve();
    });
    await flushWorkbenchEffects();
  });

  it('reconciles stale global total estimates when target cases are loaded', async () => {
    const target: TestTargetFile = {
      id: 'api-global-stale-total',
      name: '统计偏旧接口',
      fileType: 'api',
      path: '/api/global-stale-total.api.json',
    };
    const dynamicCase = createCase(target, { kind: 'api', path: '/api/global-stale-total' });
    const staticCase: TestCaseDraft = {
      ...createCase(target, { kind: 'api-static', checks: ['graph'] }),
      caseId: 'case-static-stale-total',
      name: '静态结构检查',
    };
    executeTestCaseMock.mockResolvedValue(createRunResult('passed'));

    const container = await renderWorkbench({
      target,
      testCase: dynamicCase,
      testCases: [dynamicCase, staticCase],
    });
    const store = container.store;

    await act(async () => {
      store.startGlobalRun({
        targetIds: [target.id],
        total: 5,
        targetEnabledCounts: { [target.id]: 5 },
      });
      await Promise.resolve();
    });
    await flushWorkbenchEffects();

    expect(executeTestCaseMock).toHaveBeenCalledTimes(2);
    expect(store.getState().globalRun).toMatchObject({
      status: 'completed',
      total: 2,
      completed: 2,
      passed: 2,
    });
  });

  it('pauses a global batch run after the current case finishes and resumes later', async () => {
    const target: TestTargetFile = {
      id: 'api-global-pause',
      name: '暂停接口',
      fileType: 'api',
      path: '/api/global-pause.api.json',
    };
    const first = createCase(target, { kind: 'api', path: '/api/global-pause' });
    const second: TestCaseDraft = {
      ...createCase(target, { kind: 'api', path: '/api/global-pause/second' }),
      caseId: 'case-pause-second',
      name: '暂停后继续',
    };
    let resolveFirst: ((value: TestRunResult) => void) | undefined;
    executeTestCaseMock
      .mockImplementationOnce(
        () =>
          new Promise<TestRunResult>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValue(createRunResult('passed'));

    const container = await renderWorkbench({
      target,
      testCase: first,
      testCases: [first, second],
    });
    const store = container.store;

    await act(async () => {
      store.startGlobalRun({ targetIds: [target.id], total: 2 });
      await Promise.resolve();
    });
    await flushWorkbenchEffects(2);
    expect(executeTestCaseMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      store.pauseGlobalRun();
      resolveFirst?.(createRunResult('passed'));
      await Promise.resolve();
    });
    await flushWorkbenchEffects();

    expect(store.getState().globalRun).toMatchObject({
      status: 'paused',
      completed: 1,
      passed: 1,
    });
    expect(executeTestCaseMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      store.resumeGlobalRun();
      await Promise.resolve();
    });
    await flushWorkbenchEffects();

    expect(executeTestCaseMock).toHaveBeenCalledTimes(2);
    expect(store.getState().globalRun.status).toBe('completed');
  });

  it('stops a global batch run after the current case finishes without starting the next case', async () => {
    const target: TestTargetFile = {
      id: 'api-global-stop',
      name: '停止接口',
      fileType: 'api',
      path: '/api/global-stop.api.json',
    };
    const first = createCase(target, { kind: 'api', path: '/api/global-stop' });
    const second: TestCaseDraft = {
      ...createCase(target, { kind: 'api', path: '/api/global-stop/second' }),
      caseId: 'case-stop-second',
      name: '停止后不执行',
    };
    let resolveFirst: ((value: TestRunResult) => void) | undefined;
    executeTestCaseMock
      .mockImplementationOnce(
        () =>
          new Promise<TestRunResult>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValue(createRunResult('passed'));

    const container = await renderWorkbench({
      target,
      testCase: first,
      testCases: [first, second],
    });
    const store = container.store;

    await act(async () => {
      store.startGlobalRun({ targetIds: [target.id], total: 2 });
      await Promise.resolve();
    });
    await flushWorkbenchEffects(2);
    expect(executeTestCaseMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      store.stopGlobalRun();
      resolveFirst?.(createRunResult('passed'));
      await Promise.resolve();
    });
    await flushWorkbenchEffects();

    expect(executeTestCaseMock).toHaveBeenCalledTimes(1);
    expect(store.getState().globalRun).toMatchObject({
      status: 'stopped',
      completed: 1,
      passed: 1,
      currentTargetId: undefined,
      currentCaseId: undefined,
    });
  });

  it('selects the second case and deletes only the current case after confirmation', async () => {
    const target: TestTargetFile = {
      id: 'api-delete',
      name: '删除接口',
      fileType: 'api',
      path: '/api/delete.api.json',
    };
    const firstCase = createCase(target, {
      kind: 'api',
      executionMode: 'sandbox',
      method: 'GET',
      path: '/api/delete',
      assertions: [],
    });
    const secondCase: TestCaseDraft = {
      ...firstCase,
      caseId: 'case-api-delete-second',
      name: '分页边界',
    };
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    const container = await renderWorkbench({
      target,
      testCase: firstCase,
      testCases: [firstCase, secondCase],
    });

    const caseButtons = container.querySelectorAll('.test-center-case-item');
    expect(caseButtons).toHaveLength(2);
    await clickElement(container, '.test-center-case-item:nth-child(2)');
    expect(container.store.getState().activeCaseIdByTarget[target.id]).toBe(secondCase.caseId);
    expect(container.querySelector('.test-center-case-item.is-active')?.textContent).toContain(
      '分页边界',
    );
    await clickElement(container, 'button[aria-label="删除当前用例"]');
    await flushWorkbenchEffects();
    expect(confirmSpy).toHaveBeenCalledExactlyOnceWith('确定删除当前测试用例吗？');

    const saved = container.writeFile.mock.calls.at(-1)?.[1] as { tests?: TestCaseDraft[] };
    expect(saved.tests?.map((item) => item.caseId)).toEqual([firstCase.caseId]);
    expect(container.textContent).not.toContain('分页边界');
    expect(container.store.getState().activeCaseIdByTarget[target.id]).toBe(firstCase.caseId);
  });
});

describe('test case classification and safe display boundaries', () => {
  it.each([
    ['page', '页面动态测试', 'is-dynamic'],
    ['page-static', '页面静态检查', 'is-static'],
  ] as const)(
    'classifies %s in the case list without changing its saved source',
    async (kind, label, cssClass) => {
      const target: TestTargetFile = {
        id: `classification-${kind}`,
        name: '用户页面',
        fileType: 'page',
      };
      const testCase = createCase(
        target,
        kind === 'page'
          ? { kind, steps: [{ type: 'assertVisible', locator: { nodeId: 'root' } }] }
          : { kind, checks: ['schema'] },
      );
      const container = await renderWorkbench({ target, testCase });
      expect(container.querySelector('.test-center-case-type-badge')?.textContent).toBe(label);
      expect(container.querySelector(`.test-center-case-type-badge.${cssClass}`)).toBeTruthy();
      expect(container.querySelector('.test-center-case-meta')?.textContent).toContain('手工');
      expect(container.store.getState().casesByTarget[target.id]?.[0]?.source).toBe('manual');
      expect(container.writeFile).not.toHaveBeenCalled();
    },
  );

  it.each(['api-static', 'page-static'] as const)(
    'shows %s check results and logs without mounting a page preview',
    async (kind) => {
      const isApi = kind === 'api-static';
      const target: TestTargetFile = {
        id: `static-${kind}`,
        name: '用户检查对象',
        fileType: isApi ? 'api' : 'page',
      };
      const testCase = createCase(
        target,
        isApi
          ? { kind: 'api-static', checks: ['graph'] }
          : { kind: 'page-static', checks: ['schema'] },
      );
      const result: TestRunResult = {
        status: 'failed',
        duration: 9,
        requestLogs: [],
        logs: [
          {
            timestamp: '2026-06-26T10:00:01.000Z',
            level: 'warning',
            message: '检查日志原文 unchanged',
          },
        ],
        assertionResults: [
          {
            name: 'canonical check name',
            target: 'root',
            operator: 'equals',
            passed: false,
            expected: { valid: true },
            actual: { valid: false },
            message: '检查失败原文 unchanged',
          },
        ],
        snapshot: { canonical: 'validation snapshot' },
      };
      const container = await renderWorkbench({
        target,
        testCase,
        result,
        fileContent: { body: { id: 'root', component: 'Container' }, tests: [testCase] },
      });
      const stored = JSON.stringify(container.store.getState().casesByTarget[target.id]);
      const storedResult = container.store.getState().resultsByCaseId[testCase.caseId];
      const editor = container.querySelector('textarea')!;
      expect(container.querySelector('.test-center-preview-surface')).toBeNull();
      expect(container.querySelector('.test-center-io-compare')).toBeNull();
      expect(container.querySelector('.test-center-detail-grid--api')).toBeNull();
      expect(container.querySelector('.test-center-result-card')?.textContent).toContain(
        isApi ? '执行模式：接口静态检查' : '执行模式：页面静态检查',
      );
      await expandDetails(container);
      expect(
        container.querySelector('.test-center-assertion-table-row.is-failed')?.textContent,
      ).toContain('检查失败原文 unchanged');
      expect(container.querySelectorAll('.test-center-inline-json')).toHaveLength(2);
      expect(container.querySelector('.test-center-run-log-row')?.textContent).toContain(
        '检查日志原文 unchanged',
      );
      expect(
        container.querySelector('.test-center-run-log-row time')?.getAttribute('datetime'),
      ).toBe(result.logs[0]!.timestamp);
      await act(async () => {
        await changeLanguage('en-US');
      });
      expect(container.querySelector('textarea')).toBe(editor);
      expect(container.querySelector('.test-center-result-card')?.textContent).toContain(
        isApi ? 'Execution mode: API static check' : 'Execution mode: Page static check',
      );
      expect(container.querySelector('.test-center-case-type-badge')?.textContent).toBe(
        isApi ? 'API static check' : 'Page static check',
      );
      expect(container.querySelector('.test-center-assertion-message')?.textContent).toBe(
        '检查失败原文 unchanged',
      );
      expect(container.querySelector('.test-center-run-log-row')?.textContent).toContain(
        '检查日志原文 unchanged',
      );
      expect(
        container.querySelector('.test-center-detail-toggle')?.getAttribute('aria-expanded'),
      ).toBe('true');
      expect(container.store.getState().activeCaseIdByTarget[target.id]).toBe(testCase.caseId);
      expect(JSON.stringify(container.store.getState().casesByTarget[target.id])).toBe(stored);
      expect(container.store.getState().resultsByCaseId[testCase.caseId]).toBe(storedResult);
      expect(container.writeFile).not.toHaveBeenCalled();
      expect(executeTestCaseMock).not.toHaveBeenCalled();
    },
  );

  it('keeps static configured checks pending without manufacturing a run result', async () => {
    const target: TestTargetFile = { id: 'static-pending', name: '接口校验', fileType: 'api' };
    const testCase = createCase(target, { kind: 'api-static', checks: ['graph', 'ports'] });
    const container = await renderWorkbench({ target, testCase });
    expect(container.querySelector('.test-center-result-card')?.textContent).toContain('2 断言');
    await expandDetails(container);
    expect(container.querySelectorAll('.test-center-assertion-table-row.is-pending')).toHaveLength(
      2,
    );
    expect(container.querySelector('.test-center-assertion-table')?.textContent).toContain(
      '图结构',
    );
    expect(container.querySelector('.test-center-assertion-table')?.textContent).toContain(
      '端口连线',
    );
    expect(container.store.getState().resultsByCaseId[testCase.caseId]).toBeUndefined();
    expect(container.store.getState().casesByTarget[target.id]?.[0]?.content).toEqual(
      testCase.content,
    );
    expect(container.writeFile).not.toHaveBeenCalled();
  });

  it('retains the real page schema for presets when the selected case is static', async () => {
    const target: TestTargetFile = {
      id: 'static-page-presets',
      name: '页面预置输入',
      fileType: 'page',
    };
    const testCase = createCase(target, { kind: 'page-static', checks: ['schema'] });
    const schema = {
      body: {
        id: 'root',
        component: 'Container',
        children: [
          { id: 'business-button', component: 'Button', props: { children: '用户按钮正文' } },
        ],
      },
      tests: [testCase],
    };
    const container = await renderWorkbench({ target, testCase, fileContent: schema });
    expect(container.querySelector('.test-center-preview-surface')).toBeNull();
    await clickElement(container, 'button[aria-label="重新生成预置用例"]');
    await flushWorkbenchEffects();
    const saved = container.writeFile.mock.calls.at(-1)?.[1] as {
      body: unknown;
      tests: TestCaseDraft[];
    };
    expect(saved.body).toEqual(schema.body);
    expect(saved.tests.find((item) => item.caseId === testCase.caseId)?.content).toEqual(
      testCase.content,
    );
    const presets = saved.tests.filter((item) => item.source === 'preset');
    expect(
      presets.some(
        (item) =>
          item.content.kind === 'page' &&
          item.content.steps?.some((step) => step.locator?.nodeId === 'business-button'),
      ),
    ).toBe(true);
    for (const preset of presets) {
      expect(preset.content.kind).toBe('page');
      if (preset.content.kind === 'page') {
        expect(preset.content.schemaSnapshot?.body).toEqual(schema.body);
      }
    }
  });

  it('cancels deletion without changing the selected case, draft or statistics', async () => {
    const target: TestTargetFile = { id: 'cancel-delete', name: '取消删除', fileType: 'api' };
    const first = createCase(target, { kind: 'api', method: 'GET', query: { original: true } });
    const second = { ...first, caseId: 'cancel-delete-second', name: '第二个用户用例' };
    const container = await renderWorkbench({
      target,
      testCase: first,
      testCases: [first, second],
    });
    await clickElement(container, '.test-center-case-item:nth-child(2)');
    const cases = container.store.getState().casesByTarget[target.id];
    const stats = container.store.getState().caseStatsByTarget[target.id];
    const editor = container.querySelector('textarea')!;
    await act(async () => {
      changeTextareaValue(editor, '{"用户草稿":"保留"}');
    });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await clickElement(container, 'button[aria-label="删除当前用例"]');
    expect(confirm).toHaveBeenCalledExactlyOnceWith('确定删除当前测试用例吗？');
    expect(container.writeFile).not.toHaveBeenCalled();
    expect(container.store.getState().casesByTarget[target.id]).toBe(cases);
    expect(container.store.getState().caseStatsByTarget[target.id]).toBe(stats);
    expect(container.store.getState().activeCaseIdByTarget[target.id]).toBe(second.caseId);
    expect(editor.value).toBe('{"用户草稿":"保留"}');
  });

  it.each(['save', 'delete'] as const)(
    'preserves the selected case and edited JSON when %s persistence fails',
    async (action) => {
      const target: TestTargetFile = { id: `failed-${action}`, name: '写入失败', fileType: 'api' };
      const first = createCase(target, { kind: 'api', method: 'GET', query: { original: true } });
      const second = { ...first, caseId: `failed-${action}-second`, name: '第二个用户用例' };
      const container = await renderWorkbench({
        target,
        testCase: first,
        testCases: [first, second],
      });
      await clickElement(container, '.test-center-case-item:nth-child(2)');
      const cases = container.store.getState().casesByTarget[target.id];
      const stats = container.store.getState().caseStatsByTarget[target.id];
      const editor = container.querySelector('textarea')!;
      await act(async () => {
        changeTextareaValue(editor, '{"用户草稿":"保留"}');
      });
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
      container.writeFile.mockRejectedValueOnce(new Error('原始存储失败 unchanged'));
      await clickElement(
        container,
        action === 'save' ? 'button[aria-label="保存用例"]' : 'button[aria-label="删除当前用例"]',
      );
      await flushWorkbenchEffects();
      expect(container.writeFile).toHaveBeenCalledTimes(1);
      expect(confirm).toHaveBeenCalledTimes(action === 'delete' ? 1 : 0);
      expect(container.querySelector('.test-center-error')?.textContent).toContain(
        '原始存储失败 unchanged',
      );
      expect(container.store.getState().casesByTarget[target.id]).toBe(cases);
      expect(container.store.getState().caseStatsByTarget[target.id]).toBe(stats);
      expect(container.store.getState().activeCaseIdByTarget[target.id]).toBe(second.caseId);
      expect(editor.value).toBe('{"用户草稿":"保留"}');
      expect(
        container
          .querySelector(
            action === 'save'
              ? 'button[aria-label="保存用例"]'
              : 'button[aria-label="删除当前用例"]',
          )
          ?.getAttribute('disabled'),
      ).toBeNull();
    },
  );
});

it('preserves a test case draft, selected case, store, and log body while switching the actual UI language', async () => {
  const target: TestTargetFile = {
    id: 'api-bilingual',
    name: '用户业务接口',
    fileType: 'api',
    path: '/user.api.json',
  };
  const testCase = createCase(target, {
    kind: 'api',
    method: 'GET',
    executionMode: 'sandbox',
    expected: { status: 200 },
  });
  const result = {
    ...createRunResult('passed'),
    logs: [{ level: 'info' as const, message: '运行日志正文原文', timestamp: 'now' }],
  };
  const container = await renderWorkbench({ target, testCase, result });
  const store = container.store;
  const editor = container.querySelector<HTMLTextAreaElement>('textarea')!;
  await act(async () => {
    changeTextareaValue(editor, '{"用户参数":"未保存"}');
  });
  const selectedCase = store.getState().activeCaseIdByTarget[target.id];
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(container.querySelector('textarea')).toBe(editor);
  expect(editor.value).toBe('{"用户参数":"未保存"}');
  expect(container.querySelector('[aria-label="Save test case"]')).toBeTruthy();
  expect(container.textContent).toContain('用户业务接口');
  expect(store.getState().activeCaseIdByTarget[target.id]).toBe(selectedCase);
  expect(store.getState().resultsByCaseId[testCase.caseId]?.logs[0]?.message).toBe(
    '运行日志正文原文',
  );
  expect(container.writeFile).not.toHaveBeenCalled();
  expect(executeTestCaseMock).not.toHaveBeenCalled();
});
