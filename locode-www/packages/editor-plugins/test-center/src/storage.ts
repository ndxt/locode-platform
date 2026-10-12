import { createDisplayError } from '@shenbi/i18n/core';
import { i18n } from './i18n';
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
import { buildCaseStats } from './file-tree';

type EmbeddedTestFileContent = Record<string, unknown> & {
  tests?: unknown;
};

let embeddedCaseSeq = 0;
const uncertainStatsWrites = new WeakMap<PluginContext, Map<string, Record<string, unknown>>>();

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

function extractTestCenterStats(testStats: unknown): Record<string, TestCaseStats> {
  const statsDoc = parseJsonRecord(testStats);
  const statsByTargetId = parseJsonRecord(statsDoc.statsByTargetId);
  const result: Record<string, TestCaseStats> = {};
  for (const [targetId, value] of Object.entries(statsByTargetId)) {
    const stats = normalizeTestCaseStats(value);
    if (stats) {
      result[targetId] = stats;
    }
  }
  return result;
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

async function readTestStats(context: PluginContext): Promise<unknown | undefined> {
  const backend = getPluginBackendAccess(context);
  const requestBackend = backend.request;
  const applicationId = backend.applicationId;
  if (!applicationId || !backend.canRequest() || !requestBackend) {
    return undefined;
  }
  return requestBackend<unknown>(`/app/document/${applicationId}/testStats`);
}

async function writeTestStats(
  context: PluginContext,
  targetId: string,
  testStats: Record<string, unknown>,
): Promise<boolean> {
  const backend = getPluginBackendAccess(context);
  const requestBackend = backend.request;
  const applicationId = backend.applicationId;
  if (!applicationId || !backend.canRequest() || !requestBackend) {
    return false;
  }
  await requestBackend(
    `/app/document/test-stats/${encodeURIComponent(applicationId)}/${encodeURIComponent(targetId)}`,
    {
      method: 'PUT',
      body: testStats,
    },
  );
  return true;
}

export async function loadTestCaseStatsIndex(
  context: PluginContext,
): Promise<Record<string, TestCaseStats>> {
  const testStats = await readTestStats(context);
  return extractTestCenterStats(testStats);
}

export async function saveTestCaseStatsForTarget(
  context: PluginContext,
  target: TestTargetFile,
  stats: TestCaseStats,
): Promise<boolean> {
  const testStats = await readTestStats(context);
  if (testStats === undefined) {
    return false;
  }
  const statsDoc = parseJsonRecord(testStats);
  const statsByTargetId = parseJsonRecord(statsDoc.statsByTargetId);
  const currentTargetStats = parseJsonRecord(statsByTargetId[target.id]);
  return writeTestStats(context, target.id, {
    ...currentTargetStats,
    ...serializeTestCaseStats(target, stats),
  });
}

async function readEmbeddedFileContent(
  context: PluginContext,
  target: TestTargetFile,
): Promise<EmbeddedTestFileContent> {
  const filesystem = getPluginStorageAccess(context).filesystem;
  if (!filesystem?.readFile) {
    throw createDisplayError(() => i18n.t('storage.readUnavailable', { ns: 'pluginTestCenter' }));
  }
  const content = await filesystem.readFile(target.id);
  if (!isRecord(content)) {
    throw createDisplayError(() => i18n.t('storage.invalidTarget', { ns: 'pluginTestCenter' }));
  }
  return content as EmbeddedTestFileContent;
}

export async function loadEmbeddedTestCases(
  context: PluginContext,
  target: TestTargetFile,
): Promise<TestCaseDraft[]> {
  return (await loadEmbeddedTestTarget(context, target)).cases;
}

function validateEmbeddedTestCase(
  context: PluginContext,
  target: TestTargetFile,
  value: unknown,
): void {
  const applicationId = getApplicationId(context);
  if (
    !isRecord(value) ||
    typeof value.caseId !== 'string' ||
    !value.caseId.trim() ||
    value.targetFileId !== target.id ||
    value.targetFileType !== target.fileType ||
    (value.applicationId !== undefined &&
      (typeof value.applicationId !== 'string' ||
        !value.applicationId.trim() ||
        (applicationId !== undefined && value.applicationId !== applicationId))) ||
    !isRecord(value.content) ||
    !(target.fileType === 'api'
      ? value.content.kind === 'api' || value.content.kind === 'api-static'
      : value.content.kind === 'page' || value.content.kind === 'page-static')
  )
    throw createDisplayError(() =>
      i18n.t('storage.invalidCaseIdentity', { ns: 'pluginTestCenter' }),
    );
}

/** Cases and schema share one body. Native hosts refresh only this clean target. */
export async function loadEmbeddedTestTarget(
  context: PluginContext,
  target: TestTargetFile,
): Promise<{ content: EmbeddedTestFileContent; cases: TestCaseDraft[] }> {
  const filesystem = getPluginStorageAccess(context).filesystem;
  const body = filesystem?.reloadFile
    ? await filesystem.reloadFile(target.id)
    : await readEmbeddedFileContent(context, target);
  if (!isRecord(body))
    throw createDisplayError(() => i18n.t('storage.invalidTarget', { ns: 'pluginTestCenter' }));
  const content = body as EmbeddedTestFileContent;
  if (content.tests !== undefined && !Array.isArray(content.tests))
    throw createDisplayError(() => i18n.t('storage.invalidTarget', { ns: 'pluginTestCenter' }));
  const tests = Array.isArray(content.tests) ? content.tests : [];
  tests.forEach((item) => validateEmbeddedTestCase(context, target, item));
  return {
    content,
    cases: tests.map((item, index) =>
      normalizeTestCaseDraft(item, createFallbackInput(context, target, index)),
    ),
  };
}

/** Explicitly repair one target's summary from saved native cases, never transient runner state. */
export async function refreshSavedTestCaseStats(
  context: PluginContext,
  target: TestTargetFile,
): Promise<{
  content: EmbeddedTestFileContent;
  cases: TestCaseDraft[];
  stats: TestCaseStats;
}> {
  const filesystem = getPluginStorageAccess(context).filesystem;
  if (!filesystem?.reloadFile)
    throw createDisplayError(() =>
      i18n.t('storage.nativeReloadRequired', { ns: 'pluginTestCenter' }),
    );
  const loaded = await loadEmbeddedTestTarget(context, target);
  const stats = buildCaseStats(loaded.cases)[target.id] ?? {
    total: 0,
    enabled: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    notRun: 0,
  };
  const expected = serializeTestCaseStats(target, stats);
  const sameStats = (value: unknown, expectedStats = expected) => {
    const record = parseJsonRecord(value);
    return (
      Object.entries(expectedStats).every(([key, value]) => record[key] === value) &&
      (record.lastStatus ?? undefined) === (expectedStats.lastStatus ?? undefined)
    );
  };
  const readCurrent = async () => {
    const doc = await readTestStats(context);
    if (doc === undefined)
      throw createDisplayError(() =>
        i18n.t('storage.statsUnavailable', { ns: 'pluginTestCenter' }),
      );
    return parseJsonRecord(parseJsonRecord(doc).statsByTargetId)[target.id];
  };
  const pending = uncertainStatsWrites.get(context);
  const previous = pending?.get(target.id);
  const current = await readCurrent();
  if (previous) {
    if (!sameStats(current, previous))
      throw createDisplayError(() =>
        i18n.t('storage.statsOutcomeUnknown', { ns: 'pluginTestCenter' }),
      );
    pending!.delete(target.id);
  }
  // This catches host edits and remote target changes while the summary GET was in flight.
  // The native stats endpoint has no body CAS; this does not claim a server-side atomic snapshot.
  const checked = await loadEmbeddedTestTarget(context, target);
  if (JSON.stringify(checked.content) !== JSON.stringify(loaded.content))
    throw createDisplayError(() => i18n.t('storage.targetChanged', { ns: 'pluginTestCenter' }));
  if (sameStats(current)) return { ...checked, stats };
  const receipts = pending ?? new Map<string, Record<string, unknown>>();
  uncertainStatsWrites.set(context, receipts);
  receipts.set(target.id, expected);
  try {
    const written = await writeTestStats(context, target.id, {
      ...parseJsonRecord(current),
      ...expected,
      // Clear a previous lastStatus when the saved target has no completed runs.
      lastStatus: expected.lastStatus ?? null,
    });
    if (!written)
      throw createDisplayError(() =>
        i18n.t('storage.statsUnavailable', { ns: 'pluginTestCenter' }),
      );
    if (!sameStats(await readCurrent()))
      throw createDisplayError(() =>
        i18n.t('storage.statsOutcomeUnknown', { ns: 'pluginTestCenter' }),
      );
    receipts.delete(target.id);
    return { ...checked, stats };
  } catch {
    // An unknown write receipt is reconciled with independent reads, never another PUT.
    try {
      const observed = await readCurrent();
      const fresh = await loadEmbeddedTestTarget(context, target);
      if (sameStats(observed) && JSON.stringify(fresh.content) === JSON.stringify(loaded.content)) {
        receipts.delete(target.id);
        return { ...fresh, stats };
      }
    } catch {
      /* Retain the original uncertain receipt for this target. */
    }
    throw createDisplayError(() =>
      i18n.t('storage.statsOutcomeUnknown', { ns: 'pluginTestCenter' }),
    );
  }
}

export async function saveEmbeddedTestCases(
  context: PluginContext,
  target: TestTargetFile,
  testCases: TestCaseDraft[],
): Promise<TestCaseDraft[]> {
  testCases.forEach((item) => validateEmbeddedTestCase(context, target, item));
  const normalized = testCases.map((testCase, index) =>
    normalizeTestCaseDraft(testCase, createFallbackInput(context, target, index)),
  );
  const serialized = normalized.map(serializeEmbeddedTestCase);
  const filesystem = getPluginStorageAccess(context).filesystem;
  if (!filesystem?.writeFile) {
    throw createDisplayError(() => i18n.t('storage.writeUnavailable', { ns: 'pluginTestCenter' }));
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
