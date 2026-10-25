import { IndexedDBFileSystemAdapter, type WorkspaceSyncRecoveryBackup } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LocodeApiError, type LocodeApiClient, type LocodeRequestOptions } from './client';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type {
  WorkspaceSyncCommitCommand,
  WorkspaceSyncManifestNode,
} from './workspace-sync-protocol';

const projectId = 'P78treq7';
const scopeKey = 'isolated-backup-restore';
const adapters: LocodeSyncedVfsAdapter[] = [];
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  disposeLocodeDraftLinkStore();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function fixture() {
  const base = new IndexedDBFileSystemAdapter({ scopeKey });
  let revision = 1;
  const remote = new Map<
    string,
    { node: WorkspaceSyncManifestNode; draft: Record<string, unknown> }
  >();
  const commits: WorkspaceSyncCommitCommand[] = [];
  const ontology = {
    revisions: {} as unknown,
    readError: undefined as unknown,
    commitError: undefined as unknown,
  };
  const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
    const version = {
      applicationId: projectId,
      generation: '1',
      projectRevision: String(revision),
      mode: 'v2',
      revision: String(revision),
      minRetainedRevision: '0',
    };
    if (path.endsWith('/snapshot'))
      return {
        ...version,
        fileTree: {
          version: 1,
          applicationId: projectId,
          nodes: [...remote.values()].map((item) => item.node),
          tombstones: [],
        },
        workspaceSync: {
          protocolVersion: 2,
          mode: 'v2',
          revision: String(revision),
          minRetainedRevision: '0',
        },
      };
    if (path.endsWith('/changes')) return { ...version, resetRequired: false, changes: [] };
    if (path.startsWith(`/app/ontology/draft/revisions/${projectId}/`)) {
      if (ontology.readError) throw ontology.readError;
      return structuredClone(ontology.revisions);
    }
    if (path.endsWith('/contents:batch'))
      return {
        applicationId: projectId,
        revision: String(revision),
        items: (options!.body as Array<{ remoteId: string; fileType: string }>).map((item) => {
          const stored = remote.get(item.remoteId)!;
          return {
            ...item,
            status: 'ok',
            nodeId: stored.node.id,
            nodeRevision: stored.node.nodeRevision,
            contentRevision: stored.node.contentRevision,
            draft: stored.draft,
          };
        }),
      };
    if (path.endsWith('/commit')) {
      const command = structuredClone(options!.body) as WorkspaceSyncCommitCommand;
      commits.push(command);
      for (const operation of command.operations) {
        if (operation.draft?.docType === 'ontology' && ontology.commitError)
          throw ontology.commitError;
        // Match the native persisted identity capacity, independently of generation strategy.
        if (
          ['md', 'db', 'ontology', 'document'].includes(operation.fileType ?? '') &&
          !remote.has(operation.remoteId!) &&
          (typeof operation.draft?.docId !== 'string' ||
            !operation.draft.docId ||
            operation.draft.docId.length > 32 ||
            operation.draft.docId !== operation.draft.docId.trim())
        )
          throw new LocodeApiError('Invalid native document identity', 611);
      }
      revision++;
      const nodes = command.operations.map((operation) => {
        const node = {
          ...operation.node,
          id: operation.nodeId,
          remoteId: operation.remoteId,
          remoteModuleId: String(operation.draft?.moduleId ?? ''),
          nodeRevision: String(revision),
          contentRevision: String(revision),
        } as WorkspaceSyncManifestNode;
        remote.set(operation.remoteId!, { node, draft: operation.draft! });
        return node;
      });
      return {
        ...version,
        revision: String(revision),
        projectRevision: String(revision),
        status: 'committed',
        operationId: command.operationId,
        transactionId: command.transactionId,
        nodes,
        deletedNodeIds: [],
      };
    }
    throw new Error('Unexpected real backend access in isolated fixture: ' + path);
  });
  const create = () => {
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs: base,
      scopeKey,
      client: { request } as unknown as LocodeApiClient,
    });
    adapters.push(adapter);
    return adapter;
  };
  const adapter = create();
  await adapter.initialize(projectId);
  await adapter.captureReadyProjectGeneration(projectId);
  const ownerId = 'original-owner';
  const rootId = `react-page-module-dir:${ownerId}:root`;
  const moduleId = `react-page-module:${ownerId}:${encodeURIComponent('./View.tsx')}`;
  const backup: WorkspaceSyncRecoveryBackup = {
    id: 'historical-workspace',
    createdAt: 1,
    resolution: 'accept-remote',
    reason: 'generation-recovery',
    outbox: [
      {
        id: 'retired-original-job',
        projectId,
        transactionId: 'retired-transaction',
        aggregateIds: [ownerId],
        localRevisions: { [ownerId]: 3 },
        state: 'failed',
        attempts: 1,
        nextAttemptAt: 0,
        createdAt: 1,
        updatedAt: 1,
        payload: { operations: [{ nodeId: ownerId, draft: { source: 'old request evidence' } }] },
      },
    ],
    files: [
      {
        fileId: ownerId,
        node: {
          id: ownerId,
          name: 'Old',
          type: 'file',
          fileType: 'react-page',
          parentId: null,
          path: '/Old.page.tsx',
          createdAt: 1,
          updatedAt: 1,
        },
        local: 'persisted entry',
      },
      {
        fileId: rootId,
        node: {
          id: rootId,
          name: 'Old.modules',
          type: 'directory',
          parentId: null,
          path: '/Old.modules',
          createdAt: 1,
          updatedAt: 1,
        },
      },
      {
        fileId: moduleId,
        node: {
          id: moduleId,
          name: 'View',
          type: 'file',
          fileType: 'react-page-module',
          parentId: rootId,
          path: '/Old.modules/View.tsx',
          createdAt: 1,
          updatedAt: 1,
        },
        local: 'persisted module',
        working: '',
      },
    ],
  };
  const saveBackup = () =>
    base.putWorkspaceMeta(projectId, {
      key: `workspace-sync:recovery-backup:${backup.id}`,
      value: backup,
      updatedAt: 1,
    });
  await saveBackup();
  return {
    adapter,
    base,
    backup,
    ownerId,
    moduleId,
    create,
    request,
    commits,
    saveBackup,
    ontology,
    remote,
  };
}

