import type {
  AssertionValueType,
  ApiHttpMethod,
  ApiTestCaseContent,
  ApiTestStep,
  TestAssertion,
  TestAssertionResult,
  TestCaseDraft,
  TestRequestLogEntry,
  TestRunLogEntry,
  TestRunResult,
} from './types';

export interface ApiRemoteExecutor {
  executeFile: (
    fileId: string,
    request: Record<string, unknown>,
    options?: {
      mode?: 'debug' | 'run';
      method?: string;
      query?: Record<string, unknown>;
      params?: Record<string, unknown>;
      headers?: Record<string, unknown>;
      bodyMode?: 'json' | 'formData';
      body?: unknown;
    },
  ) => Promise<{
    status: number;
    data: unknown;
    logs?: unknown[];
    duration?: number;
    error?: unknown;
  }>;
}

export interface ApiRunnerOptions {
  remoteExecutor?: ApiRemoteExecutor | undefined;
  now?: (() => number) | undefined;
}

interface ApiSandboxResponse {
  status: number;
  data: unknown;
  requestLog: TestRequestLogEntry;
}

type ApiRequestInput = Pick<
  ApiTestCaseContent,
  'method' | 'path' | 'query' | 'params' | 'headers' | 'body' | 'requestSchema' | 'assertions'
>;

type ApiRuntimeContext = Record<string, unknown>;

const FILTER_QUERY_KEYS = new Set([
  'page',
  'pageNo',
  'current',
  'pageSize',
  'size',
  'sortField',
  'sortBy',
  'sortOrder',
  'order',
]);

function nowIso() {
  return new Date().toISOString();
}

function log(level: TestRunLogEntry['level'], message: string): TestRunLogEntry {
  return { level, message, timestamp: nowIso() };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

type RuntimeValueType = AssertionValueType | 'undefined' | 'bigint' | 'function' | 'symbol';

const ASSERTION_VALUE_TYPES = new Set<string>([
  'string',
  'number',
  'boolean',
  'object',
  'array',
  'null',
]);

function getRuntimeValueType(value: unknown): RuntimeValueType {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value as RuntimeValueType;
}

function cloneRecords(records: Record<string, unknown>[] | undefined): Record<string, unknown>[] {
  return (records ?? []).map((item) => ({ ...item }));
}

function normalizeMethod(method: unknown): ApiHttpMethod {
  return method === 'POST' ||
    method === 'PUT' ||
    method === 'PATCH' ||
    method === 'DELETE' ||
    method === 'GET'
    ? method
    : 'GET';
}

function toPositiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}

function compareValue(left: unknown, right: unknown): number {
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  return String(left ?? '').localeCompare(String(right ?? ''), 'zh-Hans-CN', { numeric: true });
}

function getRequestField(content: ApiRequestInput, key: string): unknown {
  if (content.query && key in content.query) return content.query[key];
  if (content.params && key in content.params) return content.params[key];
  if (isRecord(content.body) && key in content.body) return content.body[key];
  return undefined;
}

function validateRequestSchema(content: ApiRequestInput): TestAssertionResult[] {
  const schema = content.requestSchema;
  if (!schema) return [];
  const results: TestAssertionResult[] = [];
  for (const key of schema.required ?? []) {
    const actual = getRequestField(content, key);
    const passed = actual !== undefined && actual !== null && actual !== '';
    results.push({
      name: `必填参数 ${key}`,
      passed,
      actual,
      expected: '非空',
      ...(passed ? {} : { message: `缺少必填参数 ${key}` }),
    });
  }
  for (const [key, type] of Object.entries(schema.fieldTypes ?? {})) {
    const actual = getRequestField(content, key);
    if (actual === undefined || actual === null || actual === '') continue;
    const actualType = Array.isArray(actual) ? 'array' : typeof actual;
    const passed = actualType === type;
    results.push({
      name: `参数类型 ${key}`,
      passed,
      actual: actualType,
      expected: type,
      ...(passed ? {} : { message: `参数 ${key} 应为 ${type}` }),
    });
  }
  return results;
}

