import {
  gatewayApiStaticCheckCategories,
  validateGatewayApiStaticDocument,
  type GatewayApiStaticCheckCategory,
} from '../../../schema/contracts/gateway/static-validation';
import type {
  ApiStaticTestCaseContent,
  TestAssertionResult,
  TestCaseDraft,
  TestRunLogEntry,
  TestRunResult,
} from './types';

export interface ApiStaticRunnerOptions {
  document?: unknown;
  loadApiDocument?: ((fileId: string) => Promise<unknown>) | undefined;
  now?: (() => number) | undefined;
}

const CATEGORY_LABEL: Record<GatewayApiStaticCheckCategory, string> = {
  graph: '图结构',
  ports: '端口连线',
  'control-flow': '控制流',
  'node-config': '节点配置',
  expressions: '表达式引用',
};

function nowIso(now?: () => number): string {
  return new Date(now?.() ?? Date.now()).toISOString();
}

function log(
  level: TestRunLogEntry['level'],
  message: string,
  now?: () => number,
): TestRunLogEntry {
  return { level, message, timestamp: nowIso(now) };
}

function getChecks(content: ApiStaticTestCaseContent): GatewayApiStaticCheckCategory[] {
  const input = content.checks?.length ? content.checks : gatewayApiStaticCheckCategories;
  return input.filter((item) => gatewayApiStaticCheckCategories.includes(item));
}

function buildAssertionResults(
  content: ApiStaticTestCaseContent,
  document: unknown,
): {
  assertionResults: TestAssertionResult[];
  snapshot: unknown;
} {
  const checks = getChecks(content);
  const validation = validateGatewayApiStaticDocument(document, { checks });
  const assertionResults: TestAssertionResult[] = [];
  for (const category of checks) {
    const issues = validation.issues.filter((issue) => issue.category === category);
    if (issues.length === 0) {
      assertionResults.push({
        name: CATEGORY_LABEL[category],
        target: category,
        operator: 'equals',
        expected: '无错误',
        actual: '通过',
        passed: true,
      });
      continue;
    }
    for (const issue of issues) {
      assertionResults.push({
        name: `${CATEGORY_LABEL[category]} / ${issue.ruleId}`,
        target: issue.target ?? issue.edgeId ?? issue.nodeId ?? category,
        operator: 'equals',
        expected: issue.expected ?? '无错误',
        actual: issue.actual ?? issue.message,
        passed: issue.severity !== 'error',
        message: issue.message,
      });
    }
  }
  return { assertionResults, snapshot: validation };
}

function finalResult(
  startedAt: number,
  now: (() => number) | undefined,
  logs: TestRunLogEntry[],
  assertionResults: TestAssertionResult[],
  snapshot?: unknown,
  error?: string,
): TestRunResult {
  const current = now?.() ?? Date.now();
  const failed = assertionResults.some((item) => !item.passed) || Boolean(error);
  return {
    status: failed ? 'failed' : 'passed',
    duration: Math.max(0, current - startedAt),
    logs,
    requestLogs: [],
    assertionResults,
    ...(snapshot !== undefined ? { snapshot } : {}),
    ...(error ? { error } : {}),
  };
}

export async function runApiStaticTestCase(
  testCase: TestCaseDraft,
  options: ApiStaticRunnerOptions = {},
): Promise<TestRunResult> {
  const startedAt = options.now?.() ?? Date.now();
  const logs: TestRunLogEntry[] = [];
  const content = testCase.content;
  if (content.kind !== 'api-static') {
    return finalResult(
      startedAt,
      options.now,
      [log('error', '当前用例不是接口静态检查用例', options.now)],
      [],
      undefined,
      'invalid-case',
    );
  }

  logs.push(log('info', `开始执行接口静态检查：${testCase.name}`, options.now));
  logs.push(
    log(
      'info',
      `检查项：${getChecks(content)
        .map((item) => CATEGORY_LABEL[item])
        .join('、')}`,
      options.now,
    ),
  );
  try {
    const document =
      options.document !== undefined
        ? options.document
        : await options.loadApiDocument?.(testCase.targetFileId);
    if (document === undefined) {
      return finalResult(
        startedAt,
        options.now,
        [...logs, log('error', '未能读取接口草稿文档', options.now)],
        [
          {
            name: '读取接口草稿',
            target: testCase.targetFileId,
            operator: 'exists',
            expected: '接口文档',
            actual: undefined,
            passed: false,
            message: '未能读取接口草稿文档',
          },
        ],
        undefined,
        'api-document-unavailable',
      );
    }
    const { assertionResults, snapshot } = buildAssertionResults(content, document);
    logs.push(log('info', '接口静态检查完成', options.now));
    return finalResult(startedAt, options.now, logs, assertionResults, snapshot);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return finalResult(
      startedAt,
      options.now,
      [...logs, log('error', `接口静态检查失败：${message}`, options.now)],
      [
        {
          name: '执行静态检查',
          target: testCase.targetFileId,
          operator: 'equals',
          expected: '执行成功',
          actual: message,
          passed: false,
          message,
        },
      ],
      undefined,
      message,
    );
  }
}