it('restores a selected module working version as one fresh complete React bundle and retains it after a full pull', async () => {
  const f = await fixture();
  await f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, f.moduleId, 'working');
  const restored = (await f.base.listTree(projectId)).find(
    (node) => node.fileType === 'react-page',
  )!;
  const derived = (await f.base.listTree(projectId)).filter((node) => node.id !== restored.id);
  expect(restored.id).not.toBe(f.ownerId);
  expect(f.commits).toHaveLength(1);
  expect(f.commits[0]!.operationId).not.toBe('retired-original-job');
  expect(f.commits[0]!.operations).toHaveLength(1);
  expect(f.commits[0]!.operations[0]).toMatchObject({
    kind: 'upsert',
    nodeId: restored.id,
    remoteId: restored.id,
    publish: false,
    draft: {
      pageId: restored.id,
      pageDefinition: { config: { source: 'persisted entry', modules: { './View.tsx': '' } } },
    },
  });
  for (const node of derived)
    expect(await f.base.getFileSyncState(projectId, node.id)).toBeUndefined();
  f.adapter.dispose();
  const reopened = f.create();
  await reopened.captureReadyProjectGeneration(projectId);
  await reopened.requestRemotePull(projectId, { fresh: true, fullSnapshot: true });
  for (const node of derived) expect(await f.base.getNode(projectId, node.id)).toBeDefined();
  expect(await reopened.readFile(projectId, restored.id)).toBe('persisted entry');
  const module = derived.find((node) => node.fileType === 'react-page-module')!;
  expect(await reopened.readFile(projectId, module.id)).toBe('');
  expect((await reopened.getSyncDetails(projectId)).fileIssues ?? []).toEqual([]);
  expect(
    await reopened.readRemoteFile(projectId, restored.id, {
      expectedNodeRevision: '2',
      expectedContentRevision: '2',
      includeProject: true,
    }),
  ).toMatchObject({ source: 'persisted entry', modules: { './View.tsx': '' } });
  expect(
    (await f.base.listSyncRecoveryBackups(projectId)).find((item) => item.id === f.backup.id),
  ).toEqual(f.backup);
});

