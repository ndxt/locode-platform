import {
  pageStaticCheckCategories,
  validatePageStaticDocument,
  type PageStaticCheckCategory,
} from '../../../schema/contracts/page/static-validation';
import type {
  PageStaticTestCaseContent,
  TestAssertionResult,
  TestCaseDraft,
  TestRunLogEntry,
  TestRunResult,
} from './types';

export interface PageStaticRunnerOptions {
  document?: unknown;
  loadPageDocument?: ((fileId: string) => Promise<unknown>) | undefined;
  now?: (() => number) | undefined;
}

const CATEGORY_LABEL: Record<PageStaticCheckCategory, string> = {
  schema: '页面结构',
  components: '组件使用',
  events: '事件绑定',
  forms: '表单绑定',
  tables: '表格交互',
  dialogs: '弹窗抽屉',
  gateway: '接口调用',
  antd: 'AntD 兼容',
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

function getChecks(content: PageStaticTestCaseContent): PageStaticCheckCategory[] {
  const input = content.checks?.length ? content.checks : pageStaticCheckCategories;
  return input.filter((item) => pageStaticCheckCategories.includes(item));
}

function buildAssertionResults(
  content: PageStaticTestCaseContent,
  document: unknown,
): {
  assertionResults: TestAssertionResult[];
  snapshot: unknown;
} {
  const checks = getChecks(content);
  const validation = validatePageStaticDocument(document, { checks });
  const assertionResults: TestAssertionResult[] = [];
  for (const category of checks) {
    const issues = validation.issues.filter((issue) => issue.category === category);
    if (!issues.length) {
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
        target: issue.target ?? issue.nodeId ?? category,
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

export async function runPageStaticTestCase(
  testCase: TestCaseDraft,
  options: PageStaticRunnerOptions = {},
): Promise<TestRunResult> {
  const startedAt = options.now?.() ?? Date.now();
  const content = testCase.content;
  if (content.kind !== 'page-static') {
    return finalResult(
      startedAt,
      options.now,
      [log('error', '当前用例不是页面静态检查用例', options.now)],
      [],
      undefined,
      'invalid-case',
    );
  }
  const logs: TestRunLogEntry[] = [
    log('info', `开始执行页面静态检查：${testCase.name}`, options.now),
    log(
      'info',
      `检查项：${getChecks(content)
        .map((item) => CATEGORY_LABEL[item])
        .join('、')}`,
      options.now,
    ),
  ];

  try {
    const document =
      options.document !== undefined
        ? options.document
        : await options.loadPageDocument?.(testCase.targetFileId);
    if (document === undefined) {
      return finalResult(
        startedAt,
        options.now,
        [...logs, log('error', '未能读取页面草稿文档', options.now)],
        [
          {
            name: '读取页面草稿',
            target: testCase.targetFileId,
            operator: 'exists',
            expected: '页面文档',
            actual: undefined,
            passed: false,
            message: '未能读取页面草稿文档',
          },
        ],
        undefined,
        'page-document-unavailable',
      );
    }
    const { assertionResults, snapshot } = buildAssertionResults(content, document);
    logs.push(log('info', '页面静态检查完成', options.now));
    return finalResult(startedAt, options.now, logs, assertionResults, snapshot);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return finalResult(
      startedAt,
      options.now,
      [...logs, log('error', `页面静态检查失败：${message}`, options.now)],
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
