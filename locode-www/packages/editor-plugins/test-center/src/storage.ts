import {
  getPluginBackendAccess,
  getPluginStorageAccess,
  type PluginContext,
} from '@shenbi/editor-plugin-api';

import type {
  TestCaseDraft,
  TestCaseDraftInput,
  TestCaseStats,
  TestCaseSource,
  TestRunResult,
  TestTargetFile,
  TestTargetFileType,
} from './types';

type EmbeddedTestFileContent = Record<string, unknown> & {
  tests?: unknown;
};

type EmbeddedBackendDraft = Record<string, unknown>;

let embeddedCaseSeq = 0;
const TEST_CENTER_STATS_VERSION = 1;
const inFlightBackendDraftReads = new Map<string, Promise<EmbeddedBackendDraft | undefined>>();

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

function parseJsonRecord(value: unknown): Record<string, unknown> {
  const parsed = parseJsonField<unknown>(value, {});
  return isRecord(parsed) ? parsed : {};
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

function normalizeRunStatus(value: unknown): TestRunResult['status'] | undefined {
  return value === 'passed' || value === 'failed' || value === 'skipped' ? value : undefined;
}

function containsText(value: unknown, text: string): boolean {
  if (typeof value === 'string') {
    return value.includes(text);
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsText(item, text));
  }
  if (!isRecord(value)) {
    return false;
  }
  return Object.values(value).some((item) => containsText(item, text));
}

function isWrongRunnerInvalidLastRun(
  content: TestCaseDraft['content'],
  lastRun: TestRunResult | undefined,
): boolean {
  if (!lastRun || lastRun.error !== 'invalid-case') {
    return false;
  }
  if (content.kind === 'api-static') {
    return containsText(lastRun, '当前用例不是页面用例');
  }
  if (content.kind === 'page-static') {
    return containsText(lastRun, '当前用例不是接口用例');
  }
  return false;
}

function normalizeStatsFileType(value: unknown): TestTargetFileType | undefined {
  return value === 'page' || value === 'mobile' || value === 'api' ? value : undefined;
}

function normalizeStatNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

function normalizeTestCaseStats(value: unknown): TestCaseStats | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const stats: TestCaseStats = {
    total: normalizeStatNumber(value.total),
    enabled: normalizeStatNumber(value.enabled),
    passed: normalizeStatNumber(value.passed),
    failed: normalizeStatNumber(value.failed),
    skipped: normalizeStatNumber(value.skipped),
    notRun: normalizeStatNumber(value.notRun),
  };
  const targetFileType = normalizeStatsFileType(value.targetFileType);
  if (targetFileType) {
    stats.targetFileType = targetFileType;
  }
  const lastStatus = normalizeRunStatus(value.lastStatus);
  if (lastStatus) {
    stats.lastStatus = lastStatus;
  }
  return stats;
}

function extractTestCenterStats(tableDesign: unknown): Record<string, TestCaseStats> {
  const payload = parseJsonRecord(tableDesign);
  const locodeIde = parseJsonRecord(payload.locodeIde);
  const testCenterStats = parseJsonRecord(locodeIde.testCenterStats);
  const statsByTargetId = parseJsonRecord(testCenterStats.statsByTargetId);
  const result: Record<string, TestCaseStats> = {};
  for (const [targetId, value] of Object.entries(statsByTargetId)) {
    const stats = normalizeTestCaseStats(value);
    if (stats) {
      result[targetId] = stats;
    }
  }
  return result;
}

function buildTestCenterStatsPayload(
  tableDesign: unknown,
  statsByTargetId: Record<string, unknown>,
): Record<string, unknown> {
  const payload = parseJsonRecord(tableDesign);
  const locodeIde = parseJsonRecord(payload.locodeIde);
  const previousStats = parseJsonRecord(locodeIde.testCenterStats);
  return {
    ...payload,
    locodeIde: {
      ...locodeIde,
      testCenterStats: {
        ...previousStats,
        version: TEST_CENTER_STATS_VERSION,
        updatedAt: new Date().toISOString(),
        statsByTargetId,
      },
    },
  };
}

