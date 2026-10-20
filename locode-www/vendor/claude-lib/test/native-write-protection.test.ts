import { describe, expect, it, vi } from 'vitest';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { protectUncertainArtifactWrite } from '../packages/locode-bridge/src/nativeWriteProtection.js';
import { createLocodeWorkspaceAdapter } from '../packages/locode-bridge/src/locodeWorkspaceAdapter.js';
import { LocodeArtifactService } from '../packages/locode-mcp/src/artifactService.js';
import {
  createStageRecord,
  MemoryStageRepository,
} from '../packages/locode-mcp/src/stageRepository.js';

const pending = { fileId: 'native-plan', stageId: 'original-stage' };
const prefix = 'mcp__locode_';

async function fixture() {
  const nodes = [
    { id: 'folder-node', type: 'directory', name: 'docs', path: '/docs', parentId: null },
    {
      id: 'local-plan-node',
      type: 'file',
      name: 'Plan',
      path: '/docs/Plan.md',
      parentId: 'folder-node',
      fileType: 'md',
      docType: 'plan',
    },
    {
      id: 'other-local',
      type: 'file',
      name: 'Other',
      path: '/Other.api.json',
      parentId: null,
      fileType: 'api',
    },
  ];
  const vfs = {
    initialize: vi.fn(async () => {}),
    listTree: vi.fn(async () => nodes),
    getFileSyncState: vi.fn(async (_project: string, id: string) => ({
      remoteId: id === 'local-plan-node' ? 'native-plan' : 'other-native',
      status: 'clean',
    })),
  };
  const workspace = createLocodeWorkspaceAdapter({ projectId: 'app', vfs: vfs as never });
  const repository = new MemoryStageRepository();
  const fetchImpl = vi.fn(async (_url: unknown, _init?: RequestInit): Promise<Response> => {
    throw new Error('Unexpected remote I/O');
  });
  const service = new LocodeArtifactService({
    applicationId: 'app',
    projectGeneration: '7',
    baseUrl: 'https://fixture.invalid',
    stageRepository: repository,
    fetchImpl,
  });
  const context = { services: { workspace, currentDirectory: '/workspace' } } as Parameters<
    RuntimeTool['execute']
  >[1];
  const original = createStageRecord({
    id: pending.stageId,
    kind: 'artifact',
    applicationId: 'app',
    payload: [{ fileId: pending.fileId, input: { fileType: 'md', docType: 'plan' } }],
  });
  original.state = 'failed';
  original.workspaceCommitPending = true;
  original.preparedRequest = {
    operationId: 'original-operation',
    transactionId: 'original-transaction',
    expectedGeneration: '7',
    baseRevision: '5',
    operations: [
      {
        kind: 'upsert',
        nodeId: 'local-plan-node',
        remoteId: pending.fileId,
        node: { id: 'local-plan-node', parentId: 'folder-node', remoteId: pending.fileId },
      },
    ],
  };
  await repository.put(original);
  const options = { locodeArtifactService: service, writeWorkspace: workspace };
  const tool = (name: string): RuntimeTool => ({
    name,
    description: '',
    inputSchema: {},
    effects: { workspace: 'none', external: 'write' },
    async *execute() {
      return { content: 'ok' };
    },
  });
  const check = (name: string, input: unknown) =>
    protectUncertainArtifactWrite(tool(name), input, context, options);
  return { workspace, repository, service, fetchImpl, context, options, tool, check };
}