it('refuses incomplete local bundles without creating nodes or replaying an archived task', async () => {
  const f = await fixture();
  delete f.backup.files[2]!.local;
  delete f.backup.files[2]!.working;
  await f.saveBackup();
  await expect(
    f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, f.ownerId, 'local'),
  ).rejects.toThrow('View');
  expect(await f.base.listTree(projectId)).toEqual([]);
  expect(await f.base.listOutboxRecords(projectId)).toEqual([]);
  expect(f.commits).toEqual([]);
});

it('does not fake a remote bundle from a raw remote source and locally available modules', async () => {
  const f = await fixture();
  f.backup.files[0]!.remote = 'remote entry without a complete module snapshot';
  await f.saveBackup();
  await expect(
    f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, f.ownerId, 'remote'),
  ).rejects.toThrow();
  expect(await f.base.listTree(projectId)).toEqual([]);
  expect(f.commits).toEqual([]);
});

it.each([
  { fileType: 'md' as const, docType: 'requirement', content: '' },
  { fileType: 'md' as const, docType: 'plan', content: '# Recovery plan' },
  { fileType: 'db' as const, docType: 'tableDesign', content: { tables: [], relations: [] } },
  {
    fileType: 'ontology' as const,
    docType: 'ontology',
    content: {
      entities: [],
      version: {},
      scope: { applicationId: projectId, moduleId: 'ontology-module' },
    },
  },
])(
  'restores $docType under the native identity capacity',
  async ({ fileType, docType, content }) => {
    const f = await fixture();
    f.backup.files.push({
      fileId: 'old-markdown',
      node: {
        id: 'old-markdown',
        name: 'Empty',
        type: 'file',
        fileType,
        docType,
        parentId: null,
        path: '/Empty.md',
        createdAt: 1,
        updatedAt: 1,
      },
      local: content,
    });
    await f.saveBackup();
    await f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, 'old-markdown', 'local');
    const operation = f.commits[0]!.operations[0]!;
    expect(operation.nodeId).not.toBe('old-markdown');
    expect(operation).toMatchObject({
      remoteId: operation.nodeId,
      draft: {
        docId: operation.nodeId,
        docType,
        docContent: typeof content === 'string' ? content : JSON.stringify(content),
      },
      publish: false,
    });
    expect(await f.base.getFileSyncState(projectId, operation.nodeId)).toMatchObject({
      status: 'clean',
    });
    expect(await f.base.readFile(projectId, operation.nodeId)).toEqual(content);
    expect(
      (await f.base.listSyncRecoveryBackups(projectId)).find((item) => item.id === f.backup.id),
    ).toEqual(f.backup);
  },
);

