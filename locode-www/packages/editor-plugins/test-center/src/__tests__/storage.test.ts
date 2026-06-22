import type { PluginContext } from '@shenbi/editor-plugin-api';
import { describe, expect, it, vi } from 'vitest';
import {
  createLocalTestCaseDraft,
  createTestCaseDraftClient,
  normalizeTestCaseDraft,
} from '../storage';
import type { TestCaseDraftInput } from '../types';

const input: TestCaseDraftInput = {
  applicationId: 'app-1',
  targetFileId: 'api-1',
  targetFileType: 'api',
  targetPath: '/foo.api.json',
  name: '正常查询',
  enabled: true,
  source: 'manual',
  tags: ['smoke'],
  content: { kind: 'api', method: 'GET' },
};

describe('test case draft storage', () => {
  it('normalizes json columns from backend draft rows', () => {
    const draft = normalizeTestCaseDraft({
      caseId: 'case-1',
      targetFileId: 'api-1',
      targetFileType: 'api',
      name: 'case',
      enabled: true,
      source: 'ai',
      tagsJson: '["ai","smoke"]',
      contentJson: '{"kind":"api","method":"GET"}',
      lastRunJson:
        '{"status":"passed","duration":1,"logs":[],"requestLogs":[],"assertionResults":[]}',
    });

    expect(draft.tags).toEqual(['ai', 'smoke']);
    expect(draft.content).toMatchObject({ kind: 'api', method: 'GET' });
    expect(draft.lastRun?.status).toBe('passed');
  });

  it('creates local session drafts when backend persistence is unavailable', () => {
    const draft = createLocalTestCaseDraft(input);

    expect(draft.caseId).toMatch(/^local-api-1-/);
    expect(draft.targetFileId).toBe('api-1');
    expect(draft.targetFileType).toBe('api');
    expect(draft.tags).toEqual(['smoke']);
    expect(draft.content).toMatchObject({ kind: 'api', method: 'GET' });
    expect(draft.createdAt).toBeDefined();
  });

  it('uses the backend draft endpoints', async () => {
    const request = vi.fn(async (path: string, options?: unknown) => {
      if (path.endsWith('/batch')) return { data: [{ ...input, caseId: 'case-batch' }] };
      if (
        options &&
        typeof options === 'object' &&
        (options as { method?: string }).method === 'GET'
      ) {
        return { data: [{ ...input, caseId: 'case-list' }] };
      }
      if (
        options &&
        typeof options === 'object' &&
        (options as { method?: string }).method === 'POST'
      ) {
        return { data: { ...input, caseId: 'case-create' } };
      }
      if (
        options &&
        typeof options === 'object' &&
        (options as { method?: string }).method === 'PUT'
      ) {
        return { data: { ...input, caseId: 'case-update', name: 'updated' } };
      }
      return { data: null };
    });
    const client = createTestCaseDraftClient({
      backend: { applicationId: 'app-1', request },
    } as PluginContext);

    expect(client).toBeDefined();
    await expect(client?.list({ targetFileId: 'api-1' })).resolves.toHaveLength(1);
    await expect(client?.create(input)).resolves.toMatchObject({ caseId: 'case-create' });
    await expect(client?.update('case-create', { name: 'updated' })).resolves.toMatchObject({
      name: 'updated',
    });
    await expect(client?.batch([input])).resolves.toHaveLength(1);
    await expect(client?.remove('case-create')).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledWith(
      '/ide/test-cases/draft',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(request).toHaveBeenCalledWith(
      '/ide/test-cases/draft/case-create',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
