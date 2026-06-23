import {
  getPluginBackendAccess,
  getPluginStorageAccess,
  type PluginContext,
} from '@shenbi/editor-plugin-api';

import type {
  TestCaseDraft,
  TestCaseDraftInput,
  TestCaseSource,
  TestRunResult,
  TestTargetFile,
  TestTargetFileType,
} from './types';

type EmbeddedTestFileContent = Record<string, unknown> & {
  tests?: unknown;
};

let embeddedCaseSeq = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseJsonField<T>(value: unknown, fallback: T): T {
  if (value == null) {
    return fallback;
  }
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}

function normalizeTags(value: unknown): string[] {
  const parsed = parseJsonField<unknown>(value, []);
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeFileType(value: unknown, fallback: TestTargetFileType): TestTargetFileType {
  return value === 'page' || value === 'mobile' || value === 'api' ? value : fallback;
}

function normalizeSource(value: unknown, fallback: TestCaseSource): TestCaseSource {
  return value === 'manual' || value === 'preset' || value === 'ai' ? value : fallback;
}

function createSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function createCaseId(input: TestCaseDraftInput): string {
  if (input.source === 'preset') {
    return `preset-${input.targetFileId}-${createSlug(input.name) || 'case'}`;
  }
  embeddedCaseSeq += 1;
  return `case-${input.targetFileId}-${Date.now()}-${embeddedCaseSeq}`;
}

function getApplicationId(context: PluginContext): string | undefined {
  return getPluginBackendAccess(context).applicationId;
}

function getDefaultContent(fileType: TestTargetFileType): TestCaseDraft['content'] {
  if (fileType === 'api') {
    return { kind: 'api', executionMode: 'sandbox', assertions: [] };
  }
  return { kind: 'page', steps: [], assertions: [] };
}

function createFallbackInput(
  context: PluginContext,
  target: TestTargetFile,
  index: number,
): TestCaseDraftInput {
  return {
    applicationId: getApplicationId(context),
    targetFileId: target.id,
    targetFileType: target.fileType,
    targetPath: target.path,
    name: `用例 ${index + 1}`,
    enabled: true,
    source: 'manual',
    tags: [],
    content: getDefaultContent(target.fileType),
  };
}

export function normalizeTestCaseDraft(
  value: unknown,
  fallback: TestCaseDraftInput,
): TestCaseDraft {
  const record = isRecord(value) ? value : {};
  const createdAt =
    typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString();
  const updatedAt = typeof record.updatedAt === 'string' ? record.updatedAt : createdAt;
  const targetFileType = normalizeFileType(record.targetFileType, fallback.targetFileType);
  const content = parseJsonField<TestCaseDraft['content']>(
    record.content ?? record.contentJson,
    fallback.content ?? getDefaultContent(targetFileType),
  );
  const lastRun = parseJsonField<TestRunResult | undefined>(
    record.lastRun ?? record.lastRunJson,
    fallback.lastRun,
  );

  return {
    caseId:
      typeof record.caseId === 'string' && record.caseId.trim()
        ? record.caseId
        : createCaseId(fallback),
    applicationId:
      typeof record.applicationId === 'string' && record.applicationId.trim()
        ? record.applicationId
        : fallback.applicationId,
    targetFileId:
      typeof record.targetFileId === 'string' && record.targetFileId.trim()
        ? record.targetFileId
        : fallback.targetFileId,
    targetFileType,
    targetPath:
      typeof record.targetPath === 'string' && record.targetPath.trim()
        ? record.targetPath
        : fallback.targetPath,
    name: typeof record.name === 'string' && record.name.trim() ? record.name : fallback.name,
    enabled:
      typeof record.enabled === 'boolean'
        ? record.enabled
        : typeof fallback.enabled === 'boolean'
          ? fallback.enabled
          : true,
    source: normalizeSource(record.source, fallback.source ?? 'manual'),
    tags: normalizeTags(record.tags ?? record.tagsJson ?? fallback.tags),
    content,
    lastRun,
    createdBy: typeof record.createdBy === 'string' ? record.createdBy : undefined,
    updatedBy: typeof record.updatedBy === 'string' ? record.updatedBy : undefined,
    createdAt,
    updatedAt,
  };
}

export function createEmbeddedTestCaseDraft(input: TestCaseDraftInput): TestCaseDraft {
  const timestamp = new Date().toISOString();
  return normalizeTestCaseDraft(
    {
      ...input,
      caseId: createCaseId(input),
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    input,
  );
}

function serializeEmbeddedTestCase(testCase: TestCaseDraft): Record<string, unknown> {
  const result: Record<string, unknown> = {
    caseId: testCase.caseId,
    applicationId: testCase.applicationId,
    targetFileId: testCase.targetFileId,
    targetFileType: testCase.targetFileType,
    targetPath: testCase.targetPath,
    name: testCase.name,
    enabled: testCase.enabled,
    source: testCase.source,
    tags: testCase.tags,
    content: testCase.content,
    createdAt: testCase.createdAt,
    updatedAt: testCase.updatedAt,
  };
  if (testCase.lastRun) {
    result.lastRun = testCase.lastRun;
  }
  if (testCase.createdBy) {
    result.createdBy = testCase.createdBy;
  }
  if (testCase.updatedBy) {
    result.updatedBy = testCase.updatedBy;
  }
  return result;
}

async function readEmbeddedFileContent(
  context: PluginContext,
  target: TestTargetFile,
): Promise<EmbeddedTestFileContent> {
  const filesystem = getPluginStorageAccess(context).filesystem;
  if (!filesystem?.readFile) {
    throw new Error('文件系统读取能力未接入，无法加载测试用例');
  }
  const content = await filesystem.readFile(target.id);
  if (!isRecord(content)) {
    throw new Error('目标文件内容异常，无法加载测试用例');
  }
  return content as EmbeddedTestFileContent;
}

export async function loadEmbeddedTestCases(
  context: PluginContext,
  target: TestTargetFile,
): Promise<TestCaseDraft[]> {
  const content = await readEmbeddedFileContent(context, target);
  const tests = Array.isArray(content.tests) ? content.tests : [];
  return tests.map((item, index) =>
    normalizeTestCaseDraft(item, createFallbackInput(context, target, index)),
  );
}

export async function saveEmbeddedTestCases(
  context: PluginContext,
  target: TestTargetFile,
  testCases: TestCaseDraft[],
): Promise<TestCaseDraft[]> {
  const filesystem = getPluginStorageAccess(context).filesystem;
  if (!filesystem?.writeFile) {
    throw new Error('文件系统写入能力未接入，无法保存测试用例');
  }
  const content = await readEmbeddedFileContent(context, target);
  const normalized = testCases.map((testCase, index) =>
    normalizeTestCaseDraft(testCase, createFallbackInput(context, target, index)),
  );
  await filesystem.writeFile(target.id, {
    ...content,
    tests: normalized.map(serializeEmbeddedTestCase),
  });
  return normalized;
}

export function mergeTestCases(
  existing: TestCaseDraft[],
  incoming: TestCaseDraft[],
): TestCaseDraft[] {
  const next = [...existing];

  incoming.forEach((testCase) => {
    const isBlankCertExample = testCase.tags.includes('blank-cert-apply-query');
    let index = next.findIndex((item) => item.caseId === testCase.caseId);
    if (index < 0 && isBlankCertExample) {
      index = next.findIndex(
        (item) => item.tags.includes('blank-cert-apply-query') && item.name === testCase.name,
      );
    }
    if (index < 0 && testCase.source === 'preset') {
      index = next.findIndex(
        (item) =>
          item.source === 'preset' &&
          item.targetFileId === testCase.targetFileId &&
          item.name === testCase.name,
      );
    }
    if (index >= 0) {
      const current = next[index];
      if (!current) return;
      next[index] = {
        ...testCase,
        caseId: current.caseId,
        createdAt: current.createdAt,
        createdBy: current.createdBy,
      };
    } else {
      next.push(testCase);
    }
  });

  return next;
}