it.each(['backup', 'remote-deletion'] as const)(
  'binds a new API %s copy to one artifact identity without rewriting its source',
  async (source) => {
    const f = await fixture();
    const oldId = '11111111-1111-4111-8111-111111111111';
    const sourceNativeId = 'old-native-api-target';
    const content = {
      id: oldId,
      name: 'Original API',
      type: 'api-gateway',
      meta: { routeUrl: '/original', taskType: 'G', moduleId: 'common' },
      nodes: [
        { id: 'start', kind: 'start', position: { x: 0, y: 0 }, config: {} },
        { id: 'end', kind: 'end', position: { x: 200, y: 0 }, config: { resultType: 'state' } },
      ],
      edges: [
        {
          id: 'edge',
          source: 'start',
          sourceHandle: 'request',
          target: 'end',
          targetHandle: 'result',
        },
      ],
    };
    const original = structuredClone(content);
    const node = {
      id: oldId,
      name: 'Original API',
      type: 'file' as const,
      fileType: 'api' as const,
      parentId: null,
      path: '/Original API.api.json',
      createdAt: 1,
      updatedAt: 1,
      remoteId: sourceNativeId,
      remoteNodeRevision: '9',
      remoteContentRevision: '11',
    };
    if (source === 'backup') {
      f.backup.files.push({ fileId: oldId, node, local: content });
      await f.saveBackup();
      await f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, oldId, 'local');
    } else {
      await f.base.createFile(projectId, null, node.name, 'api', content, { id: oldId });
      await f.base.putFileSyncState(projectId, {
        fileId: oldId,
        fileType: 'api',
        remoteId: sourceNativeId,
        remoteNodeRevision: '1',
        remoteContentRevision: '1',
        localRevision: 2,
        status: 'recovery',
        updatedAt: 1,
      });
      await f.adapter.resolveFileConflict(projectId, oldId, 'keep-local');
    }
    expect(f.commits).toHaveLength(1);
    const command = f.commits[0]!;
    const operation = command.operations[0]!;
    const copy = await f.base.getNode(projectId, operation.nodeId);
    expect(operation.nodeId).not.toBe(oldId);
    expect(operation.nodeId.length).toBeGreaterThan(0);
    expect(operation.nodeId.length).toBeLessThanOrEqual(32);
    expect(command.operationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(command.operationId).not.toBe(operation.nodeId);
    expect(operation.remoteId).not.toBe(sourceNativeId);
    expect(operation.expectedNodeRevision).toBeUndefined();
    expect(operation.expectedContentRevision).toBeUndefined();
    expect(operation).toMatchObject({
      remoteId: operation.nodeId,
      draft: {
        optApiId: operation.nodeId,
        schemaProps: {
          gatewayEditorDocument: { id: operation.nodeId, name: copy!.name, edges: original.edges },
        },
      },
    });
    expect(await f.base.readFile(projectId, operation.nodeId)).toMatchObject({
      id: operation.nodeId,
      name: copy!.name,
      edges: original.edges,
    });
    expect(content).toEqual(original);
    const backups = await f.base.listSyncRecoveryBackups(projectId);
    expect(
      backups.some((backup) =>
        backup.files.some(
          (file) =>
            file.fileId === oldId && JSON.stringify(file.local) === JSON.stringify(original),
        ),
      ),
    ).toBe(true);
    expect(await f.base.getFileSyncState(projectId, operation.nodeId)).toMatchObject({
      status: 'clean',
    });
    expect(await f.base.listOutboxRecords(projectId)).toEqual([]);
  },
);

it('uses the shared artifact allocator while retaining an explicit 32-character document identity', async () => {
  const f = await fixture();
  const allocated = await f.adapter.createFile(projectId, null, 'Allocated', 'md', '# allocated');
  expect(allocated.id.length).toBeGreaterThan(0);
  expect(allocated.id.length).toBeLessThanOrEqual(32);
  const explicitId = 'a'.repeat(32);
  const explicit = await f.adapter.createFile(projectId, null, 'Explicit', 'md', '# explicit', {
    id: explicitId,
  });
  await f.adapter.flushPendingChanges(projectId);
  expect(explicit.id).toBe(explicitId);
  expect(await f.base.readFile(projectId, explicitId)).toBe('# explicit');
  const operations = f.commits.flatMap((command) => command.operations);
  expect(operations).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        nodeId: allocated.id,
        remoteId: allocated.id,
        draft: expect.objectContaining({ docId: allocated.id }),
      }),
      expect.objectContaining({
        nodeId: explicitId,
        remoteId: explicitId,
        draft: expect.objectContaining({ docId: explicitId }),
      }),
    ]),
  );
});

