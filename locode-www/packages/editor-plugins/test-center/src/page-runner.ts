import type {
  PageStepLocator,
  PageTestCaseContent,
  PageTestStep,
  TestAssertionResult,
  TestCaseDraft,
  TestRequestLogEntry,
  TestRunLogEntry,
  TestRunResult,
} from './types';

export interface PageRunnerOptions {
  root?: ParentNode | undefined;
  state?: Record<string, unknown> | undefined;
  requestLogs?: TestRequestLogEntry[] | undefined;
  readState?: (() => Record<string, unknown>) | undefined;
  /** Host waits for actual engine actions/requests and React state before observing a step. */
  settle?: (() => Promise<void>) | undefined;
  now?: (() => number) | undefined;
}

function nowIso() {
  return new Date().toISOString();
}

function log(level: TestRunLogEntry['level'], message: string): TestRunLogEntry {
  return { level, message, timestamp: nowIso() };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cssEscape(value: string): string {
  const css = globalThis.CSS as { escape?: (input: string) => string } | undefined;
  if (css?.escape) return css.escape(value);
  return value.replace(/["\\]/g, '\\$&');
}

function getElementText(element: Element): string {
  return (element.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function isVisible(element: Element | null | undefined): boolean {
  if (!element) return false;
  const htmlElement = element as HTMLElement;
  if (htmlElement.hidden) return false;
  if (htmlElement.getAttribute('aria-hidden') === 'true') return false;
  const style = globalThis.getComputedStyle?.(htmlElement);
  if (
    style &&
    (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')
  ) {
    return false;
  }
  return true;
}

function queryByText(root: ParentNode, text: string): Element | null {
  const all = Array.from(root.querySelectorAll('*'));
  return all.find((element) => getElementText(element).includes(text)) ?? null;
}

export function resolvePageStepElement(root: ParentNode, locator: PageStepLocator | undefined) {
  if (!locator) return null;
  if (locator.nodeId) {
    const element = root.querySelector(`[data-shenbi-node-id="${cssEscape(locator.nodeId)}"]`);
    if (element) return element;
  }
  if (locator.css) {
    const element = root.querySelector(locator.css);
    if (element) return element;
  }
  if (locator.role) {
    const candidates = Array.from(root.querySelectorAll(`[role="${cssEscape(locator.role)}"]`));
    const named = locator.text
      ? candidates.find((element) => getElementText(element).includes(locator.text ?? ''))
      : candidates[0];
    if (named) return named;
  }
  if (locator.component) {
    const element = root.querySelector(
      `[data-shenbi-component-type="${cssEscape(locator.component)}"]`,
    );
    if (element) return element;
  }
  if (locator.text) return queryByText(root, locator.text);
  return null;
}

function dispatchInputEvent(element: Element, eventName: string) {
  element.dispatchEvent(new Event(eventName, { bubbles: true }));
}

async function waitUntil(
  check: () => boolean,
  timeoutMs: number,
  intervalMs = 50,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    if (check()) return true;
    await sleep(intervalMs);
  }
  return check();
}

function success(step: PageTestStep, actual?: unknown, expected?: unknown): TestAssertionResult {
  return {
    id: step.id,
    name: step.name ?? step.type,
    passed: true,
    ...(actual !== undefined ? { actual } : {}),
    ...(expected !== undefined ? { expected } : {}),
  };
}

function failure(
  step: PageTestStep,
  message: string,
  actual?: unknown,
  expected?: unknown,
): TestAssertionResult {
  return {
    id: step.id,
    name: step.name ?? step.type,
    passed: false,
    message,
    ...(actual !== undefined ? { actual } : {}),
    ...(expected !== undefined ? { expected } : {}),
  };
}

function getStateValue(state: Record<string, unknown> | undefined, path: string) {
  const tokens = path.split('.').filter(Boolean);
  let current: unknown = state;
  for (const token of tokens) {
    if (!current || typeof current !== 'object' || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[token];
  }
  return current;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function deepPartialMatch(actual: unknown, expected: unknown): boolean {
  if (expected === undefined) return true;
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return false;
    return expected.every((item, index) => deepPartialMatch(actual[index], item));
  }
  if (isRecord(expected)) {
    if (!isRecord(actual)) return false;
    return Object.entries(expected).every(([key, value]) => deepPartialMatch(actual[key], value));
  }
  return Object.is(actual, expected);
}

function extractRequestPayload(log: TestRequestLogEntry): unknown {
  const request = log.request;
  if (isRecord(request)) {
    return request.data ?? request.body ?? request.query ?? request.params ?? request;
  }
  return request;
}

function findVisibleBySelectors(root: ParentNode, selectors: string[]) {
  for (const selector of selectors) {
    const element = Array.from(root.querySelectorAll(selector)).find(isVisible);
    if (element) return element;
  }
  return null;
}

async function runStep(
  root: ParentNode,
  content: PageTestCaseContent,
  step: PageTestStep,
  options: PageRunnerOptions,
): Promise<TestAssertionResult> {
  const element = resolvePageStepElement(root, step.locator);
  if (
    ['click', 'fill', 'select', 'check', 'submitForm', 'assertVisible', 'assertText'].includes(
      step.type,
    ) &&
    !element
  ) {
    return failure(step, '未找到目标元素');
  }

  if (step.type === 'click') {
    (element as HTMLElement).click();
    return success(step);
  }
  if (step.type === 'fill') {
    const input = element as HTMLInputElement | HTMLTextAreaElement;
    input.value = String(step.value ?? '');
    dispatchInputEvent(input, 'input');
    dispatchInputEvent(input, 'change');
    return success(step, input.value, step.value);
  }
  if (step.type === 'select') {
    const select = element as HTMLSelectElement;
    select.value = String(step.value ?? '');
    dispatchInputEvent(select, 'change');
    return success(step, select.value, step.value);
  }
  if (step.type === 'check') {
    const input = element as HTMLInputElement;
    input.checked = Boolean(step.value ?? true);
    dispatchInputEvent(input, 'change');
    return success(step, input.checked, Boolean(step.value ?? true));
  }
  if (step.type === 'submitForm') {
    const form =
      element?.tagName.toLowerCase() === 'form' ? element : element?.querySelector('form');
    if (!form) return failure(step, '未找到表单元素');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    return success(step);
  }
  if (step.type === 'confirmPopconfirm') {
    const confirmButton = findVisibleBySelectors(root, [
      '.ant-popconfirm .ant-btn-primary',
      '.ant-popconfirm button',
      '[data-testid*="popconfirm"] button',
    ]);
    if (!confirmButton) return failure(step, '未找到 Popconfirm 确认按钮');
    (confirmButton as HTMLElement).click();
    return success(step);
  }
  if (step.type === 'waitFor') {
    const passed = await waitUntil(() => {
      const target = resolvePageStepElement(root, step.locator);
      if (step.expected !== undefined) {
        return target ? getElementText(target).includes(String(step.expected)) : false;
      }
      return isVisible(target);
    }, step.timeoutMs ?? 1000);
    return passed
      ? success(step)
      : failure(step, '等待条件超时', undefined, step.expected ?? 'visible');
  }
  if (step.type === 'assertVisible') {
    return isVisible(element) ? success(step) : failure(step, '目标元素不可见');
  }
  if (step.type === 'assertText') {
    const actual = getElementText(element as Element);
    const expected = String(step.expected ?? step.value ?? '');
    return actual.includes(expected)
      ? success(step, actual, expected)
      : failure(step, '文本不匹配', actual, expected);
  }
  if (step.type === 'assertRequest') {
    const expected = String(step.expected ?? step.value ?? '');
    const matched = (options.requestLogs ?? []).find((item) =>
      `${item.method ?? ''} ${item.path ?? ''}`.includes(expected),
    );
    return matched
      ? success(step, matched, expected)
      : failure(step, '未匹配到请求日志', options.requestLogs ?? [], expected);
  }
  if (step.type === 'assertGatewayPayload') {
    const expected = isRecord(step.expected) ? step.expected : {};
    const logs = options.requestLogs ?? [];
    const matched = logs.find((item) => {
      const request = isRecord(item.request) ? item.request : {};
      const methodMatches =
        typeof expected.method !== 'string' ||
        String(item.method ?? '').toUpperCase() === expected.method;
      const pathMatches =
        typeof expected.path !== 'string' || String(item.path ?? '').includes(expected.path);
      const gatewayMatches =
        typeof expected.gatewayFileId !== 'string' ||
        request.gatewayFileId === expected.gatewayFileId ||
        request.fileId === expected.gatewayFileId;
      const payloadMatches = deepPartialMatch(extractRequestPayload(item), expected.payload);
      return methodMatches && pathMatches && gatewayMatches && payloadMatches;
    });
    return matched
      ? success(step, matched, expected)
      : failure(step, '未匹配到 Gateway 请求 payload', logs, expected);
  }
  if (step.type === 'assertState') {
    const key = typeof step.value === 'string' ? step.value : '';
    const actual = getStateValue(options.readState?.() ?? options.state, key);
    const passed = JSON.stringify(actual) === JSON.stringify(step.expected);
    return passed
      ? success(step, actual, step.expected)
      : failure(step, '状态值不匹配', actual, step.expected);
  }
  if (step.type === 'assertModalOpen') {
    const modal = findVisibleBySelectors(root, [
      '.ant-modal',
      '[role="dialog"]',
      '[data-testid*="modal"]',
    ]);
    return modal ? success(step) : failure(step, '弹框未打开');
  }
  if (step.type === 'assertDrawerOpen') {
    const drawer = findVisibleBySelectors(root, ['.ant-drawer', '[data-testid*="drawer"]']);
    return drawer ? success(step) : failure(step, '抽屉未打开');
  }
  if (step.type === 'assertDialogClosed') {
    const dialog = findVisibleBySelectors(root, [
      '.ant-modal',
      '[role="dialog"]',
      '.ant-drawer',
      '[data-testid*="modal"]',
      '[data-testid*="drawer"]',
    ]);
    return dialog ? failure(step, '弹窗或抽屉仍然可见') : success(step);
  }
  if (step.type === 'assertFormError') {
    const error = findVisibleBySelectors(root, [
      '.ant-form-item-explain-error',
      '[role="alert"]',
      '[data-testid*="form-error"]',
    ]);
    return error ? success(step, getElementText(error)) : failure(step, '未找到表单校验错误');
  }
  if (step.type === 'assertTablePage') {
    const expected = String(step.expected ?? step.value ?? '');
    const pager = findVisibleBySelectors(root, ['.ant-pagination', '[data-testid*="pagination"]']);
    const actual = pager ? getElementText(pager) : '';
    return actual.includes(expected)
      ? success(step, actual, expected)
      : failure(step, '分页状态不匹配', actual, expected);
  }
  if (step.type === 'assertTableSort') {
    const sorted = root.querySelector(
      '[aria-sort], .ant-table-column-sort, .ant-table-column-sorter-up.active, .ant-table-column-sorter-down.active',
    );
    return sorted ? success(step) : failure(step, '表格排序状态未生效');
  }
  return failure(step, `暂不支持步骤：${step.type}`);
}

function finalResult(
  startedAt: number,
  logs: TestRunLogEntry[],
  requestLogs: TestRequestLogEntry[],
  assertionResults: TestAssertionResult[],
  snapshot?: unknown,
  error?: string,
): TestRunResult {
  const failed = assertionResults.some((item) => !item.passed) || Boolean(error);
  return {
    status: failed ? 'failed' : 'passed',
    duration: Math.max(0, Date.now() - startedAt),
    logs,
    requestLogs,
    assertionResults,
    ...(snapshot !== undefined ? { snapshot } : {}),
    ...(error ? { error } : {}),
  };
}

export async function runPageTestCase(
  testCase: TestCaseDraft,
  options: PageRunnerOptions = {},
): Promise<TestRunResult> {
  const startedAt = options.now?.() ?? Date.now();
  const content = testCase.content;
  if (content.kind !== 'page') {
    return finalResult(
      startedAt,
      [log('error', '当前用例不是页面用例')],
      [],
      [],
      undefined,
      'invalid-case',
    );
  }
  const steps = content.steps ?? [];
  if (!options.root && steps.length > 0) {
    return finalResult(
      startedAt,
      [log('error', '页面运行容器未挂载')],
      options.requestLogs ?? [],
      steps.map((step) => failure(step, '页面运行容器未挂载')),
      undefined,
      'page-runtime-unavailable',
    );
  }

  const logs: TestRunLogEntry[] = [log('info', `开始执行页面用例：${testCase.name}`)];
  const results: TestAssertionResult[] = [];
  if (options.root) {
    for (const step of steps) {
      await options.settle?.();
      const result = await runStep(options.root, content, step, options);
      results.push(result);
      await options.settle?.();
      if (!result.passed) break;
    }
  }
  if (!steps.length) logs.push(log('warning', '当前页面用例没有步骤'));
  return finalResult(startedAt, logs, options.requestLogs ?? [], results, content.schemaSnapshot);
}
