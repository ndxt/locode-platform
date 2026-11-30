import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocType } from '@shenbi/editor-core';
import type { LocodeApiClient } from './client';
import type { ActiveFileVersionDocument, FileVersionCommandHost } from './file-version-bindings';
import { createFileVersionCommitBinding } from './file-version-commit-bindings';
import {
  projectVersionTrackingKey,
  type ProjectVersionTrackingScope,
} from './project-version-receipt';

const commitId = 'a'.repeat(40);
const owner: ProjectVersionTrackingScope = {
  environment: 'https://test.invalid/apis/locode',
  userCode: 'user-u',
  topUnit: 'east',
  applicationId: 'app',
  projectIdentity: '0123456789ABCDEFGHIJKL',
};
const succeeded = {
  operationType: 'SNAPSHOT',
  operationId: 'operation',
  state: 'SUCCEEDED',
  commitId,
  syncStatus: 'REMOTE_VERIFIED',
};

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

function harness(docType: DocType = 'flow', scope = owner) {
  let current = true;
  let active: ActiveFileVersionDocument = {
    fileId: 'file',
    docType,
    fileName: 'Current',
    activation: 1,
    document: docType === 'requirement' ? '# latest unsaved' : { id: 'file', edited: true },
  };
  let generation = '9007199254740993';
  const events: string[] = [];
  const request = vi.fn<(path: string, options?: unknown) => Promise<unknown>>(async (path) => {
    events.push(path);
    return succeeded;
  });
  const saveFile = vi.fn(async (fileId: string) => {
    events.push(`save:${fileId}`);
  });
  const vfs = {
    captureProjectGeneration: () => generation,
    getResourcePublicationFileIds: vi.fn(async () => ['file']),
    flushPendingChanges: vi.fn(async () => {
      events.push('sync');
      return { pending: 0, syncing: 0, failed: 0, conflicts: 0 };
    }),
    getFileSyncState: vi.fn(async () => ({
      status: 'clean',
      remoteId: 'native-file',
      remoteContentRevision: 'content-7',
      localRevision: 3,
    })),
    resolveFileIdentity: vi.fn(async () => ({
      kind: 'node',
      nodeId: 'file',
      docType,
      runtimeId: 'native-file',
      remoteId: 'native-file',
    })),
    readRemoteFile: vi.fn(async () => {
      events.push('verify');
      return active.document;
    }),
  };
  const host = {
    applicationId: scope.applicationId,
    commitScope: { ...scope, isCurrent: () => current },
    client: { request } as unknown as LocodeApiClient,
    getActiveDocument: () => active,
    getActiveFile: () => active,
    resolveFileIdentity: async () => ({ nativeId: 'native-file' }),
    replaceDocument: vi.fn(),
    publication: {
      vfs,
      projectId: 'app',
      getDirtyFileIds: () => new Set(['file', 'unrelated-file']),
      getFileRevision: () => JSON.stringify(active.document),
      saveFile,
    },
  } as unknown as FileVersionCommandHost;
  const create = () =>
    createFileVersionCommitBinding(host, (type) =>
      type === 'page' || type === 'mobile'
        ? 'page'
        : type === 'api' || type === 'flow'
          ? type
          : 'document',
    );
  return {
    create,
    binding: create(),
    request,
    saveFile,
    vfs,
    events,
    retire: () => {
      current = false;
    },
    get active() {
      return active;
    },
    setActive(value: ActiveFileVersionDocument) {
      active = value;
    },
    setGeneration(value: string) {
      generation = value;
    },
  };
}