it('restores a flow with one root, attrs mirror and native identity while preserving business values', async () => {
  const f = await fixture();
  const oldId = 'original-flow';
  const source = {
    id: oldId,
    name: 'Original flow',
    type: 'workflow-flow',
    attrs: {
      flowCode: oldId,
      flowName: 'Original flow',
      moduleId: 'common',
      businessReference: oldId,
      businessExpression: "value == 'original-flow'",
    },
    nodes: [{ id: 'start', type: 'start', x: 0, y: 0, properties: {} }],
    edges: [],
  };
  const original = structuredClone(source);
  f.backup.files.push({
    fileId: oldId,
    node: {
      id: oldId,
      name: source.name,
      type: 'file',
      fileType: 'flow',
      parentId: null,
      path: '/Original flow.flow.json',
      createdAt: 1,
      updatedAt: 1,
    },
    local: source,
  });
  await f.saveBackup();
  await f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, oldId, 'local');
  expect(f.commits).toHaveLength(1);
  const operation = f.commits[0]!.operations[0]!;
  expect(operation.nodeId).not.toBe(oldId);
  expect(operation).toMatchObject({
    remoteId: operation.nodeId,
    draft: {
      flowCode: operation.nodeId,
      flowJsonDesc: {
        attrs: {
          flowCode: operation.nodeId,
          businessReference: oldId,
          businessExpression: source.attrs.businessExpression,
        },
      },
    },
  });
  expect(await f.base.readFile(projectId, operation.nodeId)).toMatchObject({
    id: operation.nodeId,
    attrs: {
      flowCode: operation.nodeId,
      businessReference: oldId,
      businessExpression: source.attrs.businessExpression,
    },
  });
  expect(source).toEqual(original);
  expect(
    (await f.base.listSyncRecoveryBackups(projectId)).find((backup) => backup.id === f.backup.id),
  ).toEqual(f.backup);
});

it.each([undefined, '  supplied-api  ', `  ${'a'.repeat(32)}  `, '   '])(
  'creates an API with one normalized or allocated native identity from %j',
  async (id) => {
    const f = await fixture();
    const source = {
      ...(id === undefined ? {} : { id }),
      name: 'New API',
      type: 'api-gateway',
      nodes: [],
      edges: [],
    };
    const original = structuredClone(source);
    const created = await f.adapter.createFile(projectId, null, 'New API', 'api', source);
    await f.adapter.flushPendingChanges(projectId);
    expect(created.id.length).toBeGreaterThan(0);
    expect(created.id.length).toBeLessThanOrEqual(32);
    if (id?.trim()) expect(created.id).toBe(id.trim());
    expect(await f.base.readFile(projectId, created.id)).toMatchObject({ id: created.id });
    expect(f.commits.flatMap((command) => command.operations)).toContainEqual(
      expect.objectContaining({
        nodeId: created.id,
        remoteId: created.id,
        draft: expect.objectContaining({
          optApiId: created.id,
          schemaProps: expect.objectContaining({
            gatewayEditorDocument: expect.objectContaining({ id: created.id }),
          }),
        }),
      }),
    );
    expect(source).toEqual(original);
  },
);

async function ontologyBackup(
  f: Awaited<ReturnType<typeof fixture>>,
  options: { group?: string; nativeModuleId?: string; scope?: boolean } = {},
) {
  const fileId = 'old-ontology';
  const content = {
    $schema: 'locode.business-ontology/v1',
    ontologyId: 'requirements',
    ...(options.scope === false
      ? {}
      : { scope: { applicationId: projectId, moduleId: 'ontology-module' } }),
    'x-ontology-group': options.group ?? '',
    objects: [],
    version: { number: 4, state: 'draft' },
  };
  f.backup.files.push({
    fileId,
    node: {
      id: fileId,
      name: 'Requirements model',
      type: 'file',
      fileType: 'ontology',
      docType: 'ontology',
      parentId: null,
      path: '/Requirements.ontology.json',
      createdAt: 1,
      updatedAt: 1,
      ...(options.nativeModuleId !== undefined ? { remoteModuleId: options.nativeModuleId } : {}),
    },
    local: content,
  });
  await f.saveBackup();
  return { fileId, content };
}

