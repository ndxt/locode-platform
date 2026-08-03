import type { PluginContext } from '@shenbi/editor-plugin-api';
import { describe, expect, it, vi } from 'vitest';
import {
  createEmbeddedTestCaseDraft,
  loadTestCaseStatsIndex,
  loadEmbeddedTestCases,
  mergeTestCases,
  normalizeTestCaseDraft,
  saveTestCaseStatsForTarget,
  saveEmbeddedTestCases,
} from '../storage';
import type { TestCaseDraftInput, TestTargetFile } from '../types';

const target: TestTargetFile = {
  id: 'api-1',
  name: '正常查询',
  fileType: 'api',
  path: '/foo.api.json',
};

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

function createContext(
  initialContent: Record<string, unknown>,
  backendRequest?: (path: string, options?: unknown) => Promise<unknown>,
) {
  let content = initialContent;
  const writeFile = vi.fn(async (_fileId: string, nextContent: Record<string, unknown>) => {
    content = nextContent;
  });
  const context = {
    backend: { applicationId: 'app-1', request: backendRequest },
    filesystem: {
      readFile: vi.fn(async () => content),
      writeFile,
    },
  } as unknown as PluginContext;
  return {
    context,
    writeFile,
    getContent: () => content,
  };
}

describe('embedded test case storage', () => {
  it('normalizes legacy json columns from draft rows', () => {
    const draft = normalizeTestCaseDraft(
      {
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
      },
      input,
    );

    expect(draft.tags).toEqual(['ai', 'smoke']);
    expect(draft.content).toMatchObject({ kind: 'api', method: 'GET' });
    expect(draft.lastRun?.status).toBe('passed');
  });

  it('drops stale invalid static lastRun created by the wrong runner', () => {
    const draft = normalizeTestCaseDraft(
      {
        caseId: 'static-case',
        targetFileId: 'api-1',
        targetFileType: 'api',
        name: '静态结构检查',
        enabled: true,
        source: 'ai',
        tags: ['ai', 'static'],
        content: {
          kind: 'api-static',
          validatorVersion: 1,
          checks: ['graph'],
        },
        lastRun: {
          status: 'failed',
          duration: 0,
          logs: [
            {
              level: 'error',
              message: '当前用例不是页面用例',
              timestamp: '2026-07-03T01:00:00.000Z',
            },
          ],
          requestLogs: [],
          assertionResults: [],
          error: 'invalid-case',
        },
      },
      input,
    );

    expect(draft.lastRun).toBeUndefined();
  });

  it('creates embedded drafts with stable preset ids and metadata', () => {
    const draft = createEmbeddedTestCaseDraft({
      ...input,
      source: 'preset',
      tags: ['preset', 'blank-cert-apply-query'],
    });

    expect(draft.caseId).toBe('preset-api-1-正常查询');
    expect(draft.targetFileId).toBe('api-1');
    expect(draft.targetFileType).toBe('api');
    expect(draft.tags).toEqual(['preset', 'blank-cert-apply-query']);
    expect(draft.content).toMatchObject({ kind: 'api', method: 'GET' });
    expect(draft.createdAt).toBeDefined();
  });

  it('reads and writes tests on the target file content', async () => {
    const { context, writeFile, getContent } = createContext({
      id: 'api-1',
      type: 'api-gateway',
      tests: [{ ...input, caseId: 'case-existing', tagsJson: '["smoke"]' }],
    });

    const loaded = await loadEmbeddedTestCases(context, target);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.caseId).toBe('case-existing');

    const created = createEmbeddedTestCaseDraft({ ...input, name: '分页查询' });
    const saved = await saveEmbeddedTestCases(context, target, [...loaded, created]);

    expect(saved).toHaveLength(2);
    expect(writeFile).toHaveBeenCalledWith(
      'api-1',
      expect.objectContaining({
        id: 'api-1',
        type: 'api-gateway',
        tests: expect.arrayContaining([
          expect.objectContaining({ caseId: 'case-existing' }),
          expect.objectContaining({ caseId: created.caseId, name: '分页查询' }),
        ]),
      }),
    );
    expect(Array.isArray(getContent().tests)).toBe(true);
  });

  it('loads api tests from backend gateway editor document before local VFS', async () => {
    const backendRequest = vi.fn(async () => ({
      optApiId: 'api-1',
      schemaProps: {
        gatewayEditorDocument: {
          tests: [{ ...input, caseId: 'backend-api-case', tags: ['backend'] }],
        },
      },
    }));
    const { context } = createContext({ id: 'api-1', tests: [] }, backendRequest);

    const loaded = await loadEmbeddedTestCases(context, target);

    expect(backendRequest).toHaveBeenCalledWith('/dde/info/draft/api-1', undefined);
    expect(context.filesystem?.readFile).not.toHaveBeenCalled();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.caseId).toBe('backend-api-case');
  });

  it('deduplicates concurrent backend draft reads for the same target', async () => {
    let resolveDraft: ((value: unknown) => void) | undefined;
    const draftPromise = new Promise<unknown>((resolve) => {
      resolveDraft = resolve;
    });
    const backendRequest = vi.fn(async () => draftPromise);
    const { context } = createContext({ id: 'api-1', tests: [] }, backendRequest);

    const firstLoad = loadEmbeddedTestCases(context, target);
    const secondLoad = loadEmbeddedTestCases(context, target);

    expect(backendRequest).toHaveBeenCalledTimes(1);
    resolveDraft?.({
      optApiId: 'api-1',
      schemaProps: {
        gatewayEditorDocument: {
          tests: [{ ...input, caseId: 'backend-dedup-case', tags: ['backend'] }],
        },
      },
    });
    const [first, second] = await Promise.all([firstLoad, secondLoad]);

    expect(first[0]?.caseId).toBe('backend-dedup-case');
    expect(second[0]?.caseId).toBe('backend-dedup-case');
    expect(context.filesystem?.readFile).not.toHaveBeenCalled();
  });

  it('loads page tests from backend dataStructure before local VFS', async () => {
    const pageTarget: TestTargetFile = {
      id: 'page-1',
      name: '查询页',
      fileType: 'page',
      path: '/foo.page.json',
    };
    const backendRequest = vi.fn(async () => ({
      pageId: 'page-1',
      dataStructure: {
        tests: [
          {
            ...input,
            caseId: 'backend-page-case',
            targetFileId: 'page-1',
            targetFileType: 'page',
            content: { kind: 'page', steps: [] },
          },
        ],
      },
    }));
    const { context } = createContext({ id: 'page-1', tests: [] }, backendRequest);

    const loaded = await loadEmbeddedTestCases(context, pageTarget);

    expect(backendRequest).toHaveBeenCalledWith('/page/info/draft/page-1', undefined);
    expect(context.filesystem?.readFile).not.toHaveBeenCalled();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.caseId).toBe('backend-page-case');
    expect(loaded[0]?.targetFileType).toBe('page');
  });

  it('loads test case stats from the file module tableDesign index', async () => {
    const backendRequest = vi.fn(async (path: string) => {
      if (path === '/app/module/tableDesign/app-1_files') {
        return {
          locodeIde: {
            testCenterStats: {
              version: 1,
              statsByTargetId: {
                'api-1': {
                  targetFileType: 'api',
                  total: 7,
                  enabled: 6,
                  passed: 5,
                  failed: 1,
                  skipped: 0,
                  notRun: 1,
                  lastStatus: 'failed',
                },
              },
            },
          },
        };
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const { context } = createContext({ id: 'api-1', tests: [] }, backendRequest);

    const stats = await loadTestCaseStatsIndex(context);

    expect(stats['api-1']).toMatchObject({
      targetFileType: 'api',
      total: 7,
      enabled: 6,
      passed: 5,
      failed: 1,
      notRun: 1,
      lastStatus: 'failed',
    });
  });

  it('saves test case stats without overwriting the shared file tree tableDesign', async () => {
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      nodes: [{ id: 'api-1', type: 'file', fileType: 'api' }],
      tombstones: [],
    };
    const tableDesign = {
      rootExtension: { preserved: true },
      locodeIde: {
        fileTree,
        ideExtension: 'preserved',
        testCenterStats: {
          version: 7,
          statsExtension: { preserved: true },
          statsByTargetId: {
            'api-1': {
              targetFileType: 'api',
              total: 3,
              enabled: 3,
              passed: 2,
              failed: 1,
              skipped: 0,
              notRun: 0,
              targetExtension: 'preserved',
            },
            'page-2': {
              targetFileType: 'page',
              total: 4,
              customField: 'untouched',
            },
          },
        },
      },
    };
    const backendRequest = vi.fn(async (path: string, options?: unknown) => {
      const requestOptions = options as
        | { method?: string; body?: Record<string, unknown> }
        | undefined;
      if (path === '/app/module/tableDesign/app-1_files' && requestOptions?.method !== 'PUT') {
        return tableDesign;
      }
      if (path === '/app/module/tableDesign/app-1_files' && requestOptions?.method === 'PUT') {
        return requestOptions.body ?? {};
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const { context } = createContext({ id: 'api-1', tests: [] }, backendRequest);

    await expect(
      saveTestCaseStatsForTarget(context, target, {
        targetFileType: 'api',
        total: 7,
        enabled: 6,
        passed: 6,
        failed: 0,
        skipped: 0,
        notRun: 1,
        lastStatus: 'passed',
      }),
    ).resolves.toBe(true);

    expect(backendRequest).toHaveBeenNthCalledWith(
      1,
      '/app/module/tableDesign/app-1_files',
      undefined,
    );
    expect(backendRequest).toHaveBeenNthCalledWith(2, '/app/module/tableDesign/app-1_files', {
      method: 'PUT',
      body: expect.objectContaining({
        rootExtension: { preserved: true },
        locodeIde: expect.objectContaining({
          fileTree,
          ideExtension: 'preserved',
          testCenterStats: expect.objectContaining({
            version: 1,
            statsExtension: { preserved: true },
            statsByTargetId: expect.objectContaining({
              'api-1': expect.objectContaining({
                targetFileType: 'api',
                total: 7,
                passed: 6,
                targetExtension: 'preserved',
              }),
              'page-2': {
                targetFileType: 'page',
                total: 4,
                customField: 'untouched',
              },
            }),
          }),
        }),
      }),
    });
  });

  it('does not PUT test case stats when the fresh tableDesign read fails', async () => {
    const backendRequest = vi.fn(async (path: string, options?: unknown) => {
      const requestOptions = options as { method?: string } | undefined;
      if (path === '/app/module/tableDesign/app-1_files' && requestOptions?.method !== 'PUT') {
        throw new Error('tableDesign unavailable');
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const { context } = createContext({ id: 'api-1', tests: [] }, backendRequest);

    await expect(
      saveTestCaseStatsForTarget(context, target, {
        total: 1,
        enabled: 1,
        passed: 0,
        failed: 0,
        skipped: 0,
        notRun: 1,
      }),
    ).rejects.toThrow('tableDesign unavailable');

    expect(backendRequest).toHaveBeenCalledTimes(1);
    expect(backendRequest.mock.calls.some(([, options]) => options !== undefined)).toBe(false);
  });

  it('saves api tests to backend gateway editor document before local VFS', async () => {
    const backendRequest = vi.fn(async (path: string, options?: unknown) => {
      const requestOptions = options as { method?: string } | undefined;
      if (path === '/dde/info/draft/api-1' && !requestOptions) {
        return {
          optApiId: 'api-1',
          schemaProps: {
            gatewayEditorDocument: {
              type: 'api-gateway',
              nodes: [],
              edges: [],
            },
          },
        };
      }
      if (path === '/dde/info/draft' && requestOptions?.method === 'PUT') {
        return { optApiId: 'api-1' };
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const { context, writeFile } = createContext({ id: 'api-1', tests: [] }, backendRequest);
    const created = createEmbeddedTestCaseDraft(input);

    const saved = await saveEmbeddedTestCases(context, target, [created]);

    expect(saved).toHaveLength(1);
    expect(writeFile).not.toHaveBeenCalled();
    expect(backendRequest).toHaveBeenNthCalledWith(2, '/dde/info/draft', {
      method: 'PUT',
      body: expect.objectContaining({
        optApiId: 'api-1',
        schemaProps: expect.objectContaining({
          gatewayEditorDocument: expect.objectContaining({
            tests: [expect.objectContaining({ caseId: created.caseId })],
          }),
        }),
      }),
    });
  });

  it('merges blank cert examples without duplicating existing cases', () => {
    const existing = createEmbeddedTestCaseDraft({
      ...input,
      source: 'preset',
      tags: ['preset', 'blank-cert-apply-query'],
    });
    const incoming = createEmbeddedTestCaseDraft({
      ...input,
      source: 'preset',
      tags: ['preset', 'blank-cert-apply-query'],
      content: { kind: 'api', method: 'GET', query: { pageNo: 1 } },
    });

    const merged = mergeTestCases([existing], [incoming]);

    expect(merged).toHaveLength(1);
    expect(merged[0]?.caseId).toBe(existing.caseId);
    expect(merged[0]?.content).toMatchObject({ kind: 'api', query: { pageNo: 1 } });
  });
});