function getJsonPathValue(source: unknown, path: string): unknown {
  const normalized = path.startsWith('$.')
    ? path.slice(2)
    : path.startsWith('$')
      ? path.slice(1)
      : path;
  if (!normalized) return source;
  const tokens = normalized
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .map((item) => item.trim())
    .filter(Boolean);
  let current = source;
  for (const token of tokens) {
    if (Array.isArray(current)) {
      const index = Number(token);
      current = Number.isInteger(index) ? current[index] : undefined;
    } else if (isRecord(current)) {
      current = current[token];
    } else {
      return undefined;
    }
  }
  return current;
}

function matchesOperator(actual: unknown, assertion: TestAssertion): boolean {
  const expected = assertion.expected;
  switch (assertion.operator) {
    case 'equals':
      return JSON.stringify(actual) === JSON.stringify(expected);
    case 'notEquals':
      return JSON.stringify(actual) !== JSON.stringify(expected);
    case 'contains':
      return String(actual ?? '').includes(String(expected ?? ''));
    case 'exists':
      return actual !== undefined && actual !== null;
    case 'notExists':
      return actual === undefined || actual === null;
    case 'gt':
      return Number(actual) > Number(expected);
    case 'gte':
      return Number(actual) >= Number(expected);
    case 'lt':
      return Number(actual) < Number(expected);
    case 'lte':
      return Number(actual) <= Number(expected);
    case 'matches':
      return new RegExp(String(expected ?? '')).test(String(actual ?? ''));
    case 'typeOf':
      return (
        typeof expected === 'string' &&
        ASSERTION_VALUE_TYPES.has(expected) &&
        getRuntimeValueType(actual) === expected
      );
    default:
      return false;
  }
}

function getAssertionFailureMessage(assertion: TestAssertion, actual: unknown): string {
  if (assertion.operator === 'typeOf') {
    return `${assertion.target} 类型断言失败，期望 ${String(
      assertion.expected,
    )}，实际 ${getRuntimeValueType(actual)}`;
  }
  if (assertion.operator === 'exists') return `${assertion.target} 字段不存在`;
  if (assertion.operator === 'notExists') return `${assertion.target} 字段不应存在`;
  return `${assertion.target} ${assertion.operator} 断言失败`;
}

function evaluateAssertions(
  assertions: TestAssertion[] | undefined,
  responseStatus: number,
  responseData: unknown,
): TestAssertionResult[] {
  const results: TestAssertionResult[] = [];
  const assertionData = buildAssertionResponseData(responseStatus, responseData);
  for (const assertion of assertions ?? []) {
    const actualValue =
      assertion.target === 'status'
        ? responseStatus
        : getJsonPathValue(assertionData, assertion.target);
    const passed = matchesOperator(actualValue, assertion);
    results.push({
      id: assertion.id,
      name: assertion.name ?? assertion.target,
      target: assertion.target,
      operator: assertion.operator,
      passed,
      actual: assertion.operator === 'typeOf' ? getRuntimeValueType(actualValue) : actualValue,
      expected: assertion.expected,
      ...(passed ? {} : { message: getAssertionFailureMessage(assertion, actualValue) }),
    });
  }
  return results;
}

function buildAssertionResponseData(responseStatus: number, responseData: unknown): unknown {
  if (isRecord(responseData) && Object.prototype.hasOwnProperty.call(responseData, 'code')) {
    return responseData;
  }
  if (isRecord(responseData) && Object.prototype.hasOwnProperty.call(responseData, 'data')) {
    return responseData;
  }
  if (responseStatus >= 200 && responseStatus < 300) {
    return { code: 0, data: responseData };
  }
  return responseData;
}

function buildRemoteExecuteOptions(content: ApiRequestInput) {
  const options: {
    mode: 'debug';
    method?: string;
    query?: Record<string, unknown>;
    params?: Record<string, unknown>;
    headers?: Record<string, unknown>;
    body?: unknown;
  } = { mode: 'debug' };
  if (content.method) options.method = content.method;
  if (content.query) options.query = content.query;
  if (content.params) options.params = content.params;
  if (content.headers) options.headers = content.headers;
  if (content.body !== undefined) options.body = content.body;
  return options;
}

function resolveTemplates<T>(value: T, context: ApiRuntimeContext, missing: Set<string>): T {
  if (typeof value === 'string') {
    const exact = value.match(/^\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}$/);
    if (exact) {
      const key = exact[1]!;
      if (!Object.prototype.hasOwnProperty.call(context, key)) {
        missing.add(key);
        return undefined as T;
      }
      return context[key] as T;
    }
    return value.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (_match, key: string) => {
      if (!Object.prototype.hasOwnProperty.call(context, key)) {
        missing.add(key);
        return '';
      }
      return String(context[key] ?? '');
    }) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveTemplates(item, context, missing)) as T;
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, resolveTemplates(child, context, missing)]),
    ) as T;
  }
  return value;
}