it.each(['', 'sales'])(
  'refuses an occupied ontology group %s including revision zero before creating a copy or queue',
  async (group) => {
    const f = await fixture();
    const backup = await ontologyBackup(f, { group });
    f.ontology.revisions = { [group]: 0 };
    f.remote.set(backup.fileId, {
      node: {
        id: backup.fileId,
        remoteId: backup.fileId,
        name: 'Existing model',
        type: 'file',
        fileType: 'ontology',
        docType: 'ontology',
        remoteModuleId: 'ontology-module',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
        nodeRevision: '1',
        contentRevision: '1',
      },
      draft: { docContent: JSON.stringify(backup.content) },
    });
    await expect(
      f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, backup.fileId, 'local'),
    ).rejects.toMatchObject({
      code: 'ONTOLOGY_RESTORE_SCOPE_OCCUPIED',
      applied: false,
      existingFileId: backup.fileId,
      moduleId: 'ontology-module',
      group,
    });
    expect(await f.base.listTree(projectId)).toEqual([]);
    expect(await f.base.listOutboxRecords(projectId)).toEqual([]);
    expect(f.commits).toEqual([]);
    expect(
      (await f.base.listSyncRecoveryBackups(projectId)).find((item) => item.id === f.backup.id),
    ).toEqual(f.backup);
  },
);

it('recovers a scope-less group with verified native module ownership without changing its body', async () => {
  const f = await fixture();
  const backup = await ontologyBackup(f, {
    group: 'sales',
    nativeModuleId: 'ontology-module',
    scope: false,
  });
  await f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, backup.fileId, 'local');
  const operation = f.commits[0]!.operations[0]!;
  expect(operation.draft).toMatchObject({ moduleId: 'ontology-module', docType: 'ontology' });
  expect(JSON.parse(String(operation.draft!.docContent))).toEqual(backup.content);
  expect(await f.base.readFile(projectId, operation.nodeId)).toEqual(backup.content);
  expect(
    f.request.mock.calls.some(([path]) =>
      path.endsWith(`/draft/revisions/${projectId}/ontology-module`),
    ),
  ).toBe(true);
});

it.each([undefined, ''])(
  'does not guess a common module for a scope-less backup with native ownership %s',
  async (nativeModuleId) => {
    const f = await fixture();
    const backup = await ontologyBackup(f, {
      scope: false,
      ...(nativeModuleId !== undefined ? { nativeModuleId } : {}),
    });
    await expect(
      f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, backup.fileId, 'local'),
    ).rejects.toMatchObject({ code: 'ONTOLOGY_RESTORE_SCOPE_UNVERIFIED', applied: false });
    expect(f.request.mock.calls.some(([path]) => path.includes('/draft/revisions/'))).toBe(false);
    expect(await f.base.listTree(projectId)).toEqual([]);
    expect(await f.base.listOutboxRecords(projectId)).toEqual([]);
  },
);

it('rejects a backup declaration that disagrees with native module ownership', async () => {
  const f = await fixture();
  const backup = await ontologyBackup(f, { nativeModuleId: 'another-module' });
  await expect(
    f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, backup.fileId, 'local'),
  ).rejects.toMatchObject({ code: 'ONTOLOGY_RESTORE_SCOPE_UNVERIFIED' });
  expect(f.commits).toEqual([]);
  expect(await f.base.listTree(projectId)).toEqual([]);
});