describe('single document Git commits', () => {
  it.each([
    'page',
    'mobile',
    'api',
    'flow',
    'requirement',
    'tableDesign',
    'ontology',
    'plan',
  ] as const)(
    'saves and verifies the current %s document before committing its native identity',
    async (docType) => {
      const h = harness(docType);
      expect(await h.binding.execute('file')).toMatchObject({ fileId: 'file', commitId });
      expect(h.events).toEqual(['save:file', 'sync', 'verify', '/app/git/app/object-commits']);
      expect(h.saveFile).toHaveBeenCalledOnce();
      expect(h.saveFile).toHaveBeenCalledWith('file');
      expect(h.request).toHaveBeenCalledWith('/app/git/app/object-commits', {
        method: 'POST',
        headers: { 'X-Project-Generation': '9007199254740993' },
        body: {
          kind:
            docType === 'page' || docType === 'mobile'
              ? 'page'
              : docType === 'api' || docType === 'flow'
                ? docType
                : 'document',
          sourceId: 'native-file',
          idempotencyKey: expect.any(String),
          expectedGeneration: '9007199254740993',
        },
      });
      expect(h.vfs.readRemoteFile).toHaveBeenCalledWith('app', 'file', {
        expectedContentRevision: 'content-7',
      });
      expect(h.binding.hasPending('file')).toBe(false);
      if (!['page', 'mobile', 'api'].includes(docType))
        expect(h.vfs.getResourcePublicationFileIds).not.toHaveBeenCalled();
    },
  );

  it.each(['edit', 'activation', 'generation'] as const)(
    'preserves intervening %s changes and sends no Git mutation',
    async (change) => {
      const h = harness();
      h.vfs.readRemoteFile.mockImplementationOnce(async () => {
        if (change === 'edit')
          h.setActive({ ...h.active, document: { id: 'file', edited: 'new' } });
        if (change === 'activation') h.setActive({ ...h.active, activation: 3 });
        if (change === 'generation') h.setGeneration('9007199254740994');
        return h.active.document;
      });
      await expect(h.binding.execute('file')).rejects.toThrow();
      expect(h.request).not.toHaveBeenCalled();
      expect(h.binding.hasPending('file')).toBe(false);
    },
  );

  it('refuses failed saves and unacknowledged draft synchronization', async () => {
    const h = harness();
    h.saveFile.mockRejectedValueOnce(new Error('save failed'));
    await expect(h.binding.execute('file')).rejects.toThrow('save failed');
    h.vfs.getFileSyncState.mockResolvedValueOnce({
      status: 'conflict',
      remoteId: 'native-file',
      remoteContentRevision: 'content-7',
      localRevision: 3,
    });
    await expect(h.binding.execute('file')).rejects.toThrow();
    expect(h.request).not.toHaveBeenCalled();
  });

  it('reopens and retries the original failed push without saving new edits or creating another commit', async () => {
    const h = harness();
    const failed = { ...succeeded, state: 'FAILED', canRetry: true, syncStatus: 'LOCAL_ONLY' };
    h.request.mockResolvedValueOnce(failed);
    expect(await h.binding.execute('file')).toMatchObject({ state: 'FAILED', commitId });
    const original = (h.request.mock.calls[0]![1] as { body: Record<string, unknown> }).body;
    expect(h.binding.hasPending('file')).toBe(true);
    h.setActive({ ...h.active, document: { id: 'file', edited: 'later' } });
    h.request.mockResolvedValueOnce(failed).mockResolvedValueOnce(succeeded);
    const reopened = h.create();
    expect(await reopened.execute('file')).toMatchObject({ state: 'SUCCEEDED' });
    expect(h.request).toHaveBeenNthCalledWith(2, '/app/version/app/operations', {
      query: { idempotencyKey: original.idempotencyKey },
      cache: 'no-store',
    });
    expect(h.request).toHaveBeenNthCalledWith(3, '/app/version/app/operations/operation/retries', {
      method: 'POST',
    });
    expect(h.saveFile).toHaveBeenCalledOnce();
    expect(reopened.hasPending('file')).toBe(false);
  });

  it('reconciles a lost response by the original key and keeps unknown outcomes across reloads', async () => {
    const h = harness();
    h.request
      .mockRejectedValueOnce(new Error('connection lost'))
      .mockRejectedValueOnce(new Error('offline'));
    await expect(h.binding.execute('file', '已审核的提交备注')).rejects.toThrow('connection lost');
    const original = (h.request.mock.calls[0]![1] as { body: Record<string, unknown> }).body;
    expect(original.note).toBe('已审核的提交备注');
    const reopened = h.create();
    expect(reopened.hasPending('file')).toBe(true);
    h.setActive({ ...h.active, document: { edited: 'newer local changes' } });
    h.request.mockResolvedValueOnce(null).mockResolvedValueOnce(succeeded);
    await reopened.execute('file');
    expect(h.request).toHaveBeenLastCalledWith('/app/git/app/object-commits', {
      method: 'POST',
      headers: { 'X-Project-Generation': '9007199254740993' },
      body: original,
    });
    expect(h.saveFile).toHaveBeenCalledOnce();
    expect(reopened.hasPending('file')).toBe(false);
  });

  it.each(['x'.repeat(2001), 'bad\0note'])(
    'rejects invalid notes before saving the file',
    async (note) => {
      const h = harness();
      await expect(h.binding.execute('file', note)).rejects.toThrow();
      expect(h.saveFile).not.toHaveBeenCalled();
      expect(h.request).not.toHaveBeenCalled();
    },
  );

  it('accepts a confirmed successful receipt after a lost response without replaying the commit', async () => {
    const h = harness();
    h.request.mockRejectedValueOnce(new Error('connection lost')).mockResolvedValueOnce(succeeded);
    expect(await h.binding.execute('file')).toMatchObject({ state: 'SUCCEEDED' });
    expect(h.request).toHaveBeenCalledTimes(2);
    expect(h.binding.hasPending('file')).toBe(false);
  });

  it('only recovers a pending operation in its original account, tenant, application and project', async () => {
    const oldKey = 'locode:file-version-commit:app:file';
    localStorage.setItem(oldKey, 'unowned');
    const first = harness();
    expect(first.binding.hasPending('file')).toBe(false);
    first.request.mockResolvedValueOnce({ ...succeeded, state: 'RUNNING' });
    await first.binding.execute('file', 'first user note');
    first.retire();
    expect(first.binding.hasPending('file')).toBe(false);
    for (const change of [
      { userCode: 'user-v' },
      { topUnit: 'west' },
      { applicationId: 'app-b' },
      { environment: 'other' },
      { projectIdentity: 'abcdefghijklmnopqrstuv' },
    ]) {
      const other = harness('flow', { ...owner, ...change });
      expect(other.binding.hasPending('file')).toBe(false);
      await other.binding.execute('file', 'independent note');
      expect(other.request).toHaveBeenCalledOnce();
      expect(other.request.mock.calls[0]![1]).toMatchObject({ body: { note: 'independent note' } });
    }
    const original = harness();
    expect(original.binding.hasPending('file')).toBe(true);
    expect(original.binding.hasPending('another-file')).toBe(false);
    await original.binding.execute('file');
    expect(original.request.mock.calls[0]![0]).toBe('/app/version/app/operations');
    expect(localStorage.getItem(oldKey)).toBe('unowned');
  });

  it('preserves an unknown result and stops a retry when accounts change during the receipt lookup', async () => {
    const h = harness();
    h.request.mockResolvedValueOnce({ ...succeeded, state: 'RUNNING' });
    await h.binding.execute('file', 'original');
    const key = projectVersionTrackingKey(owner, 'file');
    const original = localStorage.getItem(key);
    h.request.mockImplementationOnce(async () => {
      h.retire();
      return null;
    });
    await expect(h.binding.execute('file')).rejects.toThrow();
    expect(h.request).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(key)).toBe(original);
    expect(harness().binding.hasPending('file')).toBe(true);
  });

  it('ends tracking only after rechecking a failed original operation with no local commit', async () => {
    const h = harness();
    const failed = {
      ...succeeded,
      state: 'FAILED',
      phase: 'ARTIFACT_READY',
      commitId: undefined,
      checkpoint: {},
      result: {},
    };
    h.request.mockResolvedValueOnce(failed).mockResolvedValueOnce(failed);
    await h.binding.execute('file');
    const reopened = h.create();
    expect(reopened.canDismissFailure('file')).toBe(true);
    expect(await reopened.dismiss('file', true)).toEqual({ dismissed: true, fileId: 'file' });
    expect(h.request.mock.calls[1]![0]).toBe('/app/version/app/operations');
    expect(h.request.mock.calls.some(([path]) => path.includes('/retries'))).toBe(false);
    expect(reopened.hasPending('file')).toBe(false);
  });

  it.each(['committed', 'review', 'unknown'] as const)(
    'keeps tracking when a dismissal check reports %s',
    async (state) => {
      const h = harness();
      const failed = { ...succeeded, state: 'FAILED', phase: 'PREPARED', commitId: undefined };
      h.request.mockResolvedValueOnce(failed);
      await h.binding.execute('file');
      h.request.mockResolvedValueOnce(
        state === 'committed'
          ? { ...failed, checkpoint: { localCommitId: commitId } }
          : state === 'review'
            ? { ...failed, state: 'NEEDS_REVIEW' }
            : null,
      );
      await expect(h.binding.dismiss('file', true)).rejects.toThrow();
      expect(h.binding.hasPending('file')).toBe(true);
    },
  );
});