function resolveStepInput(
  step: ApiTestStep,
  context: ApiRuntimeContext,
): {
  input: ApiRequestInput;
  missing: string[];
} {
  const missing = new Set<string>();
  const input: ApiRequestInput = {
    ...step,
    query: resolveTemplates(step.query, context, missing),
    params: resolveTemplates(step.params, context, missing),
    headers: resolveTemplates(step.headers, context, missing),
    body: resolveTemplates(step.body, context, missing),
    assertions: resolveTemplates(step.assertions, context, missing),
  };
  return { input, missing: Array.from(missing) };
}

function prefixAssertionResults(
  step: ApiTestStep,
  results: TestAssertionResult[],
): TestAssertionResult[] {
  const stepName = step.name ?? step.id ?? step.path ?? '步骤';
  return results.map((result) => ({
    ...result,
    name: `${stepName} / ${result.name}`,
  }));
}

function captureStepValues(
  step: ApiTestStep,
  responseStatus: number,
  responseData: unknown,
  context: ApiRuntimeContext,
): void {
  const capture = step.capture;
  if (!capture) return;
  const assertionData = buildAssertionResponseData(responseStatus, responseData);
  for (const [key, path] of Object.entries(capture)) {
    context[key] = getJsonPathValue(assertionData, path);
  }
}

function applyListQuery(
  records: Record<string, unknown>[],
  query: Record<string, unknown> | undefined,
) {
  const page = toPositiveInt(query?.page ?? query?.pageNo ?? query?.current, 1);
  const pageSize = toPositiveInt(query?.pageSize ?? query?.size, 10);
  const sortField = typeof query?.sortField === 'string' ? query.sortField : query?.sortBy;
  const sortOrder = String(query?.sortOrder ?? query?.order ?? '').toLowerCase();
  let filtered = [...records];

  for (const [key, value] of Object.entries(query ?? {})) {
    if (FILTER_QUERY_KEYS.has(key) || value === undefined || value === null || value === '')
      continue;
    filtered = filtered.filter((item) => {
      const actual = item[key];
      if (typeof actual === 'string' || typeof value === 'string') {
        return String(actual ?? '').includes(String(value));
      }
      return actual === value;
    });
  }

  if (typeof sortField === 'string' && sortField) {
    filtered.sort((left, right) => {
      const delta = compareValue(left[sortField], right[sortField]);
      return sortOrder === 'desc' || sortOrder === 'descend' ? -delta : delta;
    });
  }

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  return {
    list: filtered.slice(start, start + pageSize),
    total,
    page,
    pageSize,
  };
}

function nextId(records: Record<string, unknown>[], idField: string) {
  const numericMax = records.reduce((max, item) => {
    const value = Number(item[idField]);
    return Number.isFinite(value) ? Math.max(max, value) : max;
  }, 0);
  return numericMax + 1;
}

function findRecordIndex(
  records: Record<string, unknown>[],
  idField: string,
  content: ApiTestCaseContent,
) {
  const id = getRequestField(content, idField) ?? getRequestField(content, 'id');
  if (id === undefined || id === null || id === '') return -1;
  return records.findIndex((item) => String(item[idField]) === String(id));
}

