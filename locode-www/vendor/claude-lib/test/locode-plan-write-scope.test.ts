import { describe, expect, it, vi } from 'vitest';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { protectPendingLocodePlanWrite } from '../packages/locode-bridge/src/runtimeHost.js';
import { createLocodeWorkspaceAdapter } from '../packages/locode-bridge/src/locodeWorkspaceAdapter.js';
import { LocodeArtifactService } from '../packages/locode-mcp/src/artifactService.js';
import {
  createStageRecord,
  MemoryStageRepository,
} from '../packages/locode-mcp/src/stageRepository.js';

const pending = { planDocId: 'native-plan', stageId: 'original-stage' };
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
  const fetchImpl = vi.fn(async () => {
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
  const options = { locodeArtifactService: service, planWriteWorkspace: workspace };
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
    protectPendingLocodePlanWrite(tool(name), input, context, pending, options);
  return { workspace, repository, service, fetchImpl, context, options, tool, check };
}

describe('pending plan write scope uses native identities without blocking independent work', () => {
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
    ).rejects.toThrow(/only this native plan target/);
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
        protectPendingLocodePlanWrite(
          tool,
          { paths: ['/workspace/docs'] },
          f.context,
          pending,
          f.options,
        ),
      ).rejects.toThrow(/unresolved/);
      await expect(
        protectPendingLocodePlanWrite(
          tool,
          { paths: ['/workspace/Other.api.json'] },
          f.context,
          pending,
          f.options,
        ),
      ).resolves.toBeUndefined();
      expect(f.fetchImpl).not.toHaveBeenCalled();
    },
  );

  it('protects plan staging, but allows independent business operations', async () => {
    const f = await fixture();
    await expect(f.check(prefix + 'plan__stage', { planDocId: 'native-plan' })).rejects.toThrow(
      /unresolved/,
    );
    await expect(
      f.check(prefix + 'plan__stage', { planDocId: 'other-plan' }),
    ).resolves.toBeUndefined();
    await expect(
      f.check(prefix + 'gateway__run', { fileId: 'orders-api' }),
    ).resolves.toBeUndefined();
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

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
      /unresolved/,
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
    expect(getter).not.toHaveBeenCalled();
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
      ).rejects.toThrow(/unresolved/);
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
    ).rejects.toThrow(/unresolved/);
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });
});
