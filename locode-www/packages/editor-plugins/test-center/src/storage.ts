import {
  getPluginBackendAccess,
  type PluginBackendRequestOptions,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import type {
  TestCaseDraft,
  TestCaseDraftClient,
  TestCaseDraftInput,
  TestCaseSource,
  TestRunResult,
  TestTargetFileType,
} from './types';

const TEST_CASE_DRAFT_ENDPOINT = '/ide/test-cases/draft';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseJsonField<T>(value: unknown, fallback: T): T {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    try {
      return JSON.parse(trimmed) as T;
    } catch {
      return fallback;
    }
  }
  if (value === undefined || value === null) return fallback;
  return value as T;
}

function unwrapBackendPayload(value: unknown): unknown {
  if (!isRecord(value)) return value;
  if (Array.isArray(value.data)) return value.data;
  if (isRecord(value.data)) return value.data;
  if (Array.isArray(value.rows)) return value.rows;
  if (Array.isArray(value.items)) return value.items;
  return value;
}

function listFromBackendPayload(value: unknown): unknown[] {
  const payload = unwrapBackendPayload(value);
  if (Array.isArray(payload)) return payload;
  if (isRecord(payload) && Array.isArray(payload.records)) return payload.records;
  if (isRecord(payload) && Array.isArray(payload.list)) return payload.list;
  return [];
}

function stringField(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function booleanField(record: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const value = record[key];
  return typeof value === 'boolean' ? value : fallback;
}

function normalizeTags(value: unknown): string[] {
  const parsed = parseJsonField<unknown>(value, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((item): item is string => typeof item === 'string' && Boolean(item.trim()));
}

function normalizeSource(value: unknown): TestCaseSource {
  return value === 'manual' || value === 'preset' || value === 'ai' ? value : 'manual';
}

function normalizeTargetFileType(value: unknown): TestTargetFileType {
  return value === 'mobile' || value === 'api' ? value : 'page';
}

function fallbackCaseId(input: TestCaseDraftInput): string {
  return [
    'local',
    input.targetFileId.replace(/[^A-Za-z0-9_-]/g, '_'),
    input.name.replace(/[^A-Za-z0-9_-]/g, '_'),
    Date.now().toString(36),
  ].join('-');
}

let localDraftSequence = 0;

export function createLocalTestCaseDraft(input: TestCaseDraftInput): TestCaseDraft {
  localDraftSequence += 1;
  const now = new Date().toISOString();
  return normalizeTestCaseDraft(
    {
      caseId: [
        'local',
        input.targetFileId.replace(/[^A-Za-z0-9_-]/g, '_'),
        Date.now().toString(36),
        localDraftSequence.toString(36),
      ].join('-'),
      applicationId: input.applicationId,
      targetFileId: input.targetFileId,
      targetFileType: input.targetFileType,
      targetPath: input.targetPath,
      name: input.name,
      enabled: input.enabled,
      source: input.source,
      tags: input.tags ?? [],
      content: input.content,
      lastRun: input.lastRun,
      createdAt: now,
      updatedAt: now,
    },
    input,
  );
}

export function normalizeTestCaseDraft(
  value: unknown,
  fallback?: TestCaseDraftInput,
): TestCaseDraft {
  const record = isRecord(value) ? value : {};
  const caseId =
    stringField(record, 'caseId') ??
    stringField(record, 'id') ??
    stringField(record, 'draftId') ??
    (fallback ? fallbackCaseId(fallback) : `local-${Date.now().toString(36)}`);
  const targetFileId =
    stringField(record, 'targetFileId') ??
    fallback?.targetFileId ??
    stringField(record, 'fileId') ??
    '';
  const content = parseJsonField(
    record.content ?? record.contentJson,
    fallback?.content ?? { kind: 'page' },
  );
  const draft: TestCaseDraft = {
    caseId,
    targetFileId,
    targetFileType: normalizeTargetFileType(record.targetFileType ?? fallback?.targetFileType),
    name: stringField(record, 'name') ?? fallback?.name ?? '未命名用例',
    enabled: booleanField(record, 'enabled', fallback?.enabled ?? true),
    source: normalizeSource(record.source ?? fallback?.source),
    tags: normalizeTags(record.tags ?? record.tagsJson ?? fallback?.tags),
    content: content as TestCaseDraft['content'],
  };
  const applicationId = stringField(record, 'applicationId') ?? fallback?.applicationId;
  if (applicationId) draft.applicationId = applicationId;
  const targetPath = stringField(record, 'targetPath') ?? fallback?.targetPath;
  if (targetPath) draft.targetPath = targetPath;
  const lastRun = parseJsonField<TestRunResult | undefined>(
    record.lastRun ?? record.lastRunJson ?? fallback?.lastRun,
    undefined,
  );
  if (lastRun) draft.lastRun = lastRun;
  const createdBy = stringField(record, 'createdBy');
  if (createdBy) draft.createdBy = createdBy;
  const updatedBy = stringField(record, 'updatedBy');
  if (updatedBy) draft.updatedBy = updatedBy;
  const createdAt = stringField(record, 'createdAt');
  if (createdAt) draft.createdAt = createdAt;
  const updatedAt = stringField(record, 'updatedAt');
  if (updatedAt) draft.updatedAt = updatedAt;
  return draft;
}

function serializeDraftPayload(input: Partial<TestCaseDraftInput>) {
  const payload: Record<string, unknown> = { ...input };
  if (input.tags) payload.tagsJson = JSON.stringify(input.tags);
  if (input.content) payload.contentJson = JSON.stringify(input.content);
  if (input.lastRun) payload.lastRunJson = JSON.stringify(input.lastRun);
  delete payload.tags;
  delete payload.content;
  delete payload.lastRun;
  return payload;
}

function withQuery(query: Record<string, unknown>): PluginBackendRequestOptions {
  const filtered: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      filtered[key] = value;
    }
  }
  return { method: 'GET', query: filtered };
}

