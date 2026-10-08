import { describe, expect, it, vi } from 'vitest';
import {
  FLOW_RELEASE_COMMANDS as IDS,
  type FlowReleaseHistory,
} from '@shenbi/editor-plugin-app-settings';
import type { LocodeApiClient } from './client';
import type { ActiveFileVersionDocument } from './file-version-bindings';
import { createFlowReleaseCommandBindings } from './flow-release-bindings';
import type { ResourceDraftPublicationHost } from './resource-publication';
import type { FlowUserOption } from '@shenbi/editor-plugin-workflow';

const native = {
  flowCode: 'flow/A',
  applicationId: 'app',
  moduleId: 'module',
  flowName: 'Approval',
  flowVersion: 2,
  flowState: 'B',
  flowPublishTime: '2026-10-08 09:00:00',
  flowJsonDesc: {
    nodeList: [
      { nodeId: 'start', nodeCode: 'start', nodeName: 'Start', nodeType: 'A' },
      { nodeId: 'end', nodeCode: 'end', nodeName: 'End', nodeType: 'F' },
    ],
    transList: [{ transId: 'edge', startNodeId: 'start', endNodeId: 'end' }],
    variables: [{ variableName: 'incoming' }],
  },
};

function harness() {
  let active: ActiveFileVersionDocument = {
    fileId: 'local-flow',
    fileType: 'flow',
    fileName: 'Approval.flow.json',
    activation: 1,
    document: {
      type: 'workflow-flow',
      id: 'flow/A',
      name: 'Approval',
      nodes: [],
      edges: [],
      attrs: {},
    },
  };
  let generation = '9007199254740993';
  const status = {
    flowCode: 'flow/A',
    applicationId: 'app',
    draftDigest: 'draft-digest',
    publishedDigest: 'old-digest',
    hasPublishedVersion: true,
    flowVersion: 1,
  };
  const request = vi.fn<(path: string, options?: unknown) => Promise<unknown>>(async (path) => {
    if (path.includes('/publication-status/')) return { ...status };
    if (path.includes('/publish/')) return { flowCode: 'flow/A', flowVersion: 2 };
    if (path.includes('/versions/'))
      return {
        objList: [
          { ...native, flowVersion: 0 },
          native,
          { ...native, flowVersion: 1, flowState: 'C' },
        ],
      };
    if (path.includes('/detail/')) return structuredClone(native);
    throw new Error(`Unexpected ${path}`);
  });
  const synced = {
    status: 'clean',
    localRevision: 3,
    remoteId: 'flow/A',
    remoteContentRevision: 'workspace-r7',
  };
  const vfs = {
    captureProjectGeneration: vi.fn(() => generation),
    // The Locode VFS hook resolves page/API source files and deliberately rejects flows.
    getResourcePublicationFileIds: vi.fn(async () => {
      throw new Error('Only pages or APIs can be published');
    }),
    flushPendingChanges: vi.fn(async () => ({ pending: 0, syncing: 0, failed: 0, conflicts: 0 })),
    getFileSyncState: vi.fn(async () => ({ ...synced })),
    resolveFileIdentity: vi.fn(async () => ({
      kind: 'node',
      nodeId: 'local-flow',
      fileType: 'flow',
      remoteId: 'flow/A',
      runtimeId: 'flow/A',
    })),
    readRemoteFile: vi.fn(async () => active.document),
  };
  const saveFile = vi.fn<(fileId: string) => Promise<void>>(async () => undefined);
  const listUsers = vi.fn<() => Promise<FlowUserOption[]>>(async () => []);
  const publication = {
    vfs,
    projectId: 'app',
    getDirtyFileIds: () => new Set(['local-flow']),
    saveFile,
  } as unknown as ResourceDraftPublicationHost;
  const bindings = createFlowReleaseCommandBindings({
    client: { request } as unknown as LocodeApiClient,
    applicationId: 'app',
    getActiveFile: () => active,
    getActiveDocument: () => active,
    resolveFileIdentity: vi.fn(async () => ({ nativeId: 'flow/A' })),
    publication,
    listUsers,
  });
  return {
    bindings,
    vfs,
    status,
    request,
    saveFile,
    listUsers,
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

describe('workflow publication host', () => {
  it('lists published and expired history without the draft or full graphs', async () => {
    const h = harness();
    const result = await h.bindings[IDS.history]!({ fileId: 'local-flow' });
    expect(result).toMatchObject({
      fileId: 'local-flow',
      flowCode: 'flow/A',
      versions: [{ flowVersion: 2 }, { flowVersion: 1, flowState: 'C' }],
    });
    expect(JSON.stringify(result)).not.toContain('nodeList');
    expect(h.request).toHaveBeenCalledWith('/flow/define/versions/flow%2FA', {
      query: { pageSize: -1 },
      cache: 'no-store',
    });
  });

  it('reads native history into the shared definition preview without module context', async () => {
    const h = harness();
    const result = (await h.bindings[IDS.definition]!({
      fileId: 'local-flow',
      flowVersion: 2,
    })) as { content: string; document: Record<string, unknown> };
    expect(result.document).toMatchObject({ type: 'workflow-flow', name: 'Approval' });
    expect(result.content).not.toContain('incoming');
    expect(h.saveFile).not.toHaveBeenCalled();
  });

  it('resolves recorded authors by user code and preserves empty or unknown authors', async () => {
    const h = harness();
    h.request.mockResolvedValueOnce({
      objList: [
        { ...native, flowVersion: 4, lastUpdator: 'Uuxbgvbt' },
        { ...native, flowVersion: 3, lastUpdator: 'other-author' },
        { ...native, flowVersion: 2, lastUpdator: 'departed-author' },
        { ...native, flowVersion: 1, lastUpdator: null },
      ],
    });
    h.listUsers.mockResolvedValueOnce([
      { value: 'Uuxbgvbt', userCode: 'Uuxbgvbt', label: '测试开发（UserD）' },
      { value: 'other-author', userCode: 'other-author', label: '其他开发（UserB）' },
    ]);
    const result = (await h.bindings[IDS.history]!({ fileId: 'local-flow' })) as FlowReleaseHistory;
    expect(result).toMatchObject({
      versions: [
        { flowVersion: 4, lastUpdator: 'Uuxbgvbt', lastUpdatorLabel: '测试开发（UserD）' },
        { flowVersion: 3, lastUpdator: 'other-author', lastUpdatorLabel: '其他开发（UserB）' },
        { flowVersion: 2, lastUpdator: 'departed-author' },
        { flowVersion: 1, lastUpdator: null },
      ],
    });
    expect(result.versions[2]).not.toHaveProperty('lastUpdatorLabel');
    expect(result.versions[3]).not.toHaveProperty('lastUpdatorLabel');
    expect(h.listUsers).toHaveBeenCalledOnce();
  });

  it('does not load the directory for empty historical authors or draft-only authors', async () => {
    const h = harness();
    h.request.mockResolvedValueOnce({
      objList: [
        { ...native, flowVersion: 0, lastUpdator: 'Uuxbgvbt' },
        { ...native, flowVersion: 1, lastUpdator: null },
      ],
    });
    expect(await h.bindings[IDS.history]!({ fileId: 'local-flow' })).toMatchObject({
      versions: [{ flowVersion: 1, lastUpdator: null }],
    });
    expect(h.listUsers).not.toHaveBeenCalled();
  });

  it('keeps original author identifiers when the directory request fails', async () => {
    const h = harness();
    h.request.mockResolvedValueOnce({ objList: [{ ...native, lastUpdator: 'Uuxbgvbt' }] });
    h.listUsers.mockRejectedValueOnce(new Error('directory unavailable'));
    const result = (await h.bindings[IDS.history]!({ fileId: 'local-flow' })) as FlowReleaseHistory;
    expect(result).toMatchObject({
      versions: [{ flowVersion: 2, lastUpdator: 'Uuxbgvbt' }],
    });
    expect(result.versions[0]).not.toHaveProperty('lastUpdatorLabel');
  });

  it('ignores mismatched user codes or invalid directory labels', async () => {
    const h = harness();
    h.request.mockResolvedValueOnce({ objList: [{ ...native, lastUpdator: 'Uuxbgvbt' }] });
    h.listUsers.mockResolvedValueOnce([
      { value: 'Uuxbgvbt', userCode: 'someone-else', label: '测试开发（UserD）' },
      {
        value: 'Uuxbgvbt',
        userCode: 'Uuxbgvbt',
        label: { name: 'invalid' },
      } as unknown as FlowUserOption,
    ]);
    const result = (await h.bindings[IDS.history]!({ fileId: 'local-flow' })) as FlowReleaseHistory;
    expect(result.versions[0]).toMatchObject({ lastUpdator: 'Uuxbgvbt' });
    expect(result.versions[0]).not.toHaveProperty('lastUpdatorLabel');
  });

  it('rejects invalid historical author JSON before rendering', async () => {
    const h = harness();
    h.request.mockResolvedValueOnce({
      objList: [{ ...native, lastUpdator: { userCode: 'Uuxbgvbt' } }],
    });
    await expect(h.bindings[IDS.history]!({ fileId: 'local-flow' })).rejects.toThrow();
    expect(h.listUsers).not.toHaveBeenCalled();
  });

  it('rejects directory results after the active file scope changes', async () => {
    const h = harness();
    h.request.mockResolvedValueOnce({ objList: [{ ...native, lastUpdator: 'Uuxbgvbt' }] });
    let resolveUsers!: (value: FlowUserOption[]) => void;
    h.listUsers.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUsers = resolve;
        }),
    );
    const pending = h.bindings[IDS.history]!({ fileId: 'local-flow' });
    await vi.waitFor(() => expect(h.listUsers).toHaveBeenCalledOnce());
    h.setActive({ ...h.active, activation: 3 });
    const rejected = expect(pending).rejects.toThrow();
    resolveUsers([{ value: 'Uuxbgvbt', userCode: 'Uuxbgvbt', label: '测试开发（UserD）' }]);
    await rejected;
  });

  it('saves and synchronizes before reading the digest, verifies the workspace revision, and publishes with the frozen generation', async () => {
    const h = harness();
    expect(await h.bindings[IDS.publish]!({ fileId: 'local-flow' })).toMatchObject({
      flowVersion: 2,
      unchanged: false,
    });
    const digestCall = h.request.mock.invocationCallOrder[0]!;
    expect(h.saveFile.mock.invocationCallOrder[0]).toBeLessThan(
      h.vfs.flushPendingChanges.mock.invocationCallOrder[0]!,
    );
    expect(h.vfs.flushPendingChanges.mock.invocationCallOrder[0]).toBeLessThan(digestCall);
    expect(digestCall).toBeLessThan(h.vfs.readRemoteFile.mock.invocationCallOrder[0]!);
    expect(h.vfs.readRemoteFile.mock.invocationCallOrder[0]).toBeLessThan(
      h.request.mock.invocationCallOrder[1]!,
    );
    expect(h.vfs.readRemoteFile).toHaveBeenCalledWith('app', 'local-flow', {
      expectedContentRevision: 'workspace-r7',
    });
    expect(h.vfs.getResourcePublicationFileIds).not.toHaveBeenCalled();
    expect(h.request).toHaveBeenLastCalledWith('/flow/define/publish/flow%2FA', {
      method: 'POST',
      headers: { 'X-Project-Generation': '9007199254740993' },
      body: { expectedDraftDigest: 'draft-digest' },
    });
  });

  it.each(['content', 'activation', 'generation', 'readonly'] as const)(
    'does not publish when %s changes during saving',
    async (change) => {
      const h = harness();
      h.saveFile.mockImplementationOnce(async () => {
        if (change === 'content') h.setActive({ ...h.active, document: { edited: true } });
        if (change === 'activation') h.setActive({ ...h.active, activation: 3 });
        if (change === 'generation') h.setGeneration('9007199254740994');
        if (change === 'readonly') h.setActive({ ...h.active, readOnlyReason: 'frozen' });
      });
      await expect(h.bindings[IDS.publish]!({ fileId: 'local-flow' })).rejects.toThrow();
      expect(h.request).not.toHaveBeenCalled();
    },
  );

  it('does not publish a server draft that changed after the synchronization acknowledgement', async () => {
    const h = harness();
    h.vfs.readRemoteFile.mockRejectedValueOnce(new Error('remote revision changed'));
    await expect(h.bindings[IDS.publish]!({ fileId: 'local-flow' })).rejects.toThrow(
      'remote revision changed',
    );
    expect(h.request.mock.calls.some(([path]) => path.includes('/publish/'))).toBe(false);
  });

  it('rejects concurrent publication and reconciles a lost response without repeating the POST', async () => {
    const h = harness();
    let resume!: () => void;
    h.saveFile.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resume = resolve;
        }),
    );
    const pending = h.bindings[IDS.publish]!({ fileId: 'local-flow' });
    await vi.waitFor(() => expect(h.saveFile).toHaveBeenCalledOnce());
    await expect(h.bindings[IDS.publish]!({ fileId: 'local-flow' })).rejects.toThrow('发布');
    h.request.mockImplementation(async (path) => {
      if (path.includes('/publish/')) {
        h.status.publishedDigest = h.status.draftDigest;
        h.status.flowVersion = 2;
        throw new Error('response lost');
      }
      return { ...h.status };
    });
    resume();
    await expect(pending).resolves.toMatchObject({ flowVersion: 2 });
    expect(h.request.mock.calls.filter(([path]) => path.includes('/publish/'))).toHaveLength(1);
  });

  it('rejects a history response for a different application', async () => {
    const h = harness();
    h.request.mockResolvedValueOnce({ objList: [{ ...native, applicationId: 'other' }] });
    await expect(h.bindings[IDS.history]!({ fileId: 'local-flow' })).rejects.toThrow();
  });
});
