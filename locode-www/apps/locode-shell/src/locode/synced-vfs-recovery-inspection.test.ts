import { Buffer } from 'node:buffer';
import { IndexedDBFileSystemAdapter, type FileContent, type FileType } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocodeApiClient } from './client';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';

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

async function fixture(fileType: FileType, local: FileContent, remote: FileContent) {
  const projectId = crypto.randomUUID();
  const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
  await baseVfs.initialize(projectId);
  const localTime = 1700000000000;
  const remoteTime = 1800000000000;
  const clock = vi.spyOn(Date, 'now').mockReturnValue(localTime);
  const node = await baseVfs.createFile(projectId, null, 'Source', fileType, local, {
    id: 'artifact',
  });
  clock.mockRestore();
  await baseVfs.putFileSyncState(projectId, {
    fileId: node.id,
    fileType,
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
  const remoteNode = {
    id: node.id,
    remoteId: 'native-artifact',
    type: 'file',
    fileType,
    name: node.name,
    parentId: null,
    createdAt: localTime,
    updatedAt: remoteTime,
    nodeRevision: '4',
    contentRevision: '5',
  };
  const request = vi.fn(async (path: string) => {
    if (!path.endsWith('/snapshot')) throw new Error(`Unexpected request: ${path}`);
    return {
      applicationId: projectId,
      generation: '1',
      projectRevision: '20',
      mode: 'v2',
      revision: '9',
      minRetainedRevision: '0',
      fileTree: { version: 1, applicationId: projectId, nodes: [remoteNode], tombstones: [] },
      workspaceSync: { protocolVersion: 2, mode: 'v2', revision: '9', minRetainedRevision: '0' },
    };
  });
  const adapter = new LocodeSyncedVfsAdapter({
    applicationId: projectId,
    scopeKey: projectId,
    baseVfs,
    client: { request } as unknown as LocodeApiClient,
  });
  adapters.push(adapter);
  const readRemote = vi.spyOn(adapter, 'readRemoteFile').mockResolvedValue(remote);
  const evidence = async () => ({
    nodes: (await baseVfs.getWorkspaceSnapshot(projectId)).nodes,
    states: await baseVfs.listFileSyncStates(projectId),
    outbox: await baseVfs.listOutboxRecords(projectId),
    conflicts: await baseVfs.listWorkspaceConflicts(projectId),
    local: await baseVfs.readFile(projectId, node.id),
    generation: await baseVfs.getWorkspaceMeta(projectId, 'workspace-sync:generation'),
  });
  return {
    projectId,
    baseVfs,
    adapter,
    node,
    request,
    readRemote,
    localTime,
    remoteTime,
    evidence,
  };
}

describe('recovery preview availability and version metadata', () => {
  it.each([
    ['page', { name: '本地页面' }, { name: '远端页面' }],
    ['mobile', { surface: 'mobile', name: '本地' }, { surface: 'mobile', name: '远端' }],
    ['api', { nodes: [], name: '本地接口' }, { nodes: [], name: '远端接口' }],
    ['flow', { attrs: { name: '本地流程' } }, { attrs: { name: '远端流程' } }],
    ['md', '', '远端'],
    ['db', { tables: [], name: '本地表设计' }, { tables: [], name: '远端表设计' }],
    ['ontology', { objects: [], name: '本地模型' }, { objects: [], name: '远端模型' }],
    ['document', { text: '本地资料' }, { text: '远端资料' }],
  ] as const)(
    'reports %s timestamps and UTF-8 sizes without changing the local baseline',
    async (fileType, local, remote) => {
      const f = await fixture(fileType, local, remote);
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
      expect(f.readRemote).toHaveBeenCalledWith(f.projectId, f.node.id, {
        expectedNodeRevision: '4',
        expectedContentRevision: '5',
        includeProject: true,
      });
      expect(await f.evidence()).toEqual(before);
    },
  );

  it('returns local metadata and actionable reasons when the remote snapshot is unreachable', async () => {
    const f = await fixture('md', '本地', 'remote');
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
    expect(f.readRemote).not.toHaveBeenCalled();
    expect(await f.evidence()).toEqual(before);
  });

  it('keeps local storage errors visible while still inspecting the remote option', async () => {
    const f = await fixture('md', 'local', 'remote');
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
    expect(f.readRemote).toHaveBeenCalledTimes(1);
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
            fileType: 'react-page-module',
            name: 'Missing',
            path: '/Missing.tsx',
            parentId: null,
            createdAt: 1,
            updatedAt: 1,
            contentCached: false,
          },
          state: {
            fileId: memberId,
            fileType: 'react-page-module',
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