function serializeTestCaseStats(
  target: TestTargetFile,
  stats: TestCaseStats,
): Record<string, unknown> {
  return {
    targetFileType: target.fileType,
    total: stats.total,
    enabled: stats.enabled,
    passed: stats.passed,
    failed: stats.failed,
    skipped: stats.skipped,
    notRun: stats.notRun,
    ...(stats.lastStatus ? { lastStatus: stats.lastStatus } : {}),
  };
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

function getFileModuleId(applicationId: string): string {
  return `${applicationId}_files`;
}

function getBackendDraftReadKey(target: TestTargetFile): string {
  return `${target.fileType}:${target.id}`;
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
  const normalizedLastRun = isWrongRunnerInvalidLastRun(content, lastRun) ? undefined : lastRun;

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
    lastRun: normalizedLastRun,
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

function getPageDraftTests(draft: EmbeddedBackendDraft): unknown[] {
  const candidates = [
    parseJsonRecord(draft.dataStructure),
    parseJsonRecord(draft.structure),
    parseJsonRecord(parseJsonRecord(draft.dataStructure).structure),
    parseJsonRecord(parseJsonRecord(draft.structure).structure),
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate.tests)) {
      return candidate.tests;
    }
  }
  return [];
}

function setPageDraftTests(
  draft: EmbeddedBackendDraft,
  tests: Record<string, unknown>[],
): EmbeddedBackendDraft {
  const dataStructure = parseJsonRecord(draft.dataStructure ?? draft.structure);
  if (isRecord(dataStructure.structure)) {
    return {
      ...draft,
      dataStructure: {
        ...dataStructure,
        structure: {
          ...dataStructure.structure,
          tests,
        },
      },
    };
  }
  return {
    ...draft,
    dataStructure: {
      ...dataStructure,
      tests,
    },
  };
}

function getApiDraftSchemaProps(draft: EmbeddedBackendDraft): Record<string, unknown> {
  return parseJsonRecord(draft.schemaProps);
}

function getApiDraftTests(draft: EmbeddedBackendDraft): unknown[] {
  const schemaProps = getApiDraftSchemaProps(draft);
  const document = parseJsonRecord(schemaProps.gatewayEditorDocument);
  return Array.isArray(document.tests) ? document.tests : [];
}

function setApiDraftTests(
  draft: EmbeddedBackendDraft,
  tests: Record<string, unknown>[],
): EmbeddedBackendDraft {
  const schemaProps = getApiDraftSchemaProps(draft);
  const document = parseJsonRecord(schemaProps.gatewayEditorDocument);
  return {
    ...draft,
    schemaProps: {
      ...schemaProps,
      gatewayEditorDocument: {
        ...document,
        tests,
      },
    },
  };
}

async function readBackendDraft(
  context: PluginContext,
  target: TestTargetFile,
): Promise<EmbeddedBackendDraft | undefined> {
  const backend = getPluginBackendAccess(context);
  const requestBackend = backend.request;
  if (!backend.canRequest() || !requestBackend) {
    return undefined;
  }
  const key = getBackendDraftReadKey(target);
  const inFlight = inFlightBackendDraftReads.get(key);
  if (inFlight) {
    return inFlight;
  }
  const path =
    target.fileType === 'api' ? `/dde/info/draft/${target.id}` : `/page/info/draft/${target.id}`;
  const request = Promise.resolve(requestBackend<unknown>(path)).then((draft) => {
    if (!isRecord(draft)) {
      throw new Error('后台草稿内容异常，无法加载测试用例');
    }
    return draft;
  });
  inFlightBackendDraftReads.set(key, request);
  try {
    return await request;
  } finally {
    if (inFlightBackendDraftReads.get(key) === request) {
      inFlightBackendDraftReads.delete(key);
    }
  }
}

async function readTableDesign(context: PluginContext): Promise<unknown | undefined> {
  const backend = getPluginBackendAccess(context);
  const requestBackend = backend.request;
  const applicationId = backend.applicationId;
  if (!applicationId || !backend.canRequest() || !requestBackend) {
    return undefined;
  }
  return requestBackend<unknown>(`/app/module/tableDesign/${getFileModuleId(applicationId)}`);
}