export function createTestCaseDraftClient(context: PluginContext): TestCaseDraftClient | undefined {
  const backend = getPluginBackendAccess(context);
  if (!backend.canRequest()) return undefined;

  async function request(path: string, options?: PluginBackendRequestOptions) {
    const result = await backend.request<unknown>(path, options);
    return unwrapBackendPayload(result);
  }

  return {
    async list(input) {
      const response = await request(
        TEST_CASE_DRAFT_ENDPOINT,
        withQuery({
          applicationId: input.applicationId ?? backend.applicationId,
          targetFileId: input.targetFileId,
        }),
      );
      return listFromBackendPayload(response).map((item) => normalizeTestCaseDraft(item));
    },
    async create(input) {
      const response = await request(TEST_CASE_DRAFT_ENDPOINT, {
        method: 'POST',
        body: serializeDraftPayload(input),
      });
      return normalizeTestCaseDraft(response, input);
    },
    async update(caseId, patch) {
      const response = await request(`${TEST_CASE_DRAFT_ENDPOINT}/${encodeURIComponent(caseId)}`, {
        method: 'PUT',
        body: serializeDraftPayload(patch),
      });
      return normalizeTestCaseDraft(response, patch as TestCaseDraftInput);
    },
    async remove(caseId) {
      await request(`${TEST_CASE_DRAFT_ENDPOINT}/${encodeURIComponent(caseId)}`, {
        method: 'DELETE',
      });
    },
    async batch(input) {
      const response = await request(`${TEST_CASE_DRAFT_ENDPOINT}/batch`, {
        method: 'POST',
        body: {
          items: input.map(serializeDraftPayload),
        },
      });
      const items = listFromBackendPayload(response);
      if (items.length) {
        return items.map((item, index) => normalizeTestCaseDraft(item, input[index]));
      }
      return input.map((item) => normalizeTestCaseDraft(item, item));
    },
  };
}