function runSandbox(content: ApiTestCaseContent): ApiSandboxResponse {
  const method = normalizeMethod(content.method);
  const idField = content.sandbox?.idField ?? 'id';
  const records = cloneRecords(content.sandbox?.seedData);
  const path = content.path ?? '';
  const expected = content.expected;
  const request = {
    query: content.query,
    params: content.params,
    headers: content.headers,
    body: content.body,
  };

  if (content.sandbox?.mockResponse !== undefined) {
    const mockStatus = content.sandbox.mockStatus ?? expected?.status ?? 200;
    return {
      status: mockStatus,
      data: content.sandbox.mockResponse,
      requestLog: {
        method,
        path,
        status: mockStatus,
        request,
        response: content.sandbox.mockResponse,
      },
    };
  }

  let status = expected?.status ?? 200;
  let data: unknown;
  if (method === 'GET') {
    data = { code: 0, data: applyListQuery(records, content.query) };
  } else if (method === 'POST') {
    const body = isRecord(content.body) ? content.body : {};
    const created = { [idField]: body[idField] ?? nextId(records, idField), ...body };
    records.push(created);
    data = { code: 0, data: created };
  } else if (method === 'PUT' || method === 'PATCH') {
    const index = findRecordIndex(records, idField, content);
    if (index < 0) {
      status = 404;
      data = { code: 404, message: '记录不存在' };
    } else {
      const current = records[index] ?? {};
      const updated = { ...current, ...(isRecord(content.body) ? content.body : {}) };
      records[index] = updated;
      data = { code: 0, data: updated };
    }
  } else if (method === 'DELETE') {
    const index = findRecordIndex(records, idField, content);
    if (index >= 0) records.splice(index, 1);
    data = { code: 0, data: null };
  } else {
    data = { code: 0, data: null };
  }

  return {
    status,
    data,
    requestLog: {
      method,
      path,
      status,
      request,
      response: data,
    },
  };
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

async function executeRemoteInput(
  remote: ApiRemoteExecutor,
  fileId: string,
  input: ApiRequestInput,
): Promise<{
  status: number;
  data: unknown;
  logs?: unknown[];
  duration?: number;
  error?: unknown;
}> {
  return await remote.executeFile(
    fileId,
    {
      method: input.method,
      query: input.query,
      params: input.params,
      headers: input.headers,
      body: input.body,
    },
    buildRemoteExecuteOptions(input),
  );
}

async function runRemoteStep(
  step: ApiTestStep,
  options: {
    remote: ApiRemoteExecutor;
    defaultFileId: string;
    context: ApiRuntimeContext;
    logs: TestRunLogEntry[];
    requestLogs: TestRequestLogEntry[];
    assertionResults: TestAssertionResult[];
    cleanup?: boolean;
  },
): Promise<boolean> {
  const { input, missing } = resolveStepInput(step, options.context);
  const stepName = step.name ?? step.id ?? input.path ?? '步骤';
  if (missing.length > 0) {
    const message = `${stepName} 缺少运行变量：${missing.join(', ')}`;
    options.logs.push(log(options.cleanup ? 'warning' : 'error', message));
    if (!options.cleanup) {
      options.assertionResults.push({
        name: `${stepName} / 运行变量`,
        passed: false,
        actual: missing,
        expected: '已捕获变量',
        message,
      });
    }
    return false;
  }

  const schemaResults = prefixAssertionResults(step, validateRequestSchema(input));
  options.assertionResults.push(...schemaResults);
  if (schemaResults.some((item) => !item.passed)) return false;

  const fileId = step.fileId ?? options.defaultFileId;
  const remoteStartedAt = Date.now();
  options.logs.push(log('info', `${options.cleanup ? '清理' : '执行'}步骤：${stepName}`));
  try {
    const remoteResult = await executeRemoteInput(options.remote, fileId, input);
    options.requestLogs.push({
      method: input.method,
      path: input.path,
      status: remoteResult.status,
      request: input,
      response: remoteResult.data,
      duration: remoteResult.duration ?? Date.now() - remoteStartedAt,
    });
    const stepAssertions = prefixAssertionResults(
      step,
      evaluateAssertions(input.assertions, remoteResult.status, remoteResult.data),
    );
    options.assertionResults.push(...stepAssertions);
    captureStepValues(step, remoteResult.status, remoteResult.data, options.context);
    return !remoteResult.error && !stepAssertions.some((item) => !item.passed);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    options.logs.push(log('error', `${stepName} 执行失败：${message}`));
    options.assertionResults.push({
      name: `${stepName} / 远程执行`,
      passed: false,
      actual: message,
      expected: '执行成功',
      message,
    });
    return false;
  }
}

async function runRemoteLifecycleTestCase(
  testCase: TestCaseDraft,
  content: ApiTestCaseContent,
  startedAt: number,
  options: ApiRunnerOptions,
  logs: TestRunLogEntry[],
): Promise<TestRunResult> {
  logs.push(log('info', '执行模式：真实 Debug 生命周期'));
  const remote = options.remoteExecutor;
  if (!remote) {
    return finalResult(
      startedAt,
      [...logs, log('error', '未接入远程 debug 执行器')],
      [],
      [],
      undefined,
      'remote-debug-unavailable',
    );
  }
  const requestLogs: TestRequestLogEntry[] = [];
  const assertionResults: TestAssertionResult[] = [];
  const context: ApiRuntimeContext = {};
  let failed = false;

  for (const step of content.steps ?? []) {
    const passed = await runRemoteStep(step, {
      remote,
      defaultFileId: testCase.targetFileId,
      context,
      logs,
      requestLogs,
      assertionResults,
    });
    if (!passed) {
      failed = true;
      break;
    }
  }

  const snapshot = requestLogs.at(-1)?.response;
  let cleanupFailed = false;
  for (const step of content.cleanupSteps ?? []) {
    const passed = await runRemoteStep(step, {
      remote,
      defaultFileId: testCase.targetFileId,
      context,
      logs,
      requestLogs,
      assertionResults,
      cleanup: true,
    });
    if (!passed) cleanupFailed = true;
  }

  const error = failed
    ? cleanupFailed
      ? 'lifecycle step failed; cleanup failed'
      : 'lifecycle step failed'
    : cleanupFailed
      ? 'cleanup failed'
      : undefined;
  return finalResult(startedAt, logs, requestLogs, assertionResults, snapshot, error);
}

export async function runApiTestCase(
  testCase: TestCaseDraft,
  options: ApiRunnerOptions = {},
): Promise<TestRunResult> {
  const startedAt = options.now?.() ?? Date.now();
  const logs: TestRunLogEntry[] = [];
  const requestLogs: TestRequestLogEntry[] = [];
  const content = testCase.content;
  if (content.kind !== 'api') {
    return finalResult(
      startedAt,
      [log('error', '当前用例不是接口用例')],
      [],
      [],
      undefined,
      'invalid-case',
    );
  }

  logs.push(log('info', `开始执行接口用例：${testCase.name}`));
  if (Array.isArray(content.steps) && content.steps.length > 0) {
    return await runRemoteLifecycleTestCase(testCase, content, startedAt, options, logs);
  }

  const schemaResults = validateRequestSchema(content);
  if (schemaResults.some((item) => !item.passed)) {
    return finalResult(startedAt, logs, requestLogs, schemaResults, undefined);
  }

  try {
    if (content.executionMode === 'remoteDebug') {
      logs.push(log('info', '执行模式：真实 Debug'));
      const remote = options.remoteExecutor;
      if (!remote) {
        return finalResult(
          startedAt,
          [...logs, log('error', '未接入远程 debug 执行器')],
          [],
          [],
          undefined,
          'remote-debug-unavailable',
        );
      }
      const remoteStartedAt = Date.now();
      const remoteResult = await remote.executeFile(
        testCase.targetFileId,
        {
          method: content.method,
          query: content.query,
          params: content.params,
          headers: content.headers,
          body: content.body,
        },
        buildRemoteExecuteOptions(content),
      );
      const remoteRequestLog: TestRequestLogEntry = {
        method: content.method,
        path: content.path,
        status: remoteResult.status,
        request: content,
        response: remoteResult.data,
        duration: remoteResult.duration ?? Date.now() - remoteStartedAt,
      };
      requestLogs.push(remoteRequestLog);
      const assertionResults = [
        ...schemaResults,
        ...evaluateAssertions(content.assertions, remoteResult.status, remoteResult.data),
      ];
      return finalResult(
        startedAt,
        logs,
        requestLogs,
        assertionResults,
        remoteResult.data,
        remoteResult.error ? String(remoteResult.error) : undefined,
      );
    }

    logs.push(log('info', '执行模式：Sandbox 本地模拟'));
    const sandbox = runSandbox(content);
    requestLogs.push(sandbox.requestLog);
    const assertionResults = [
      ...schemaResults,
      ...evaluateAssertions(content.assertions, sandbox.status, sandbox.data),
    ];
    logs.push(log('info', 'sandbox 执行完成，内存数据集已回滚'));
    return finalResult(startedAt, logs, requestLogs, assertionResults, sandbox.data);
  } catch (error) {
    return finalResult(
      startedAt,
      [...logs, log('error', error instanceof Error ? error.message : String(error))],
      requestLogs,
      schemaResults,
      undefined,
      error instanceof Error ? error.message : String(error),
    );
  }
}
