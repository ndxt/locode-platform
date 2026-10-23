import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocodeWorkspaceAdapter } from '../../../../vendor/claude-lib/packages/locode-bridge/src/locodeWorkspaceAdapter';
import { LocodeArtifactService } from '../../../../vendor/claude-lib/packages/locode-mcp/src/artifactService';
import { MemoryStageRepository } from '../../../../vendor/claude-lib/packages/locode-mcp/src/stageRepository';
import { createLocodeArtifactRuntimeTools } from '../../../../vendor/claude-lib/packages/locode-mcp/src/runtimeTools';
import type { RuntimeTool } from '../../../../vendor/claude-lib/packages/core/src/tools/types';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type { LocodeApiClient, LocodeRequestOptions } from './client';
import { disposeLocodeDraftLinkStore } from './draft-link-store';

const requirement = {
  path: '/workspace/requirements/New.md',
  fileId: 'new-requirement',
  docType: 'requirement' as const,
};

beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  disposeLocodeDraftLinkStore();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function fixture() {
  const projectId = 'embedded-isolation';
  const source = '# Isolated requirements\n\nREQ-001: retain reviewed source.\n';
  const oldApi = {
    id: 'old-api',
    name: 'Old API',
    type: 'api-gateway',
    meta: {
      moduleId: 'abcdefghijklmnopqrstuv',
      optDesc: 'x'.repeat(257),
      routeUrl: '/old',
      taskType: 'G',
    },
    nodes: [{ id: 'start', kind: 'start', config: { httpMethod: 'GET', path: '/old' } }],
    edges: [],
  };
  const nodes = [
    {
      id: 'requirements-dir',
      type: 'directory',
      name: 'requirements',
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
      nodeRevision: '2',
    },
    {
      id: 'requirement-node',
      type: 'file',
      fileType: 'md',
      docType: 'requirement',
      remoteId: 'new-requirement',
      name: 'New',
      parentId: 'requirements-dir',
      createdAt: 1,
      updatedAt: 1,
      nodeRevision: '2',
      contentRevision: '3',
    },
    {
      id: 'api-node',
      type: 'file',
      fileType: 'api',
      remoteId: 'old-api',
      name: 'Old',
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
      nodeRevision: '2',
      contentRevision: '3',
    },
  ];
  let revision = '5';
  const requests: Array<{ path: string; method: string; body?: unknown }> = [];
  const response = async (path: string, options?: LocodeRequestOptions): Promise<unknown> => {
    requests.push({ path, method: options?.method ?? 'GET', body: options?.body });
    if (path.endsWith('/snapshot'))
      return {
        applicationId: projectId,
        mode: 'v2',
        generation: '7',
        projectRevision: '0',
        revision,
        minRetainedRevision: '0',
        fileTree: { version: 1, applicationId: projectId, nodes, tombstones: [], updatedAt: '' },
      };
    if (path.endsWith('/changes'))
      return {
        applicationId: projectId,
        mode: 'v2',
        generation: '7',
        projectRevision: '0',
        revision,
        resetRequired: false,
        changes: [],
      };
    if (path === `/app/info/${projectId}`)
      return { applicationId: projectId, topUnit: 'tenant', generation: '7' };
    if (path.includes('/app/module/list/'))
      return [{ moduleId: 'abcdefghijklmnopqrstuv', applicationId: projectId, moduleType: 'B' }];
    if (path.endsWith('/draft/query')) return { objList: [], totalRows: 0 };
    if (path.includes('/app/document/list/'))
      return [
        {
          docId: 'new-requirement',
          docName: 'New',
          docType: 'requirement',
          applicationId: projectId,
        },
      ];
    if (path === '/app/document/new-requirement')
      return {
        docId: 'new-requirement',
        docName: 'New',
        docType: 'requirement',
        applicationId: projectId,
        docContent: source,
      };
    if (path.endsWith('/contents:batch') || path.endsWith('/contents'))
      return {
        applicationId: projectId,
        items: [
          {
            remoteId: 'new-requirement',
            fileType: 'md',
            nodeId: 'requirement-node',
            status: 'ok',
            nodeRevision: '2',
            contentRevision: '3',
            draft: {
              docId: 'new-requirement',
              docName: 'New',
              docType: 'requirement',
              applicationId: projectId,
              docContent: source,
            },
          },
        ],
      };
    if (path.endsWith('/commit')) {
      const command = options!.body as {
        expectedGeneration: string;
        baseRevision: string;
        operations: Array<{ node?: { remoteId?: string }; draft?: unknown }>;
      };
      expect(command.expectedGeneration).toBe('7');
      expect(command.baseRevision).toBe('5');
      expect(command.operations).toHaveLength(1);
      expect(command.operations[0]!.node?.remoteId).toBe('new-requirement');
      revision = '6';
      return {
        applicationId: projectId,
        generation: '7',
        projectRevision: '0',
        revision,
        status: 'committed',
      };
    }
    throw new Error(`Unexpected backend access: ${path}`);
  };
  const base = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
  const vfs = new LocodeSyncedVfsAdapter({
    applicationId: projectId,
    baseVfs: base,
    client: { request: response } as LocodeApiClient,
    scopeKey: projectId,
  });
  await vfs.initialize(projectId);
  await vfs.getSyncSummary(projectId);
  await vfs.flushPendingChanges(projectId);
  vi.clearAllTimers();
  await base.writeRemoteFileAtomic(
    projectId,
    'requirement-node',
    source,
    (await base.getFileSyncState(projectId, 'requirement-node'))!,
    '7',
  );
  await base.writeRemoteFileAtomic(
    projectId,
    'api-node',
    oldApi,
    (await base.getFileSyncState(projectId, 'api-node'))!,
    '7',
  );
  await base.writeFileAtomic(projectId, 'api-node', oldApi);
  const workspace = createLocodeWorkspaceAdapter({ projectId, vfs });
  const repository = new MemoryStageRepository();
  const service = new LocodeArtifactService({
    applicationId: projectId,
    baseUrl: 'https://fixture.test',
    stageRepository: repository,
    fetchImpl: async (url, init) =>
      Response.json({
        code: 0,
        data: await response(new URL(String(url)).pathname.replace(/^\/locode2\/api/, ''), {
          method: init?.method as never,
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        }),
      }),
  });
  const tools = createLocodeArtifactRuntimeTools(service, {
    prepareArtifactStage: (scope) => workspace.prepareArtifactStage(scope),
    resolveArtifactReference: (path, saved, requireSynced) =>
      workspace.resolveArtifactReference(path, saved, requireSynced),
    refreshWorkspace: () => workspace.refreshAfterRemoteWrite(),
  });
  const run = async (name: string, input: unknown) => {
    const tool = tools.find((item) => item.name === name)!;
    const execution = tool.execute(input, {
      toolUseId: 'isolated-operation',
      services: {
        workspace,
        currentDirectory: '/workspace',
        sessionId: 'isolated-session',
        abortSignal: new AbortController().signal,
        appState: { get: () => ({}) },
        permissionChannel: {
          // The permission protocol returns its decision as the generator's completion value.
          // eslint-disable-next-line require-yield
          async *request() {
            return { behavior: 'allow' };
          },
        },
      },
    } as unknown as Parameters<RuntimeTool['execute']>[1]);
    let result = await execution.next();
    while (!result.done) result = await execution.next();
    return result.value;
  };
  requests.length = 0;
  return {
    base,
    vfs,
    workspace,
    run,
    requests,
    source,
    oldApi,
    projectId,
    cleanup: () => {
      workspace.dispose();
      vfs.dispose();
    },
  };
}