describe('native unresolved file writes protect their targets without session or SOP binding', () => {
  it('resolves remoteId separately from the local VFS id and keeps independent files writable', async () => {
    const f = await fixture();
    expect(await f.workspace.fileIdForPath('/workspace/docs/Plan.md')).toBe('local-plan-node');
    expect(await f.workspace.pathForFileId('native-plan')).toBeUndefined();
    expect(await f.workspace.pathForArtifactId('native-plan')).toBe('docs/Plan.md');
    await expect(
      f.check(prefix + 'artifact__stage', { paths: [{ path: '/workspace/Other.api.json' }] }),
    ).resolves.toBeUndefined();
    await expect(
      f.check(prefix + 'artifact__stage', {
        paths: [{ path: '/workspace/Other.api.json' }, { path: '/workspace/docs/Plan.md' }],
      }),
    ).rejects.toThrow(/NATIVE_WRITE_UNCERTAIN/);
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it.each(['Write', 'Edit', 'Delete', 'Move'])(
    'protects the original plan or ancestor for %s only',
    async (name) => {
      const f = await fixture();
      const tool = {
        ...f.tool(name),
        effects: {
          workspace: 'write' as const,
          workspaceWriteTargets: (input: unknown) => (input as { paths: string[] }).paths,
        },
      };
      await expect(
        protectUncertainArtifactWrite(tool, { paths: ['/workspace/docs'] }, f.context, f.options),
      ).rejects.toThrow(/NATIVE_WRITE_UNCERTAIN/);
      await expect(
        protectUncertainArtifactWrite(
          tool,
          { paths: ['/workspace/Other.api.json'] },
          f.context,
          f.options,
        ),
      ).resolves.toBeUndefined();
      expect(f.fetchImpl).not.toHaveBeenCalled();
    },
  );

  it('reads a new frozen artifact stage under its lease and refuses only the original native plan', async () => {
    const f = await fixture();
    const stage = createStageRecord({
      id: 'new-stage',
      applicationId: 'app',
      kind: 'artifact',
      payload: [{ fileId: 'native-plan', input: { fileType: 'md', docType: 'plan' } }],
      stepIds: ['artifact:plan'],
    });
    await f.repository.put(stage);
    const before = structuredClone(await f.repository.get('new-stage'));
    const lease = vi.spyOn(f.repository, 'withLease');
    await expect(f.check(prefix + 'artifact__commit', { stageId: 'new-stage' })).rejects.toThrow(
      /NATIVE_WRITE_UNCERTAIN/,
    );
    expect(lease).toHaveBeenCalledWith('new-stage', expect.any(Function));
    expect(await f.repository.get('new-stage')).toEqual(before);
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it('allows the original stage receipt read and independent staged writes without replay', async () => {
    const f = await fixture();
    const getter = vi.spyOn(f.service, 'readStagedWriteTargets');
    await expect(
      f.check(prefix + 'artifact__commit', { stageId: pending.stageId }),
    ).resolves.toBeUndefined();
    expect(getter).toHaveBeenCalledWith(pending.stageId);
    await f.repository.put(
      createStageRecord({
        id: 'other-stage',
        applicationId: 'app',
        kind: 'artifact',
        payload: [{ fileId: 'other-native', input: { fileType: 'api' } }],
        stepIds: ['artifact:other'],
      }),
    );
    await expect(
      f.check(prefix + 'artifact__commit', { stageId: 'other-stage' }),
    ).resolves.toBeUndefined();
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects missing or foreign stages before any mutation', async () => {
    const f = await fixture();
    await expect(
      f.check(prefix + 'artifact__commit', { stageId: 'missing-stage' }),
    ).rejects.toThrow(/identity/);
    await f.repository.put(
      createStageRecord({
        id: 'foreign-stage',
        applicationId: 'other-app',
        kind: 'artifact',
        payload: [],
        stepIds: [],
      }),
    );
    await expect(
      f.check(prefix + 'artifact__commit', { stageId: 'foreign-stage' }),
    ).rejects.toThrow(/identity/);
    await f.repository.put(
      createStageRecord({
        id: 'foreign-owner',
        applicationId: 'app',
        kind: 'artifact',
        authContextHash: 'foreign-owner',
        payload: [],
        stepIds: [],
      }),
    );
    await expect(
      f.check(prefix + 'artifact__commit', { stageId: 'foreign-owner' }),
    ).rejects.toThrow(/identity/);
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it('protects native file operations on the plan and its ancestor; copy remains independent', async () => {
    const f = await fixture();
    for (const nodeId of ['local-plan-node', 'folder-node']) {
      await expect(
        f.check(prefix + 'file_operation__stage', {
          operations: [{ action: 'rename', nodeId, newName: 'Changed' }],
        }),
      ).rejects.toThrow(/NATIVE_WRITE_UNCERTAIN/);
    }
    await expect(
      f.check(prefix + 'file_operation__stage', {
        operations: [{ action: 'copy', nodeId: 'local-plan-node' }],
      }),
    ).resolves.toBeUndefined();
    const stage = createStageRecord({
      id: 'move-stage',
      applicationId: 'app',
      kind: 'file-operation',
      payload: {
        operations: [{ action: 'move', nodeId: 'folder-node' }],
        preview: [{ action: 'move', nodeId: 'folder-node', operationIndex: 0 }],
        plannedIds: {},
        expectedGeneration: '7',
      },
      stepIds: ['operation:0'],
    });
    await f.repository.put(stage);
    await expect(
      f.check(prefix + 'file_operation__commit', { stageId: 'move-stage' }),
    ).rejects.toThrow(/NATIVE_WRITE_UNCERTAIN/);
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });
  it('keeps rotated-token writes blocked with a usable original stage reference and no private data', async () => {
    const f = await fixture();
    const original = (await f.repository.get(pending.stageId))!;
    original.payload = [
      {
        fileId: pending.fileId,
        input: { fileType: 'md', docType: 'plan', source: 'private-original-plan-body' },
      },
    ];
    original.error = 'private-backend-diagnostic';
    await f.repository.update(original);
    const rotated = new LocodeArtifactService({
      applicationId: 'app',
      authToken: 'new-token',
      stageRepository: f.repository,
      fetchImpl: f.fetchImpl,
    });
    const scopes = await rotated.findUncertainFileWrites({ fileIds: [pending.fileId] });
    expect(scopes).toHaveLength(1);
    expect(scopes[0]).toHaveProperty('stageId', pending.stageId);
    expect(scopes[0]).not.toHaveProperty('authContextHash');
    expect(scopes[0]).not.toHaveProperty('payload');
    const context = {
      ...f.context,
      agentId: 'another-root',
      services: { ...f.context.services, sessionId: 'another-session' },
    };
    const options = { ...f.options, locodeArtifactService: rotated };
    const rejected = protectUncertainArtifactWrite(
      f.tool(prefix + 'artifact__stage'),
      { artifacts: [{ fileId: pending.fileId }] },
      context,
      options,
    );
    await expect(rejected).rejects.toThrow(
      `mcp__locode_artifact__resolve_uncertain({"stageId":"${pending.stageId}"})`,
    );
    await expect(rejected).rejects.toThrow(/read-only by default/);
    await expect(rejected).rejects.toThrow(
      `mcp__locode_artifact__commit({"stageId":"${pending.stageId}"}) reads the already-dispatched original receipt for its original owner`,
    );
    await expect(rejected).rejects.toThrow(
      /supports one unpublished new API or existing plan update only/,
    );
    await expect(rejected).rejects.toThrow(/existing scope and owner permissions still apply/);
    const message = await rejected.catch((error: Error) => error.message);
    expect(message).not.toContain('private-original-plan-body');
    expect(message).not.toContain('private-backend-diagnostic');
    expect(message).not.toContain(original.authContextHash);
    expect(message).not.toContain('new-token');
    await expect(
      protectUncertainArtifactWrite(
        f.tool(prefix + 'artifact__stage'),
        { artifacts: [{ fileId: 'other-native' }] },
        context,
        options,
      ),
    ).resolves.toBeUndefined();
    expect(await f.repository.get(pending.stageId)).toEqual(original);
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it('does not return another application original stage even when target identities match', async () => {
    const f = await fixture();
    const original = (await f.repository.get(pending.stageId))!;
    await f.repository.delete(pending.stageId);
    original.applicationId = 'another-app';
    await f.repository.put(original);
    expect(await f.service.findUncertainFileWrites({ fileIds: [pending.fileId] })).toEqual([]);
    await expect(
      f.check(prefix + 'artifact__stage', { artifacts: [{ fileId: pending.fileId }] }),
    ).resolves.toBeUndefined();
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects a native replacement commit before changing either stage or issuing requests', async () => {
    const f = await fixture();
    const stage = createStageRecord({
      id: 'replacement',
      applicationId: 'app',
      kind: 'artifact',
      payload: [{ fileId: pending.fileId, input: { fileType: 'md', docType: 'plan' } }],
    });
    stage.preparedRequest = {
      expectedGeneration: '7',
      operations: [{ nodeId: 'local-plan-node', remoteId: pending.fileId }],
    };
    await f.repository.put(stage);
    const original = await f.repository.get(pending.stageId);
    await expect(f.service.commitStage(stage.id)).rejects.toThrow(
      `mcp__locode_artifact__resolve_uncertain({"stageId":"${pending.stageId}"})`,
    );
    expect(await f.repository.get(stage.id)).toEqual(stage);
    expect(await f.repository.get(pending.stageId)).toEqual(original);
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it('allows an explicit original commit to read only its original native operation receipt', async () => {
    const f = await fixture();
    const original = (await f.repository.get(pending.stageId))!;
    f.fetchImpl.mockImplementation(async () =>
      Response.json({
        code: 0,
        data: { applicationId: 'app', operationId: 'original-operation', status: 'unknown' },
      }),
    );
    await expect(f.service.commitStage(pending.stageId)).rejects.toThrow(
      /WORKSPACE_COMMIT_UNCERTAIN/,
    );
    expect(f.fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = f.fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toContain('/operations/original-operation');
    expect(init.method ?? 'GET').toBe('GET');
    const retained = (await f.repository.get(pending.stageId))!;
    expect(retained.workspaceCommitPending).toBe(true);
    expect(retained.preparedRequest).toEqual(original.preparedRequest);
    expect(retained.payload).toEqual(original.payload);
  });

  it('limits stage-storage failures to file mutations and never reads unrelated tool histories', async () => {
    const f = await fixture();
    const finder = vi
      .spyOn(f.repository, 'findUncertainWrites')
      .mockRejectedValue(new Error('native journal unavailable'));
    await expect(f.check('UnrelatedBusinessWrite', {})).resolves.toBeUndefined();
    expect(finder).not.toHaveBeenCalled();
    await expect(
      f.check(prefix + 'artifact__stage', { artifacts: [{ fileId: 'other-native' }] }),
    ).rejects.toThrow('native journal unavailable');
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });
  it('protects descendants of a native directory mutation and new files under that directory', async () => {
    const f = await fixture();
    await f.repository.delete(pending.stageId);
    const unknown = createStageRecord({
      id: 'unknown-directory',
      kind: 'file-operation',
      applicationId: 'app',
      payload: {
        operations: [{ action: 'rename', nodeId: 'folder-node', newName: 'Renamed' }],
        preview: [{ action: 'rename', nodeId: 'folder-node', operationIndex: 0 }],
        preparedManifest: {
          nodes: [
            { id: 'folder-node', name: 'Renamed', type: 'directory', parentId: null },
            {
              id: 'local-plan-node',
              type: 'file',
              parentId: 'folder-node',
              remoteId: pending.fileId,
            },
          ],
        },
      },
    });
    unknown.state = 'failed';
    unknown.workspaceCommitPending = true;
    await f.repository.put(unknown);
    const write = {
      ...f.tool('Write'),
      effects: { workspaceWriteTargets: () => ['/workspace/docs/Plan.md'] },
    };
    await expect(protectUncertainArtifactWrite(write, {}, f.context, f.options)).rejects.toThrow(
      'mcp__locode_file_operation__commit({"stageId":"unknown-directory"})',
    );
    await expect(
      f.check(prefix + 'artifact__stage', { paths: [{ path: '/workspace/Other.api.json' }] }),
    ).resolves.toBeUndefined();
    for (const fileId of [pending.fileId, 'new-child-native']) {
      const stage = createStageRecord({
        id: 'new-' + fileId,
        kind: 'artifact',
        applicationId: 'app',
        payload: [{ fileId, input: { fileType: 'md', docType: 'plan' } }],
      });
      stage.preparedRequest = {
        expectedGeneration: '7',
        operations: [
          {
            kind: 'upsert',
            remoteId: fileId,
            nodeId: 'new-child-node',
            node: { id: 'new-child-node', parentId: 'folder-node', remoteId: fileId },
          },
        ],
      };
      await f.repository.put(stage);
      await expect(f.service.commitStage(stage.id)).rejects.toThrow(/NATIVE_WRITE_UNCERTAIN/);
      expect(await f.repository.get(stage.id)).toEqual(stage);
    }
    expect(await f.repository.get(unknown.id)).toEqual(unknown);
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });
});
