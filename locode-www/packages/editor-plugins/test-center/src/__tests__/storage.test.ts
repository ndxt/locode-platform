import type { PluginContext } from '@shenbi/editor-plugin-api';
import { describe, expect, it, vi } from 'vitest';
import {
  createEmbeddedTestCaseDraft,
  loadTestCaseStatsIndex,
  loadEmbeddedTestCases,
  loadEmbeddedTestTarget,
  refreshSavedTestCaseStats,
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
    backend: {
      captureProjectGeneration: () => '9007199254740993',
      applicationId: 'app-1',
      request: backendRequest,
    },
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
  it.each([
    ['foreign application', { applicationId: 'another-app' }],
    ['null application', { applicationId: null }],
    ['foreign target', { targetFileId: 'other-api' }],
    ['missing target', { targetFileId: undefined }],
    ['empty target', { targetFileId: '' }],
    ['foreign file type', { targetFileType: 'page' }],
    ['missing file type', { targetFileType: undefined }],
    ['unknown file type', { targetFileType: 'foreign' }],
    ['missing case identity', { caseId: undefined }],
    ['missing content', { content: undefined }],
    ['null content', { content: null }],
    ['wrong content kind', { content: { kind: 'page', steps: [] } }],
  ])(
    'rejects %s before normalization, statistics writes or saved-case changes',
    async (_label, patch) => {
      const request = vi.fn(async () => ({ statsByTargetId: {} }));
      const { context, writeFile } = createContext({ tests: [] }, request);
      const invalid = { ...input, caseId: 'saved', ...patch };
      context.filesystem!.reloadFile = vi.fn(async () => ({ tests: [invalid] }));
      await expect(loadEmbeddedTestCases(context, target)).rejects.toThrow();
      await expect(refreshSavedTestCaseStats(context, target)).rejects.toThrow();
      await expect(saveEmbeddedTestCases(context, target, [invalid as never])).rejects.toThrow();
      expect(request).not.toHaveBeenCalled();
      expect(writeFile).not.toHaveBeenCalled();
      expect(context.filesystem!.readFile).not.toHaveBeenCalled();
    },
  );

  it.each([null, 'not a case', 3, []])(
    'rejects a malformed case item %j rather than creating a fallback runnable case',
    async (item) => {
      const request = vi.fn(async () => ({ statsByTargetId: {} }));
      const { context, writeFile } = createContext({ tests: [] }, request);
      context.filesystem!.reloadFile = vi.fn(async () => ({ tests: [item] }));
      await expect(refreshSavedTestCaseStats(context, target)).rejects.toThrow();
      expect(request).not.toHaveBeenCalled();
      expect(writeFile).not.toHaveBeenCalled();
    },
  );

  it('repairs only the selected native summary using saved lastRun without changing its body or other targets', async () => {
    const body = {
      nodes: [{ id: 'preserved' }],
      tests: [{ ...input, caseId: 'saved', lastRun: { status: 'passed' } }],
    };
    let summary: Record<string, unknown> = { total: 0, custom: 'preserved' };
    const other = { total: 19, passed: 17 };
    const request = vi.fn(async (_path: string, options?: unknown) => {
      const opt = options as { method?: string; body?: Record<string, unknown> } | undefined;
      if (opt?.method === 'PUT') {
        summary = opt.body!;
        return undefined;
      }
      return { statsByTargetId: { [target.id]: summary, other } };
    });
    const { context, writeFile } = createContext({ tests: [] }, request);
    context.filesystem!.reloadFile = vi.fn(async () => body);
    const result = await refreshSavedTestCaseStats(context, target);
    expect(result.content).toBe(body);
    expect(result.stats).toMatchObject({ total: 1, passed: 1, failed: 0, notRun: 0 });
    const puts = request.mock.calls.filter(
      ([, options]) => (options as { method?: string })?.method === 'PUT',
    );
    expect(puts).toEqual([
      [
        '/app/document/test-stats/app-1/api-1',
        {
          method: 'PUT',
          body: {
            custom: 'preserved',
            targetFileType: 'api',
            total: 1,
            enabled: 1,
            passed: 1,
            failed: 0,
            skipped: 0,
            notRun: 0,
            lastStatus: 'passed',
          },
        },
      ],
    ]);
    expect(other).toEqual({ total: 19, passed: 17 });
    expect(context.filesystem!.reloadFile).toHaveBeenCalledTimes(2);
    expect(context.filesystem!.readFile).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it.each(['dirty', 'unknown receipt', 'failed native read'])(
    'writes zero summaries when native reload rejects %s',
    async (reason) => {
      const request = vi.fn(async () => ({ statsByTargetId: {} }));
      const { context, writeFile } = createContext({ tests: [] }, request);
      context.filesystem!.reloadFile = vi.fn(async () => {
        throw new Error(reason);
      });
      await expect(refreshSavedTestCaseStats(context, target)).rejects.toThrow(reason);
      expect(request).not.toHaveBeenCalled();
      expect(writeFile).not.toHaveBeenCalled();
    },
  );

  it('rejects target changes and local dirty races during summary inspection before issuing a PUT', async () => {
    for (const mode of ['changed', 'dirty']) {
      const request = vi.fn(async () => ({ statsByTargetId: {} }));
      const { context } = createContext({ tests: [] }, request);
      const body = { tests: [{ ...input, caseId: 'saved' }] };
      context.filesystem!.reloadFile = vi.fn().mockResolvedValueOnce(body);
      if (mode === 'changed')
        vi.mocked(context.filesystem!.reloadFile).mockResolvedValueOnce({
          ...body,
          name: 'concurrent update',
        });
      else
        vi.mocked(context.filesystem!.reloadFile).mockRejectedValueOnce(
          new Error('local dirty race'),
        );
      await expect(refreshSavedTestCaseStats(context, target)).rejects.toThrow();
      expect(request.mock.calls).toHaveLength(1);
    }
  });

  it('reconciles a lost summary receipt through fresh reads without replaying the write', async () => {
    let summary: unknown = {};
    const request = vi.fn(async (_path: string, options?: unknown) => {
      const opt = options as { method?: string; body?: unknown } | undefined;
      if (opt?.method === 'PUT') {
        summary = opt.body;
        throw new Error('connection lost after commit');
      }
      return { statsByTargetId: { [target.id]: summary } };
    });
    const { context } = createContext({ tests: [] }, request);
    context.filesystem!.reloadFile = vi.fn(async () => ({
      tests: [{ ...input, caseId: 'saved', lastRun: { status: 'passed' } }],
    }));
    await expect(refreshSavedTestCaseStats(context, target)).resolves.toMatchObject({
      stats: { total: 1, passed: 1 },
    });
    await refreshSavedTestCaseStats(context, target);
    expect(
      request.mock.calls.filter(
        ([, options]) => (options as { method?: string })?.method === 'PUT',
      ),
    ).toHaveLength(1);
    expect(context.filesystem!.writeFile).not.toHaveBeenCalled();
  });

  it('keeps an unconfirmed summary receipt fenced on a second explicit action instead of retrying PUT', async () => {
    const request = vi.fn(async (_path: string, options?: unknown) => {
      if ((options as { method?: string })?.method === 'PUT') throw new Error('unknown response');
      return { statsByTargetId: { [target.id]: { total: 0 } } };
    });
    const { context } = createContext({ tests: [] }, request);
    context.filesystem!.reloadFile = vi.fn(async () => ({
      tests: [{ ...input, caseId: 'saved' }],
    }));
    await expect(refreshSavedTestCaseStats(context, target)).rejects.toThrow();
    await expect(refreshSavedTestCaseStats(context, target)).rejects.toThrow();
    expect(
      request.mock.calls.filter(
        ([, options]) => (options as { method?: string })?.method === 'PUT',
      ),
    ).toHaveLength(1);
    expect(context.filesystem!.writeFile).not.toHaveBeenCalled();
  });

  it('loads cases and schema from one exact clean native reload without reading stale cache', async () => {
    const { context } = createContext({ tests: [] });
    const body = {
      id: target.id,
      nodes: [{ id: 'native' }],
      tests: [
        { ...input, caseId: 'native-static' },
        { ...input, caseId: 'native-runtime' },
      ],
    };
    const reloadFile = vi.fn(async () => body);
    context.filesystem!.reloadFile = reloadFile;
    const loaded = await loadEmbeddedTestTarget(context, target);
    expect(loaded.content).toBe(body);
    expect(loaded.cases.map((item) => item.caseId)).toEqual(['native-static', 'native-runtime']);
    expect(reloadFile).toHaveBeenCalledExactlyOnceWith(target.id);
    expect(context.filesystem!.readFile).not.toHaveBeenCalled();
    expect(context.filesystem!.writeFile).not.toHaveBeenCalled();
  });

  it('propagates failed native reload without falling back to cached zero cases', async () => {
    const { context } = createContext({ tests: [] });
    const failure = new Error('The target has an unknown original operation.');
    context.filesystem!.reloadFile = vi.fn(async () => {
      throw failure;
    });
    await expect(loadEmbeddedTestCases(context, target)).rejects.toBe(failure);
    expect(context.filesystem!.readFile).not.toHaveBeenCalled();
    expect(context.filesystem!.writeFile).not.toHaveBeenCalled();
  });

  it('rejects malformed native tests instead of returning an empty successful collection', async () => {
    const { context } = createContext({ tests: [] });
    context.filesystem!.reloadFile = vi.fn(async () => ({ tests: { invalid: true } }));
    await expect(loadEmbeddedTestCases(context, target)).rejects.toThrow();
    expect(context.filesystem!.readFile).not.toHaveBeenCalled();
    expect(context.filesystem!.writeFile).not.toHaveBeenCalled();
  });

  it('saves against current working content without invoking native reload', async () => {
    const { context, getContent } = createContext({ nodes: [{ id: 'local-edit' }], tests: [] });
    const reloadFile = vi.fn(async () => {
      throw new Error('Dirty reload must never run here.');
    });
    context.filesystem!.reloadFile = reloadFile;
    await saveEmbeddedTestCases(context, target, [createEmbeddedTestCaseDraft(input)]);
    expect(reloadFile).not.toHaveBeenCalled();
    expect(getContent().nodes).toEqual([{ id: 'local-edit' }]);
    expect(getContent().tests).toHaveLength(1);
  });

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

  it('loads API definitions through VFS with a shared native baseline', async () => {
    const backendRequest = vi.fn(async () => ({
      optApiId: 'api-1',
      schemaProps: {
        gatewayEditorDocument: {
          tests: [{ ...input, caseId: 'backend-api-case', tags: ['backend'] }],
        },
      },
    }));
    const { context } = createContext(
      { id: 'api-1', tests: [{ ...input, caseId: 'vfs-api-case' }] },
      backendRequest,
    );

    const loaded = await loadEmbeddedTestCases(context, target);

    expect(backendRequest).not.toHaveBeenCalled();
    expect(context.filesystem?.readFile).toHaveBeenCalledWith('api-1');
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.caseId).toBe('vfs-api-case');
  });

  it('concurrent loads read VFS rather than independent backend snapshots', async () => {
    let resolveDraft: ((value: unknown) => void) | undefined;
    const draftPromise = new Promise<unknown>((resolve) => {
      resolveDraft = resolve;
    });
    const backendRequest = vi.fn(async () => draftPromise);
    const { context } = createContext(
      { id: 'api-1', tests: [{ ...input, caseId: 'vfs-shared-case' }] },
      backendRequest,
    );

    const firstLoad = loadEmbeddedTestCases(context, target);
    const secondLoad = loadEmbeddedTestCases(context, target);

    expect(backendRequest).not.toHaveBeenCalled();
    resolveDraft?.({
      optApiId: 'api-1',
      schemaProps: {
        gatewayEditorDocument: {
          tests: [{ ...input, caseId: 'backend-dedup-case', tags: ['backend'] }],
        },
      },
    });
    const [first, second] = await Promise.all([firstLoad, secondLoad]);

    expect(first[0]?.caseId).toBe('vfs-shared-case');
    expect(second[0]?.caseId).toBe('vfs-shared-case');
    expect(context.filesystem?.readFile).toHaveBeenCalledTimes(2);
  });

  it('loads page definitions through the versioned VFS document', async () => {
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
    const { context } = createContext(
      {
        id: 'page-1',
        tests: [
          {
            ...input,
            caseId: 'vfs-page-case',
            targetFileId: 'page-1',
            targetFileType: 'page',
            content: { kind: 'page', steps: [] },
          },
        ],
      },
      backendRequest,
    );

    const loaded = await loadEmbeddedTestCases(context, pageTarget);

    expect(backendRequest).not.toHaveBeenCalled();
    expect(context.filesystem?.readFile).toHaveBeenCalledWith('page-1');
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.caseId).toBe('vfs-page-case');
    expect(loaded[0]?.targetFileType).toBe('page');
  });

  it('loads test case stats from the application testStats document', async () => {
    const backendRequest = vi.fn(async (path: string) => {
      if (path === '/app/document/app-1/testStats') {
        return {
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

  it('saves test case stats to the application testStats document', async () => {
    const testStatsDoc = {
      version: 7,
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
    };
    const backendRequest = vi.fn(async (path: string, options?: unknown) => {
      const requestOptions = options as
        | { method?: string; body?: Record<string, unknown> }
        | undefined;
      if (path === '/app/document/app-1/testStats' && requestOptions?.method !== 'PUT') {
        return testStatsDoc;
      }
      if (path === '/app/document/test-stats/app-1/api-1' && requestOptions?.method === 'PUT') {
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

    expect(backendRequest).toHaveBeenNthCalledWith(1, '/app/document/app-1/testStats', undefined);
    expect(backendRequest).toHaveBeenNthCalledWith(2, '/app/document/test-stats/app-1/api-1', {
      method: 'PUT',
      body: expect.objectContaining({
        targetFileType: 'api',
        total: 7,
        passed: 6,
        targetExtension: 'preserved',
      }),
    });
    const putBody = backendRequest.mock.calls[1]?.[1] as { body?: Record<string, unknown> };
    expect(putBody.body).not.toHaveProperty('statsByTargetId');
  });

  it('does not PUT test case stats when the fresh testStats document read fails', async () => {
    const backendRequest = vi.fn(async (path: string, options?: unknown) => {
      const requestOptions = options as { method?: string } | undefined;
      if (path === '/app/document/app-1/testStats' && requestOptions?.method !== 'PUT') {
        throw new Error('testStats unavailable');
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
    ).rejects.toThrow('testStats unavailable');

    expect(backendRequest).toHaveBeenCalledTimes(1);
    expect(backendRequest.mock.calls.some(([, options]) => options !== undefined)).toBe(false);
  });

  it('saves API observations through VFS without an unconditional draft PUT', async () => {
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
    expect(writeFile).toHaveBeenCalledWith(
      'api-1',
      expect.objectContaining({ tests: [expect.objectContaining({ caseId: created.caseId })] }),
    );
    expect(backendRequest).not.toHaveBeenCalled();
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