describe('embedded artifact target isolation through the native VFS and runtime tools', () => {
  it('validates, diffs, stages and commits the selected Markdown without flushing the older invalid API', async () => {
    const f = await fixture();
    const before = await f.base.getFileSyncState(f.projectId, 'api-node');
    const flush = vi.spyOn(f.vfs, 'flushPendingChanges');
    const reconcile = vi.spyOn(f.vfs, 'reconcileRemoteCopies');
    try {
      for (const name of ['validate', 'diff']) {
        const result = await f.run(`mcp__locode_artifact__${name}`, {
          paths: [requirement],
        });
        expect(result.isError, result.content).not.toBe(true);
      }
      const staged = await f.run('mcp__locode_artifact__stage', {
        paths: [requirement],
      });
      expect(staged.isError, staged.content).not.toBe(true);
      const stageId = (staged.data as { stageId: string }).stageId;
      expect(stageId).toBeTruthy();
      expect(f.requests.some((request) => request.path.endsWith('/commit'))).toBe(false);
      const committed = await f.run('mcp__locode_artifact__commit', { stageId });
      expect(committed.isError, committed.content).not.toBe(true);
      expect(f.requests.filter((request) => request.path.endsWith('/commit'))).toHaveLength(1);
      expect(flush).not.toHaveBeenCalled();
      expect(reconcile).not.toHaveBeenCalled();
      expect(await f.base.readFile(f.projectId, 'api-node')).toEqual(f.oldApi);
      expect(await f.base.getFileSyncState(f.projectId, 'api-node')).toEqual(before);
      expect(f.requests.some((request) => request.path.includes('/dde/info/draft/old-api'))).toBe(
        false,
      );
    } finally {
      f.cleanup();
    }
  });

  it('rejects the actually selected invalid API and leaves its saved draft intact', async () => {
    const f = await fixture();
    try {
      const validated = await f.run('mcp__locode_artifact__validate', {
        paths: ['/workspace/Old.api.json'],
      });
      expect(validated.isError).not.toBe(true);
      expect(JSON.stringify(validated)).toContain('end-node-count-invalid');
      const staged = await f.run('mcp__locode_artifact__stage', {
        paths: ['/workspace/Old.api.json'],
      });
      expect(staged.isError).toBe(true);
      expect(staged.content).toContain('not synchronized');
      expect(f.requests.some((request) => request.path.endsWith('/commit'))).toBe(false);
      expect(await f.base.readFile(f.projectId, 'api-node')).toEqual(f.oldApi);
    } finally {
      f.cleanup();
    }
  });

  for (const target of ['requirement-node', 'requirements-dir']) {
    it(`keeps an unresolved ${target} outside the staging baseline`, async () => {
      const f = await fixture();
      try {
        await f.base.putFileSyncState(f.projectId, {
          ...(await f.base.getFileSyncState(f.projectId, target))!,
          status: 'recovery',
        });
        const staged = await f.run('mcp__locode_artifact__stage', {
          paths: [requirement],
        });
        expect(staged.isError).toBe(true);
        expect(staged.content).toContain('not synchronized');
        expect(f.requests).toEqual([]);
      } finally {
        f.cleanup();
      }
    });
  }
});
