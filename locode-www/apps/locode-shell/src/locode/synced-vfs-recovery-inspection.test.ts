import { Buffer } from 'node:buffer';
import { IndexedDBFileSystemAdapter, type FileContent, type DocType } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocodeApiClient, LocodeRequestOptions } from './client';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type {
  WorkspaceSyncContentResult,
  WorkspaceSyncManifestNode,
} from './workspace-sync-protocol';

const adapters: LocodeSyncedVfsAdapter[] = [];
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});
afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  disposeLocodeDraftLinkStore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const bytes = (content: FileContent) =>
  Buffer.byteLength(
    typeof content === 'string' ? content : JSON.stringify(content, null, 2),
    'utf8',
  );

async function fixture(docType: DocType, local: FileContent, remote: FileContent) {
  const projectId = crypto.randomUUID();
  const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
  await baseVfs.initialize(projectId);
  const localTime = 1700000000000;
  const remoteTime = 1800000000000;
  const clock = vi.spyOn(Date, 'now').mockReturnValue(localTime);
  const node = await baseVfs.createFile(projectId, null, 'Source', docType, local, {
    id: 'artifact',
  });
  clock.mockRestore();
  await baseVfs.putFileSyncState(projectId, {
    fileId: node.id,
    docType,
    remoteId: 'native-artifact',
    localRevision: 3,
    remoteNodeRevision: '3',
    remoteContentRevision: '3',
    status: 'recovery',
    updatedAt: localTime,
  });
  await baseVfs.putWorkspaceMeta(projectId, {
    key: 'workspace-sync:generation',
    value: '0',
    updatedAt: localTime,
  });
  const remoteNode: WorkspaceSyncManifestNode = {
    id: node.id,
    remoteId: 'native-artifact',
    type: 'file',
    docType,
    name: node.name,
    parentId: null,
    createdAt: localTime,
    updatedAt: remoteTime,
    nodeRevision: '4',
    contentRevision: '5',
  };
  let remoteNodes = [remoteNode];
  let items: WorkspaceSyncContentResult[] = [
    {
      nodeId: node.id,
      remoteId: 'native-artifact',
      docType,
      nodeRevision: '4',
      contentRevision: '5',
      status: 'ok',
      draft: { docContent: remote },
    },
  ];
  const request = vi.fn<(path: string, options?: LocodeRequestOptions) => Promise<unknown>>(
    async (path) => {
      if (path.endsWith('/contents:batch'))
        return { applicationId: projectId, revision: '9', items: structuredClone(items) };
      if (!path.endsWith('/snapshot')) throw new Error(`Unexpected request: ${path}`);
      return {
        applicationId: projectId,
        generation: '1',
        projectRevision: '20',
        mode: 'v2',
        revision: '9',
        minRetainedRevision: '0',
        fileTree: { version: 1, applicationId: projectId, nodes: remoteNodes, tombstones: [] },
        workspaceSync: { protocolVersion: 2, mode: 'v2', revision: '9', minRetainedRevision: '0' },
      };
    },
  );
  const adapter = new LocodeSyncedVfsAdapter({
    applicationId: projectId,
    scopeKey: projectId,
    baseVfs,
    client: { request } as unknown as LocodeApiClient,
  });
  adapters.push(adapter);
  // Metadata tests isolate decoded serialization; batch regressions below use the real decoder.
  const decode = vi
    .spyOn(
      adapter as unknown as { decodeSharedFileContent: (...args: unknown[]) => unknown },
      'decodeSharedFileContent',
    )
    .mockReturnValue({
      docType,
      content: remote,
      ...(docType === 'react-page' ? { reactPageProject: remote } : {}),
    });
  const evidence = async () => {
    const nodes = (await baseVfs.getWorkspaceSnapshot(projectId)).nodes;
    return {
      nodes,
      states: await baseVfs.listFileSyncStates(projectId),
      outbox: await baseVfs.listOutboxRecords(projectId),
      conflicts: await baseVfs.listWorkspaceConflicts(projectId),
      contents: Object.fromEntries(
        await Promise.all(
          nodes
            .filter((file) => file.type === 'file' && file.contentCached)
            .map(async (file) => [file.id, await baseVfs.readFile(projectId, file.id)]),
        ),
      ),
      generation: await baseVfs.getWorkspaceMeta(projectId, 'workspace-sync:generation'),
      revision: await baseVfs.getWorkspaceMeta(projectId, 'workspace-sync:revision'),
      projectRevision: await baseVfs.getWorkspaceMeta(projectId, 'workspace-sync:project-revision'),
      bases: await Promise.all(
        nodes.map((file) => baseVfs.getWorkspaceMeta(projectId, `workspace-sync:base:${file.id}`)),
      ),
    };
  };
  return {
    projectId,
    baseVfs,
    adapter,
    node,
    request,
    decode,
    remoteNode,
    remoteItem: structuredClone(items[0]!),
    setRemoteNodes: (next: WorkspaceSyncManifestNode[]) => {
      remoteNodes = next;
    },
    setItems: (next: WorkspaceSyncContentResult[]) => {
      items = next;
    },
    localTime,
    remoteTime,
    evidence,
  };
}