async function writeTableDesign(
  context: PluginContext,
  tableDesign: Record<string, unknown>,
): Promise<boolean> {
  const backend = getPluginBackendAccess(context);
  const requestBackend = backend.request;
  const applicationId = backend.applicationId;
  if (!applicationId || !backend.canRequest() || !requestBackend) {
    return false;
  }
  await requestBackend(`/app/module/tableDesign/${getFileModuleId(applicationId)}`, {
    method: 'PUT',
    body: tableDesign,
  });
  return true;
}

export async function loadTestCaseStatsIndex(
  context: PluginContext,
): Promise<Record<string, TestCaseStats>> {
  const tableDesign = await readTableDesign(context);
  return extractTestCenterStats(tableDesign);
}

export async function saveTestCaseStatsForTarget(
  context: PluginContext,
  target: TestTargetFile,
  stats: TestCaseStats,
): Promise<boolean> {
  const tableDesign = await readTableDesign(context);
  if (tableDesign === undefined) {
    return false;
  }
  const payload = parseJsonRecord(tableDesign);
  const locodeIde = parseJsonRecord(payload.locodeIde);
  const testCenterStats = parseJsonRecord(locodeIde.testCenterStats);
  const statsByTargetId = parseJsonRecord(testCenterStats.statsByTargetId);
  const currentTargetStats = parseJsonRecord(statsByTargetId[target.id]);
  return writeTableDesign(
    context,
    buildTestCenterStatsPayload(tableDesign, {
      ...statsByTargetId,
      [target.id]: {
        ...currentTargetStats,
        ...serializeTestCaseStats(target, stats),
      },
    }),
  );
}

async function writeBackendDraft(
  context: PluginContext,
  target: TestTargetFile,
  tests: Record<string, unknown>[],
): Promise<boolean> {
  const backend = getPluginBackendAccess(context);
  if (!backend.canRequest()) {
    return false;
  }
  const draft = await readBackendDraft(context, target);
  if (!draft) {
    return false;
  }
  const nextDraft =
    target.fileType === 'api' ? setApiDraftTests(draft, tests) : setPageDraftTests(draft, tests);
  const path = target.fileType === 'api' ? '/dde/info/draft' : '/page/info/draft';
  const idField = target.fileType === 'api' ? 'optApiId' : 'pageId';
  await backend.request(path, {
    method: 'PUT',
    body: {
      ...nextDraft,
      [idField]: target.id,
    },
  });
  return true;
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
  let tests: unknown[] | undefined;
  try {
    const draft = await readBackendDraft(context, target);
    if (draft) {
      tests = target.fileType === 'api' ? getApiDraftTests(draft) : getPageDraftTests(draft);
    }
  } catch {
    tests = undefined;
  }
  if (!tests) {
    const content = await readEmbeddedFileContent(context, target);
    tests = Array.isArray(content.tests) ? content.tests : [];
  }
  return tests.map((item, index) =>
    normalizeTestCaseDraft(item, createFallbackInput(context, target, index)),
  );
}

export async function saveEmbeddedTestCases(
  context: PluginContext,
  target: TestTargetFile,
  testCases: TestCaseDraft[],
): Promise<TestCaseDraft[]> {
  const normalized = testCases.map((testCase, index) =>
    normalizeTestCaseDraft(testCase, createFallbackInput(context, target, index)),
  );
  const serialized = normalized.map(serializeEmbeddedTestCase);
  try {
    if (await writeBackendDraft(context, target, serialized)) {
      return normalized;
    }
  } catch {
    // Fall back to the VFS-backed path for preview/local contexts where backend draft APIs are absent.
  }
  const filesystem = getPluginStorageAccess(context).filesystem;
  if (!filesystem?.writeFile) {
    throw new Error('文件系统写入能力未接入，无法保存测试用例');
  }
  const content = await readEmbeddedFileContent(context, target);
  await filesystem.writeFile(target.id, {
    ...content,
    tests: serialized,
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