it('uses native remote metadata to identify an occupied scope-less group from an older backup', async () => {
  const f = await fixture();
  const backup = await ontologyBackup(f, { scope: false, group: 'sales' });
  f.ontology.revisions = { sales: 2 };
  f.remote.set(backup.fileId, {
    node: {
      id: backup.fileId,
      remoteId: backup.fileId,
      name: 'Existing group',
      type: 'file',
      fileType: 'ontology',
      docType: 'ontology',
      remoteModuleId: 'ontology-module',
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
      nodeRevision: '1',
      contentRevision: '1',
    },
    draft: { docContent: JSON.stringify(backup.content) },
  });
  await expect(
    f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, backup.fileId, 'local'),
  ).rejects.toMatchObject({
    code: 'ONTOLOGY_RESTORE_SCOPE_OCCUPIED',
    existingFileId: backup.fileId,
  });
  expect(await f.base.listTree(projectId)).toEqual([]);
  expect(f.commits).toEqual([]);
});

it('does not interpret an invalid group-list response as an unoccupied module', async () => {
  const f = await fixture();
  const backup = await ontologyBackup(f);
  f.ontology.revisions = { '': '2' };
  await expect(
    f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, backup.fileId, 'local'),
  ).rejects.toMatchObject({ code: 'ONTOLOGY_RESTORE_SCOPE_UNVERIFIED' });
  expect(await f.base.listTree(projectId)).toEqual([]);
  expect(f.commits).toEqual([]);
});

it('does not read a different application declared by a backup', async () => {
  const f = await fixture();
  const backup = await ontologyBackup(f);
  backup.content.scope!.applicationId = 'another-project';
  await f.saveBackup();
  const callsBefore = f.request.mock.calls.length;
  await expect(
    f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, backup.fileId, 'local'),
  ).rejects.toMatchObject({ code: 'ONTOLOGY_RESTORE_SCOPE_UNVERIFIED' });
  expect(f.request.mock.calls.length).toBe(callsBefore);
  expect(f.commits).toEqual([]);
});

it('does not treat an unavailable current tenant as verification of the backup tenant', async () => {
  const f = await fixture();
  const backup = await ontologyBackup(f);
  Object.assign(backup.content.scope!, { topUnit: 'declared-tenant' });
  await f.saveBackup();
  const callsBefore = f.request.mock.calls.length;
  await expect(
    f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, backup.fileId, 'local'),
  ).rejects.toMatchObject({ code: 'ONTOLOGY_RESTORE_SCOPE_UNVERIFIED', applied: false });
  expect(f.request.mock.calls.length).toBe(callsBefore);
  expect(await f.base.listTree(projectId)).toEqual([]);
});

it('keeps a valid raw ontology backup unchanged while removing its old base revision only from the new submission', async () => {
  const f = await fixture();
  const backup = await ontologyBackup(f);
  const raw = JSON.stringify(
    {
      ...backup.content,
      version: { number: 7, baseVersion: 6 },
      'x-tracking': {
        nodeId: 'existing-node',
        custom: ['keep', 42],
        baseVersion: 99,
        huge: 'UNROUNDED_INTEGER',
      },
    },
    null,
    2,
  ).replace('"UNROUNDED_INTEGER"', '9007199254740993');
  f.backup.files.find((file) => file.fileId === backup.fileId)!.local = raw;
  await f.saveBackup();
  await f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, backup.fileId, 'local');
  const operation = f.commits[0]!.operations[0]!;
  const submittedText = String(operation.draft?.docContent);
  const submitted = JSON.parse(submittedText);
  expect(submitted.version).toEqual({ number: 7 });
  expect(submitted['x-tracking']).toMatchObject({
    nodeId: 'existing-node',
    custom: ['keep', 42],
    baseVersion: 99,
  });
  expect(submittedText).toContain('"huge": 9007199254740993');
  expect(submittedText).toContain('"baseVersion": 99');
  expect(await f.base.readFile(projectId, operation.nodeId)).toBe(raw);
  expect(
    (await f.base.listSyncRecoveryBackups(projectId)).find((item) => item.id === f.backup.id),
  ).toEqual(f.backup);
});