describe('recovery preview availability and version metadata', () => {
  it.each([undefined, 'unregistered-type'])(
    'reports damaged local document type %s without rewriting content or the original queued request',
    async (docType) => {
      const f = await fixture('requirement', '本地未同步正文', '远端正文');
      const db = await (
        f.baseVfs as unknown as { getDB(projectId: string): Promise<IDBDatabase> }
      ).getDB(f.projectId);
      const transaction = db.transaction('fs_nodes', 'readwrite');
      const damaged: Record<string, unknown> = { ...f.node, docType };
      if (docType === undefined) delete damaged.docType;
      transaction.objectStore('fs_nodes').put(damaged);
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
      await f.baseVfs.createFile(f.projectId, null, 'Menu', 'menu', {}, { id: 'valid-menu' });
      await f.baseVfs.putOutboxRecord(f.projectId, {
        id: 'original-request',
        projectId: f.projectId,
        transactionId: 'original-transaction',
        aggregateIds: [f.node.id],
        state: 'failed',
        expectedGeneration: '0',
        payload: { retained: 'original frozen request', source: '本地未同步正文' },
        localRevisions: { [f.node.id]: 3 },
        attempts: 1,
        nextAttemptAt: 0,
        createdAt: 1,
        updatedAt: 1,
      });
      const before = await f.evidence();
      const details = await f.adapter.getSyncDetails(f.projectId);
      expect(details.fileIssues).toEqual([
        expect.objectContaining({
          fileId: f.node.id,
          code: 'WORKSPACE_FILE_RECOVERY_REQUIRED',
          localContentAvailable: true,
          remoteIdentityKnown: true,
        }),
      ]);
      expect(details.fileIssues?.[0]?.message).toContain('本地文件类型信息缺失或损坏');
      expect(details.summary.recoveryRequired).toBe(1);
      const preview = await f.adapter.inspectSyncRecovery(f.projectId, f.node.id, {
        localOnly: true,
      });
      expect(preview.localContent).toBe('本地未同步正文');
      expect(await f.evidence()).toEqual(before);
      expect(f.request).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['page', { name: '本地页面' }, { name: '远端页面' }],
    ['mobile', { surface: 'mobile', name: '本地' }, { surface: 'mobile', name: '远端' }],
    ['api', { nodes: [], name: '本地接口' }, { nodes: [], name: '远端接口' }],
    ['flow', { attrs: { name: '本地流程' } }, { attrs: { name: '远端流程' } }],
    ['requirement', '', '远端'],
    ['tableDesign', { tables: [], name: '本地表设计' }, { tables: [], name: '远端表设计' }],
    ['ontology', { objects: [], name: '本地模型' }, { objects: [], name: '远端模型' }],
    ['plan', '本地计划', '远端计划'],
  ] as const)(
    'reports %s timestamps and UTF-8 sizes without changing the local baseline',
    async (docType, local, remote) => {
      const f = await fixture(docType, local, remote);
      const before = await f.evidence();
      const preview = await f.adapter.inspectSyncRecovery(f.projectId, f.node.id);
      expect(preview.localVersion).toMatchObject({
        available: true,
        updatedAt: f.localTime,
        byteSize: bytes(local),
      });
      expect(preview.remoteVersion).toMatchObject({
        available: true,
        updatedAt: f.remoteTime,
        byteSize: bytes(remote),
      });
      expect(preview.restore?.allowed).toBe(true);
      expect(preview.deletion?.allowed).toBe(false);
      expect(preview.localContent).toEqual(local);
      expect(preview.remoteContent).toEqual(remote);
      expect(f.decode).toHaveBeenCalledTimes(1);
      expect(f.request.mock.calls.map(([path]) => path.split('/').at(-1))).toEqual([
        'snapshot',
        'contents:batch',
      ]);
      expect(await f.evidence()).toEqual(before);
    },
  );

  it('returns local metadata and actionable reasons when the remote snapshot is unreachable', async () => {
    const f = await fixture('requirement', '本地', 'remote');
    const before = await f.evidence();
    f.request.mockRejectedValue(new Error('snapshot network unavailable'));
    const preview = await f.adapter.inspectSyncRecovery(f.projectId, f.node.id);
    expect(preview.localVersion).toMatchObject({
      available: true,
      updatedAt: f.localTime,
      byteSize: 6,
    });
    expect(preview.remoteRevisions).toBeUndefined();
    expect(preview.remoteVersion).toMatchObject({
      available: false,
      reason: 'snapshot network unavailable',
    });
    expect(preview.restore).toEqual({ allowed: false, reason: 'snapshot network unavailable' });
    expect(preview.deletion).toEqual({ allowed: false, reason: 'snapshot network unavailable' });
    expect(f.decode).not.toHaveBeenCalled();
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(await f.evidence()).toEqual(before);
  });

  it('keeps local storage errors visible while still inspecting the remote option', async () => {
    const f = await fixture('requirement', 'local', 'remote');
    vi.spyOn(f.baseVfs, 'readFile').mockRejectedValueOnce(
      new Error('IndexedDB content read failed'),
    );
    const preview = await f.adapter.inspectSyncRecovery(f.projectId, f.node.id);
    expect(preview.localVersion).toMatchObject({
      available: false,
      reason: 'IndexedDB content read failed',
    });
    expect(preview.localVersion?.byteSize).toBeUndefined();
    expect(preview.remoteVersion?.available).toBe(true);
    expect(preview.restore?.allowed).toBe(true);
  });

  it('counts the complete React project and its newest module timestamp', async () => {
    const localSource = 'export default () => "本地";';
    const moduleSource = 'export const title = "模块";';
    const localProject = {
      source: localSource,
      entry: 'Source.page.tsx',
      modules: { './Child.tsx': moduleSource },
    };
    const remoteProject = {
      source: 'export default () => "远端";',
      entry: 'Source.page.tsx',
      modules: { './Child.tsx': 'export const remote = true;' },
    };
    const f = await fixture('react-page', localSource, remoteProject);
    const moduleTime = f.localTime + 5000;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(moduleTime);
    await f.baseVfs.createFile(f.projectId, null, 'Child', 'react-page-module', moduleSource, {
      id: `react-page-module:${f.node.id}:Child.tsx`,
    });
    clock.mockRestore();
    const preview = await f.adapter.inspectSyncRecovery(f.projectId, f.node.id);
    expect(preview.localVersion).toMatchObject({
      available: true,
      updatedAt: moduleTime,
      byteSize: bytes(localProject),
    });
    expect(preview.remoteVersion).toMatchObject({
      available: true,
      updatedAt: f.remoteTime,
      byteSize: bytes(remoteProject),
    });
    expect(preview.localContent).toEqual(localProject);
    expect(preview.remoteContent).toEqual(remoteProject);
    expect(f.decode).toHaveBeenCalledTimes(1);
  });

  it('does not call a React project available when a persisted module body is missing', async () => {
    const f = await fixture('react-page', 'export default () => null;', {
      source: 'remote',
      entry: 'Source.page.tsx',
      modules: {},
    });
    const memberId = `react-page-module:${f.node.id}:Missing.tsx`;
    await f.baseVfs.applyRemoteMetadataSnapshot(
      f.projectId,
      [
        {
          node: {
            id: memberId,
            type: 'file',
            docType: 'react-page-module',
            name: 'Missing',
            path: '/Missing.tsx',
            parentId: null,
            createdAt: 1,
            updatedAt: 1,
            contentCached: false,
          },
          state: {
            fileId: memberId,
            docType: 'react-page-module',
            localRevision: 0,
            status: 'metadata-only',
            updatedAt: 1,
          },
        },
      ],
      [],
      { mode: 'merge' },
    );
    const preview = await f.adapter.inspectSyncRecovery(f.projectId, f.node.id);
    expect(preview.localVersion?.available).toBe(false);
    expect(preview.localVersion?.reason).toMatch(/模块.*缺失/);
    expect(preview.localVersion?.byteSize).toBeUndefined();
    expect(preview.remoteVersion?.available).toBe(true);
  });
});

