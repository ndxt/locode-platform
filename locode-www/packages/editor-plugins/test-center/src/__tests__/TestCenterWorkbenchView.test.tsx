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

vi.mock('antd', async () => {
  const ReactModule = await import('react');
  type MockPopconfirmProps = {
    children?: React.ReactNode;
    title?: React.ReactNode;
    disabled?: boolean | undefined;
    onConfirm?: (() => void) | undefined;
  };
  return {
    Popconfirm: ({ children, title, disabled, onConfirm }: MockPopconfirmProps) => {
      const [open, setOpen] = ReactModule.useState(false);
      return ReactModule.createElement(
        'span',
        {
          onClick: () => {
            if (!disabled) setOpen(true);
          },
        },
        children,
        open
          ? ReactModule.createElement(
              'button',
              {
                type: 'button',
                'aria-label': `确认${String(title)}`,
                onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
                  event.stopPropagation();
                  onConfirm?.();
                  setOpen(false);
                },
              },
              '确认',
            )
          : null,
      );
    },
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
});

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
}) {
  const { target, testCase, testCases, result, fileContent } = options;
  const initialCases = testCases ?? [testCase];
  const store = createTestCenterStore();
  store.setTargets([target]);
  store.setCases(target.id, initialCases);
  store.setActiveCase(target.id, testCase.caseId);
  if (result) store.setResult(testCase.caseId, result);
  const writeFile = vi.fn(async (_fileId: string, _content: unknown) => undefined);

  const context = {
    filesystem: {
      readFile: vi.fn(async () => fileContent ?? { tests: initialCases }),
      writeFile,
    },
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
  return Object.assign(container, { writeFile, store });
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
  it('shows API summary in header with input, actual output and assertion rows', async () => {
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
    const text = container.textContent ?? '';
    const headerSummary = container.querySelector<HTMLElement>('.test-center-run-summary');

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
    expect(text).toContain('实际输出 Actual');
    expect(text).toContain('字段路径');
    expect(text).toContain('实际');
    expect(text).toContain('断言结果');
    expect(text).toContain('运行日志');
    expect(text).toContain('$.data.list');
    expect(text).not.toContain('预期结果 Expected');
    expect(text).not.toContain('预期结果 vs 实际结果');
    expect(container.querySelector('.test-center-top-row')).toBeNull();
    expect(container.querySelector('.test-center-io-row')).not.toBeNull();
    expect(container.querySelector('.test-center-io-compare')).toBeNull();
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
    expect(runLogTable?.textContent).toContain('18:00:00');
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

    expect(badges.map((item) => item.textContent)).toEqual(['动态检查', '静态检查']);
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
    const text = container.textContent ?? '';
    const headerSummary = container.querySelector<HTMLElement>('.test-center-run-summary');

    expect(headerSummary?.textContent).toContain('未执行');
    expect(headerSummary?.textContent).toContain('2 断言');
    expect(text).toContain('$.code');
    expect(text).toContain('$.data.list');
    expect(text).toContain('值相等');
    expect(text).toContain('类型正确');
    expect(text).toContain('未执行');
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

    await dragSeparator(container, '调整输入输出区域高度', { x: 500, y: 220 }, { x: 500, y: 280 });
    expect(layout.style.getPropertyValue('--test-center-top-height')).toBe('280px');

    await dragSeparator(container, '调整输入和输出宽度', { x: 600, y: 520 }, { x: 720, y: 520 });
    expect(layout.style.getPropertyValue('--test-center-io-left')).toBe('60%');

    expect(layout.classList.contains('test-center-detail-grid--details-open')).toBe(true);
    expect(layout.style.getPropertyValue('--test-center-assertion-height')).toBe('');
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

    expect(container.textContent).not.toContain('预期结果 Expected');
    expect(container.textContent).toContain('实际输出 Actual');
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
    const expandedText = container.textContent ?? '';

    expect(text).toContain('失败');
    expect(expandedText).toContain('array');
    expect(expandedText).toContain('object');
    expect(expandedText).toContain('$.data.list 类型断言失败，期望 array，实际 object');
    expect(container.querySelector('button[aria-label="收起断言明细和运行日志"]')).toBeNull();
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

  it('hides fake create, preset and refresh actions from the case header', async () => {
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

    expect(container.querySelector('button[aria-label="新增用例"]')).toBeNull();
    expect(container.querySelector('button[aria-label="重新生成预置用例"]')).toBeNull();
    expect(container.querySelector('button[aria-label="刷新用例"]')).toBeNull();
    expect(container.querySelector('button[aria-label="批量执行启用用例"]')).not.toBeNull();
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

  it('deletes a test case directly from the case list', async () => {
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
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('window.confirm should not be called');
    });

    const container = await renderWorkbench({
      target,
      testCase: firstCase,
      testCases: [firstCase, secondCase],
    });

    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="删除用例 分页边界"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });
    expect(confirmSpy).not.toHaveBeenCalled();
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="确认删除测试用例「分页边界」？"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    const saved = container.writeFile.mock.calls.at(-1)?.[1] as { tests?: TestCaseDraft[] };
    expect(saved.tests?.map((item) => item.caseId)).toEqual([firstCase.caseId]);
    expect(container.textContent).not.toContain('分页边界');
    confirmSpy.mockRestore();
  });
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