it.each([new LocodeApiError('Access denied', 403), new Error('Network unavailable')])(
  'preserves the backup without creating a copy when the authoritative ontology check fails: %s',
  async (reason) => {
    const f = await fixture();
    const backup = await ontologyBackup(f);
    f.ontology.readError = reason;
    await expect(
      f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, backup.fileId, 'local'),
    ).rejects.toMatchObject({ code: 'ONTOLOGY_RESTORE_SCOPE_UNVERIFIED', cause: reason });
    expect(await f.base.listTree(projectId)).toEqual([]);
    expect(await f.base.listOutboxRecords(projectId)).toEqual([]);
    expect(f.commits).toEqual([]);
    expect(
      (await f.base.listSyncRecoveryBackups(projectId)).find((item) => item.id === f.backup.id),
    ).toEqual(f.backup);
  },
);

it('reports an applied but unsynchronized ontology copy if the native uniqueness guard rejects a race', async () => {
  const f = await fixture();
  const backup = await ontologyBackup(f);
  f.ontology.commitError = new LocodeApiError('该作用域已有模型', 409);
  await expect(
    f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, backup.fileId, 'local'),
  ).rejects.toMatchObject({ code: 'WORKSPACE_RECOVERY_PENDING', applied: true });
  const restored = (await f.base.listTree(projectId)).find((node) => node.fileType === 'ontology')!;
  expect(restored.id).not.toBe(backup.fileId);
  expect(await f.base.readFile(projectId, restored.id)).toEqual(backup.content);
  expect(
    (await f.base.listSyncRecoveryBackups(projectId)).find((item) => item.id === f.backup.id),
  ).toEqual(f.backup);
  expect(await f.base.listOutboxRecords(projectId)).not.toEqual([]);
});

it.each([
  { fileType: 'md' as const, docType: 'requirement', content: '' },
  { fileType: 'md' as const, docType: 'plan', content: '# Kept plan' },
  { fileType: 'db' as const, docType: 'tableDesign', content: { tables: [], relations: [] } },
  { fileType: 'ontology' as const, docType: 'ontology', content: { entities: [], version: {} } },
])(
  'keeps a remotely deleted $docType in a new backend-valid document identity',
  async ({ fileType, docType, content }) => {
    const f = await fixture();
    const oldId = 'retired-document';
    await f.base.createFile(projectId, null, 'Deleted remotely', fileType, content, {
      id: oldId,
      docType,
    });
    await f.base.putFileSyncState(projectId, {
      fileId: oldId,
      fileType,
      remoteId: oldId,
      remoteNodeRevision: '1',
      remoteContentRevision: '1',
      localRevision: 2,
      status: 'recovery',
      updatedAt: 1,
    });
    await f.adapter.resolveFileConflict(projectId, oldId, 'keep-local');
    const operation = f.commits[0]!.operations[0]!;
    expect(operation.nodeId).not.toBe(oldId);
    expect(operation).toMatchObject({
      kind: 'upsert',
      remoteId: operation.nodeId,
      draft: {
        docId: operation.nodeId,
        docType,
        docContent: typeof content === 'string' ? content : JSON.stringify(content),
      },
      publish: false,
    });
    expect(await f.base.getFileSyncState(projectId, operation.nodeId)).toMatchObject({
      status: 'clean',
    });
    expect(await f.base.readFile(projectId, operation.nodeId)).toEqual(content);
    expect(await f.base.getNode(projectId, oldId)).toBeUndefined();
    expect(await f.base.listOutboxRecords(projectId)).toEqual([]);
    expect(
      (await f.base.listSyncRecoveryBackups(projectId)).some((backup) =>
        backup.files.some(
          (file) => file.fileId === oldId && JSON.stringify(file.local) === JSON.stringify(content),
        ),
      ),
    ).toBe(true);
  },
);