async function addMarkdownTarget(f: Awaited<ReturnType<typeof fixture>>, id: string) {
  const node = await f.baseVfs.createFile(f.projectId, null, id, 'requirement', `local ${id}`, {
    id,
  });
  await f.baseVfs.putFileSyncState(f.projectId, {
    fileId: id,
    docType: 'requirement',
    remoteId: `native-${id}`,
    localRevision: 2,
    status: 'recovery',
    updatedAt: 1,
  });
  const remoteNode: WorkspaceSyncManifestNode = {
    ...f.remoteNode,
    id,
    name: node.name,
    remoteId: `native-${id}`,
  };
  const item: WorkspaceSyncContentResult = {
    ...f.remoteItem,
    nodeId: id,
    remoteId: `native-${id}`,
    draft: { docContent: `remote ${id}` },
  };
  return { node: remoteNode, item };
}

describe('batched read-only recovery inspection', () => {
  it('rejects malformed remote React drafts instead of presenting an invented empty project', async () => {
    const source = 'export default () => <div>local work</div>;';
    const f = await fixture('react-page', source, {});
    f.decode.mockRestore();
    f.setItems([
      {
        ...f.remoteItem,
        draft: {
          pageDefinition: {
            config: {
              type: 'react-page',
              modules: { './View.tsx': 'export const View = () => null;' },
            },
          },
        },
      },
    ]);
    const before = await f.evidence();
    const preview = await f.adapter.inspectSyncRecovery(f.projectId, f.node.id);
    expect(preview.localContent).toMatchObject({ source, modules: {} });
    expect(preview.localVersion?.available).toBe(true);
    expect(preview.remoteContent).toBeUndefined();
    expect(preview.remoteVersion?.available).toBe(false);
    expect(preview.remoteVersion?.reason).toBeTruthy();
    expect(preview.remoteVersion?.byteSize).toBeUndefined();
    expect(preview.restore?.allowed).toBe(false);
    expect(await f.baseVfs.readFile(f.projectId, f.node.id)).toBe(source);
    expect(await f.evidence()).toEqual(before);
  });

  it.each([0, 1])(
    'bounds 101 targets to 100/1 requests and retains other remote results when batch %s fails',
    async (failedBatch) => {
      const f = await fixture('requirement', 'local first', 'remote first');
      f.decode.mockRestore();
      const targets = await Promise.all(
        Array.from({ length: 100 }, (_, index) => addMarkdownTarget(f, `target-${index}`)),
      );
      const remoteNodes = [f.remoteNode, ...targets.map((target) => target.node)];
      f.setRemoteNodes(remoteNodes);
      f.setItems([f.remoteItem, ...targets.map((target) => target.item)]);
      const request = f.request.getMockImplementation()!;
      const sizes: number[] = [];
      f.request.mockImplementation(async (path, options) => {
        if (path.endsWith('/contents:batch')) {
          const index = sizes.length;
          sizes.push((options?.body as unknown[]).length);
          if (index === failedBatch) throw new Error(`batch ${index} unavailable`);
        }
        return request(path, options);
      });
      const before = await f.evidence();
      const previews = await f.adapter.inspectSyncRecoveries(
        f.projectId,
        remoteNodes.map((node) => node.id),
      );
      expect(sizes).toEqual([100, 1]);
      expect(previews).toHaveLength(101);
      expect(previews.filter((preview) => preview.remoteVersion?.available)).toHaveLength(
        failedBatch === 0 ? 1 : 100,
      );
      for (const [index, preview] of previews.entries()) {
        if (Math.floor(index / 100) === failedBatch) {
          expect(preview.remoteContent).toBeUndefined();
          expect(preview.remoteVersion).toMatchObject({
            available: false,
            reason: `batch ${failedBatch} unavailable`,
          });
          expect(preview.restore?.allowed).toBe(false);
        } else {
          expect(typeof preview.remoteContent).toBe('string');
          expect(preview.restore?.allowed).toBe(true);
        }
        expect(preview.localVersion?.available).toBe(true);
      }
      expect(f.request.mock.calls.map(([path]) => path.split('/').at(-1))).toEqual([
        'snapshot',
        'contents:batch',
        'contents:batch',
      ]);
      expect(await f.evidence()).toEqual(before);
    },
  );

  it('retains later readable remote versions when an earlier deletion identity lookup fails', async () => {
    const f = await fixture('requirement', 'local first', 'remote first');
    f.decode.mockRestore();
    const second = await addMarkdownTarget(f, 'second');
    f.setRemoteNodes([second.node]);
    f.setItems([second.item]);
    vi.spyOn(
      f.adapter as unknown as {
        loadDraftLink(projectId: string, fileId: string): Promise<unknown>;
      },
      'loadDraftLink',
    ).mockRejectedValue(new Error('first deletion link unreadable'));
    const before = await f.evidence();
    const previews = await f.adapter.inspectSyncRecoveries(f.projectId, [
      f.node.id,
      second.node.id,
    ]);
    expect(previews[0]!.deletion).toEqual({
      allowed: false,
      reason: 'first deletion link unreadable',
    });
    expect(previews[0]!.localContent).toBe('local first');
    expect(previews[1]).toMatchObject({
      localContent: 'local second',
      remoteContent: 'remote second',
      remoteVersion: { available: true },
      restore: { allowed: true },
    });
    expect(await f.evidence()).toEqual(before);
  });

  it('rejects accepting a readable remote member when its atomic group has a remotely absent local member', async () => {
    const f = await fixture('requirement', 'local first', 'remote first');
    f.decode.mockRestore();
    await addMarkdownTarget(f, 'second');
    await f.baseVfs.putOutboxRecord(f.projectId, {
      id: 'retained-group',
      projectId: f.projectId,
      transactionId: 'group',
      aggregateIds: [f.node.id, 'second'],
      state: 'failed',
      expectedGeneration: '1',
      payload: { retained: 'original request, never replayed' },
      localRevisions: { artifact: 3, second: 2 },
      attempts: 1,
      nextAttemptAt: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    for (const [key, value] of [
      ['workspace-sync:generation', '1'],
      ['workspace-sync:revision', '9'],
      ['workspace-sync:project-revision', '20'],
    ])
      await f.baseVfs.putWorkspaceMeta(f.projectId, { key: key!, value, updatedAt: 1 });
    // The regression concerns the final recovery validation, independent of ordinary bootstrap.
    vi.spyOn(
      f.adapter as unknown as {
        ensureWorkspaceSyncReady(projectId: string): Promise<void>;
      },
      'ensureWorkspaceSyncReady',
    ).mockResolvedValue();
    const preview = await f.adapter.inspectSyncRecovery(f.projectId, f.node.id);
    expect(preview).toMatchObject({
      remoteContent: 'remote first',
      remoteVersion: { available: true },
      restore: { allowed: false },
    });
    const before = await f.evidence();
    await expect(
      f.adapter.resolveFileConflict(f.projectId, f.node.id, 'accept-remote', {
        expectedLocalRevisions: preview.expectedLocalRevisions,
        expectedRemoteRevisions: preview.remoteRevisions,
      }),
    ).rejects.toMatchObject({ code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED' });
    expect(await f.baseVfs.readFile(f.projectId, 'second')).toBe('local second');
    expect(await f.evidence()).toEqual(before);
    expect(await f.adapter.listSyncRecoveryBackups(f.projectId)).toEqual([]);
    expect(
      f.request.mock.calls.every(
        ([path]) => path.endsWith('/snapshot') || path.endsWith('/contents:batch'),
      ),
    ).toBe(true);
  });

  it('reads multiple targets in one snapshot and one content batch with the real decoder', async () => {
    const f = await fixture('requirement', 'local first', 'remote first');
    f.decode.mockRestore();
    const second = await addMarkdownTarget(f, 'second');
    f.setRemoteNodes([f.remoteNode, second.node]);
    f.setItems([f.remoteItem, second.item]);
    const before = await f.evidence();
    const previews = await f.adapter.inspectSyncRecoveries(f.projectId, [
      f.node.id,
      'second',
      f.node.id,
    ]);
    expect(previews.map((preview) => preview.fileId)).toEqual([f.node.id, 'second']);
    expect(previews.map((preview) => preview.localContent)).toEqual([
      'local first',
      'local second',
    ]);
    expect(previews.map((preview) => preview.remoteContent)).toEqual([
      'remote first',
      'remote second',
    ]);
    expect(
      previews.every((preview) => preview.remoteVersion?.available && preview.restore?.allowed),
    ).toBe(true);
    expect(f.request.mock.calls.map(([path]) => path.split('/').at(-1))).toEqual([
      'snapshot',
      'contents:batch',
    ]);
    expect(f.request.mock.calls[1]![1]).toMatchObject({
      method: 'POST',
      body: [
        { remoteId: 'native-artifact', docType: 'requirement', contentRevision: '5' },
        { remoteId: 'native-second', docType: 'requirement', contentRevision: '5' },
      ],
    });
    expect(await f.evidence()).toEqual(before);
  });

  it('returns local previews without any network request in local-only mode', async () => {
    const f = await fixture('requirement', '', 'remote');
    f.request.mockRejectedValue(new Error('network must not run'));
    const before = await f.evidence();
    const previews = await f.adapter.inspectSyncRecoveries(f.projectId, [f.node.id], {
      localOnly: true,
    });
    expect(previews).toHaveLength(1);
    expect(previews[0]).toMatchObject({
      localContent: '',
      localContents: { artifact: '' },
      localVersion: { available: true, byteSize: 0 },
    });
    expect(previews[0]!.remoteContent).toBeUndefined();
    expect(previews[0]!.remoteVersion).toBeUndefined();
    expect(previews[0]!.restore).toBeUndefined();
    expect(f.request).not.toHaveBeenCalled();
    expect(f.decode).not.toHaveBeenCalled();
    expect(await f.evidence()).toEqual(before);
  });

  it('keeps the selected remote preview when another member of its recovery group is unavailable', async () => {
    const f = await fixture('requirement', 'local first', 'remote first');
    f.decode.mockRestore();
    const second = await addMarkdownTarget(f, 'second');
    f.setRemoteNodes([f.remoteNode, second.node]);
    f.setItems([f.remoteItem, { ...second.item, status: 'not_found', draft: undefined }]);
    await f.baseVfs.putOutboxRecord(f.projectId, {
      id: 'group-job',
      projectId: f.projectId,
      transactionId: 'group',
      aggregateIds: [f.node.id, 'second'],
      state: 'failed',
      payload: { retained: true },
      localRevisions: { artifact: 3, second: 2 },
      attempts: 1,
      nextAttemptAt: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    const before = await f.evidence();
    const previews = await f.adapter.inspectSyncRecoveries(f.projectId, [f.node.id, 'second']);
    expect(previews[0]).toMatchObject({
      remoteContent: 'remote first',
      remoteVersion: { available: true },
      restore: { allowed: false },
    });
    expect(previews[1]!.remoteVersion?.available).toBe(false);
    expect(previews[1]!.remoteVersion?.reason).toBeTruthy();
    expect(previews.every((preview) => !preview.restore?.allowed)).toBe(true);
    expect(f.request).toHaveBeenCalledTimes(2);
    expect(await f.evidence()).toEqual(before);
  });

  it('allows cleanup of an absent React bundle while retaining its owner, directories and empty modules locally', async () => {
    const source = 'export default () => null;';
    const f = await fixture('react-page', source, {
      source: 'remote',
      entry: 'Source.page.tsx',
      modules: {},
    });
    const rootId = `react-page-module-dir:${f.node.id}:root`;
    const moduleId = `react-page-module:${f.node.id}:Empty.tsx`;
    await f.baseVfs.createDirectory(f.projectId, null, 'Source.modules', { id: rootId });
    await f.baseVfs.createFile(f.projectId, rootId, 'Empty', 'react-page-module', '', {
      id: moduleId,
    });
    f.setRemoteNodes([]);
    const before = await f.evidence();
    const [preview] = await f.adapter.inspectSyncRecoveries(f.projectId, [moduleId]);
    expect(preview).toMatchObject({
      ownerFileId: f.node.id,
      localContent: { source, entry: 'Source.page.tsx', modules: { './Empty.tsx': '' } },
      localContents: { [f.node.id]: source, [moduleId]: '' },
      localVersion: { available: true },
      remoteVersion: { available: false },
      restore: { allowed: false },
      deletion: { allowed: true },
    });
    expect(preview!.affectedFileIds).toEqual(expect.arrayContaining([f.node.id, rootId, moduleId]));
    expect(Object.values(preview!.remoteRevisions!).every((revision) => !revision.exists)).toBe(
      true,
    );
    expect(f.request.mock.calls.map(([path]) => path.split('/').at(-1))).toEqual(['snapshot']);
    expect(f.decode).not.toHaveBeenCalled();
    expect(await f.evidence()).toEqual(before);
  });
});
