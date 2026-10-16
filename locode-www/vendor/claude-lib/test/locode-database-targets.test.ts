import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createMemoryStorageAdapter,
  createClaudeCodeAgentRuntime,
} from '../packages/core/src/browser.js';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/index.js';
import { ClaudeWebDatabase, createIndexedDbStorageAdapter } from '@local/claude-code-agent-web';
import { LocodeDatabaseTargetStore } from '../packages/locode-bridge/src/locodeDatabaseTargetStore.js';
import {
  createLocodeDatabaseMcpTools,
  LOCODE_DB_HOST_SELECT_TARGETS_TOOL_NAME,
  parseLocodeDatabaseTargetInput,
  withLocodeDatabaseTargets,
  beforeLocodeDatabaseWrite,
} from '../packages/locode-bridge/src/locodeDatabaseMcpTools.js';
import { createLocodeArtifactRuntimeTools } from '../packages/locode-mcp/src/runtimeTools.js';
import { createLocodeRuntimeHost } from '../packages/locode-bridge/src/runtimeHost.js';
import { createReadTool } from '../packages/core/src/tools/file/createReadTool.js';
import { createWriteTool } from '../packages/core/src/tools/file/createWriteTool.js';
import { createEditTool } from '../packages/core/src/tools/file/createEditTool.js';
import { createTempWorkspace, createTestContainer, runTool } from './helpers.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

const owner = { applicationId: 'fixture-app', topUnit: 'fixture-tenant', userCode: 'fixture-user' };
const resources = [
  { serviceId: 'db-a', serviceName: 'A' },
  { serviceId: 'db-b', serviceName: 'B', asDefault: 'T' },
];
const documents = [
  { docId: 'doc-a', docName: 'A', resources: [{ resourceId: 'db-a' }, { resourceId: 'db-b' }] },
  { docId: 'doc-b', docName: 'B', resources: [] },
];
const sessionInput = { resourceId: 'db-a', docId: 'doc-b', source: { kind: 'session' as const } };
const databases: ClaudeWebDatabase[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const db of databases.splice(0)) {
    db.close();
    await db.delete();
  }
});

function fixture(storage = createMemoryStorageAdapter(), engineId = 'claude') {
  const catalog = { resources: [...resources], documents: [...documents] };
  let plan = { planDocId: 'plan-a', digest: 'read-1', intentDigest: 'intent-1' };
  const bridge = {
    executeCommand: vi.fn(async (command: string, input?: unknown) => {
      if (command === 'locode.database.listResources') return { resources: catalog.resources };
      if (command === 'locode.database.listTableDesignDocuments')
        return { documents: catalog.documents };
      if (command === 'locode.database.openResourceDraft') {
        const { docId } = input as { docId: string };
        return { fileId: docId, document: { docId, resources: documents[0]!.resources } };
      }
      throw new Error('Unexpected write command: ' + command);
    }),
  };
  const options = {
    storage,
    owner,
    engineId,
    bridge,
    assertSession: vi.fn(async (_id: string) => {}),
    readPlanSource: vi.fn(async (_session: string, id: string) => {
      if (id !== plan.planDocId) throw new Error('Plan binding conflict.');
      return { ...plan };
    }),
  };
  const store = new LocodeDatabaseTargetStore(options);
  return {
    store,
    options,
    storage,
    catalog,
    bridge,
    setPlan(value: typeof plan) {
      plan = value;
    },
  };
}

async function select(f: ReturnType<typeof fixture>, input = sessionInput, id = 'session_test') {
  return await f.store.confirm(id, await f.store.prepare(id, input));
}

describe('independent durable database target choices', () => {
  it.each([0, 1, 2])(
    'resolves all DB counts independently of %s ER documents without writes',
    async (docCount) => {
      for (const count of [0, 1, 2]) {
        const f = fixture();
        f.catalog.resources = resources.slice(0, count);
        f.catalog.documents = documents.slice(0, docCount);
        const write = vi.spyOn(f.storage, 'writeAgentMetadata');
        const current = await f.store.read('session_test');
        expect(current.resource.status).toBe(
          count === 0 ? 'unavailable' : count === 1 ? 'selected' : 'selection-required',
        );
        expect(current.document.status).toBe(
          docCount === 0 ? 'create-required' : docCount === 1 ? 'selected' : 'selection-required',
        );
        expect(write).not.toHaveBeenCalled();
        expect(f.bridge.executeCommand.mock.calls.every(([name]) => name.includes('.list'))).toBe(
          true,
        );
      }
    },
  );

  it('preserves both independent explicit IDs and V2 multi-resource candidates across reconstruction', async () => {
    const f = fixture();
    await select(f, { ...sessionInput, docId: 'doc-a' });
    const restored = new LocodeDatabaseTargetStore(f.options);
    expect(await restored.read('session_test')).toMatchObject({
      resource: { status: 'selected', id: 'db-a', source: { kind: 'session' } },
      document: { status: 'selected', id: 'doc-a' },
      documents: [{ docId: 'doc-a', resourceIds: ['db-a', 'db-b'] }, { docId: 'doc-b' }],
    });
    expect(await restored.hydrate('session_test')).toMatchObject({
      resourceId: 'db-a',
      docId: 'doc-a',
    });
    expect(f.bridge.executeCommand.mock.calls.every(([command]) => command.includes('.list'))).toBe(
      true,
    );
  });

  it('reuses the sole native legacy document even when its old resource differs from the selected DB', async () => {
    const f = fixture();
    // Native discovery returns an identity summary, not a format/resource ownership filter.
    f.catalog.documents = [
      { docId: 'legacy-doc', docName: 'Existing V1', resourceId: 'db-a' } as never,
    ];
    const prepared = await f.store.prepare('session_test', {
      resourceId: 'db-b',
      source: { kind: 'session' },
    });
    await f.store.confirm('session_test', prepared);
    expect(await f.store.read('session_test')).toMatchObject({
      resource: { id: 'db-b' },
      document: { id: 'legacy-doc', status: 'selected' },
    });
    expect(await f.store.hydrate('session_test')).toMatchObject({
      resourceId: 'db-b',
      docId: 'legacy-doc',
    });
    expect(f.bridge.executeCommand.mock.calls.every(([name]) => !name.includes('create'))).toBe(
      true,
    );
  });

  it('does not clear one axis when confirming only the other', async () => {
    const f = fixture();
    await select(f);
    const input = { docId: 'doc-a', source: { kind: 'session' as const }, replaceExisting: true };
    await f.store.confirm('session_test', await f.store.prepare('session_test', input));
    expect(await f.store.read('session_test')).toMatchObject({
      resource: { id: 'db-a' },
      document: { id: 'doc-a' },
    });
  });

  it.each(['resource', 'document'] as const)(
    'never replaces a deleted explicit %s with a remaining unique candidate',
    async (axis) => {
      const f = fixture();
      await select(f);
      if (axis === 'resource') f.catalog.resources = [resources[1]!];
      else f.catalog.documents = [documents[0]!];
      expect((await f.store.read('session_test'))[axis].status).toBe('invalid');
      await expect(
        f.store.prepare('session_test', {
          ...sessionInput,
          ...(axis === 'resource' ? { resourceId: 'db-b' } : { docId: 'doc-a' }),
        }),
      ).rejects.toThrow('Clarify');
    },
  );

  it('keeps owner, tenant, application, engine and session namespaces separate and rejects a copied wrong envelope', async () => {
    const f = fixture();
    const write = vi.spyOn(f.storage, 'writeAgentMetadata');
    await select(f);
    for (const scope of [
      { owner: { ...owner, userCode: 'other' } },
      { owner: { ...owner, topUnit: 'other' } },
      { owner: { ...owner, applicationId: 'other' } },
      { engineId: 'pi' },
    ]) {
      expect(
        (await new LocodeDatabaseTargetStore({ ...f.options, ...scope }).read('session_test'))
          .resource.status,
      ).toBe('selection-required');
    }
    expect((await f.store.read('other-session')).resource.status).toBe('selection-required');
    const [key, value, id] = write.mock.calls[0]!;
    await f.storage.writeAgentMetadata(
      key,
      { ...value, owner: { ...owner, userCode: 'other' } },
      id,
    );
    await expect(f.store.read('session_test')).rejects.toThrow('does not match');
  });

  it('does not confirm if catalog or selection changed while the permission card was open', async () => {
    const f = fixture();
    const first = await f.store.prepare('session_test', sessionInput);
    await select(f, { ...sessionInput, resourceId: 'db-b' });
    await expect(f.store.confirm('session_test', first)).rejects.toThrow('conflicts');
    const second = await f.store.prepare('session_test', {
      ...sessionInput,
      replaceExisting: true,
    });
    f.catalog.documents.push({ docId: 'doc-c', docName: 'C', resources: [] });
    await expect(f.store.confirm('session_test', second)).rejects.toThrow(
      'changed during confirmation',
    );
  });

  it('uses fresh native plan digest for permission CAS, then validates plan intent rather than progress-only edits', async () => {
    const f = fixture();
    const input = { ...sessionInput, source: { kind: 'plan' as const, planDocId: 'plan-a' } };
    const initial = await f.store.prepare('session_test', input);
    f.setPlan({ planDocId: 'plan-a', digest: 'read-2', intentDigest: 'intent-1' });
    await expect(f.store.confirm('session_test', initial)).rejects.toThrow(
      'changed during confirmation',
    );
    await f.store.confirm('session_test', await f.store.prepare('session_test', input));
    f.setPlan({ planDocId: 'plan-a', digest: 'read-3', intentDigest: 'intent-1' });
    expect((await f.store.read('session_test')).resource.status).toBe('selected');
    f.setPlan({ planDocId: 'plan-a', digest: 'read-4', intentDigest: 'intent-2' });
    expect((await f.store.read('session_test')).resource.status).toBe('invalid');
    f.setPlan({ planDocId: 'another-plan', digest: 'read-5', intentDigest: 'intent-2' });
    expect((await f.store.read('session_test')).document.status).toBe('invalid');
  });

  it('rejects malformed inputs and failed persistence rather than claiming saved', async () => {
    for (const input of [
      {},
      { source: { kind: 'session' } },
      { resourceId: ' db-a', source: { kind: 'session' } },
      { resourceId: 'db-a', source: { kind: 'plan' } },
      { resourceId: 'db-a', source: { kind: 'session', planDocId: 'x' } },
    ])
      expect(() => parseLocodeDatabaseTargetInput(input)).toThrow();
    const f = fixture();
    const prepared = await f.store.prepare('session_test', sessionInput);
    vi.spyOn(f.storage, 'writeAgentMetadata').mockRejectedValueOnce(
      new Error('Fixture storage unavailable.'),
    );
    await expect(f.store.confirm('session_test', prepared)).rejects.toThrow('storage unavailable');
    expect((await f.store.read('session_test')).resource.status).toBe('selection-required');
  });

  it('does not save an approved selection after Stop, and ignores catalog ordering alone', async () => {
    const f = fixture();
    const prepared = await f.store.prepare('session_test', sessionInput);
    const write = vi.spyOn(f.storage, 'writeAgentMetadata');
    const controller = new AbortController();
    controller.abort();
    await expect(f.store.confirm('session_test', prepared, controller.signal)).rejects.toThrow();
    expect(write).not.toHaveBeenCalled();
    f.catalog.resources.reverse();
    f.catalog.documents.reverse();
    await f.store.confirm('session_test', prepared);
    expect((await f.store.read('session_test')).document.id).toBe('doc-b');
  });

  it('freezes reviewed input and rejects later mutation of the prepared selection intent', async () => {
    const f = fixture();
    const input = structuredClone(sessionInput);
    const prepared = await f.store.prepare('session_test', input);
    input.resourceId = 'db-b';
    await f.store.confirm('session_test', prepared);
    expect((await f.store.read('session_test')).resource.id).toBe('db-a');
    const next = await f.store.prepare('session_test', { ...input, replaceExisting: true });
    next.input.docId = 'doc-a';
    await expect(f.store.confirm('session_test', next)).rejects.toThrow(
      'changed during confirmation',
    );
    expect((await f.store.read('session_test')).document.id).toBe('doc-b');
  });

  it('keeps simultaneous confirmations from two store instances from overwriting each other', async () => {
    const f = fixture();
    const other = new LocodeDatabaseTargetStore(f.options);
    const first = await f.store.prepare('session_test', sessionInput);
    const second = await other.prepare('session_test', { ...sessionInput, resourceId: 'db-b' });
    const result = await Promise.allSettled([
      f.store.confirm('session_test', first),
      other.confirm('session_test', second),
    ]);
    expect(result.map((entry) => entry.status)).toEqual(['fulfilled', 'rejected']);
    expect((await f.store.read('session_test')).resource.id).toBe('db-a');
  });
});

describe('target tool permission and canonical write boundaries', () => {
  it.each(['Write', 'Edit'] as const)(
    'never writes a hidden DB context through a suffix-free %s alias',
    async (name) => {
      const f = fixture();
      await select(f);
      const path = '/workspace/__db_resource__db-a__context';
      const workspace = createMemoryWorkspaceAdapter({
        '__db_resource__db-a__context': '{"name":"old"}',
      });
      const container = createTestContainer({ cwd: workspace.cwd() });
      container.adapters.workspace = workspace;
      container.planMode.enabled = false;
      await runTool(createReadTool(), { file_path: path }, container);
      const write = vi.spyOn(workspace, 'writeTextAtomic');
      const resolve = vi.fn(async () => ({ fileId: 'doc-b' }));
      const tool = withLocodeDatabaseTargets(
        name === 'Write' ? createWriteTool() : createEditTool(),
        f.store,
        resolve,
      );
      const input =
        name === 'Write'
          ? { file_path: path, content: '{"name":"new"}' }
          : { file_path: path, old_string: 'old', new_string: 'new' };
      await expect(runTool(tool, input, container)).rejects.toThrow(
        'Hidden database snapshots are read-only',
      );
      expect(write).not.toHaveBeenCalled();
      expect(resolve).not.toHaveBeenCalled();
    },
  );
  it.each(['Write', 'Edit'] as const)(
    'blocks real Core %s if selection changes while its permission is pending',
    async (name) => {
      const f = fixture();
      await select(f);
      const workspace = createMemoryWorkspaceAdapter({ 'vfs-node.db.json': '{"name":"old"}' });
      const write = vi.spyOn(workspace, 'writeTextAtomic');
      const resolve = vi.fn(async () => ({ fileId: 'doc-b' }));
      const container = createTestContainer({
        cwd: workspace.cwd(),
        permissions: {
          async decide() {
            await select(f, {
              ...sessionInput,
              docId: 'doc-a',
              replaceExisting: true,
            } as typeof sessionInput);
            return { behavior: 'allow' as const };
          },
        },
      });
      container.adapters.workspace = workspace;
      container.planMode.enabled = false;
      const path = '/workspace/vfs-node.db.json';
      await runTool(createReadTool(), { file_path: path }, container);
      const tool = withLocodeDatabaseTargets(
        name === 'Write' ? createWriteTool() : createEditTool(),
        f.store,
        resolve,
      );
      const input =
        name === 'Write'
          ? { file_path: path, content: '{"name":"new"}' }
          : { file_path: path, old_string: 'old', new_string: 'new' };
      await expect(runTool(tool, input, container)).rejects.toThrow(
        'not the selected native design',
      );
      expect(resolve).toHaveBeenCalledWith(
        path,
        expect.objectContaining({ exists: true, content: '{"name":"old"}' }),
        false,
      );
      expect(write).not.toHaveBeenCalled();
      expect((await workspace.readTextWithMetadata(path)).content).toBe('{"name":"old"}');
    },
  );

  it('uses native identity rather than the local file ID, denies new DB Write, and leaves non-DB writes unchanged', async () => {
    const f = fixture();
    await select(f);
    const workspace = createMemoryWorkspaceAdapter({ 'local-node.db.json': '{"name":"old"}' });
    const container = createTestContainer({ cwd: workspace.cwd() });
    container.adapters.workspace = workspace;
    container.planMode.enabled = false;
    const resolve = vi.fn(async () => ({ fileId: 'doc-b' }));
    const tool = withLocodeDatabaseTargets(createWriteTool(), f.store, resolve);
    const path = '/workspace/local-node.db.json';
    await runTool(createReadTool(), { file_path: path }, container);
    expect(
      (await runTool(tool, { file_path: path, content: '{"name":"new"}' }, container)).result
        .isError,
    ).toBeUndefined();
    expect((await workspace.readTextWithMetadata(path)).content).toBe('{"name":"new"}');
    await expect(
      runTool(tool, { file_path: '/workspace/new.db.json', content: '{}' }, container),
    ).rejects.toThrow('stage_design_document');
    expect((await workspace.readTextWithMetadata('/workspace/new.db.json')).exists).toBe(false);
    const choices = vi.spyOn(f.store, 'read');
    choices.mockClear();
    expect(
      (
        await runTool(
          withLocodeDatabaseTargets(createWriteTool(), f.store),
          {
            file_path: '/workspace/new.md',
            content: '# Normal note',
          },
          container,
        )
      ).result.isError,
    ).toBeUndefined();
    expect(choices).not.toHaveBeenCalled();
    expect((await workspace.readTextWithMetadata('/workspace/new.md')).content).toBe(
      '# Normal note',
    );
  });
  it('asks explicit permission showing native names/IDs, respects deny, and keeps reads read-only', async () => {
    const f = fixture();
    const tools = createLocodeDatabaseMcpTools(f.bridge, true, f.store);
    const target = tools.find((item) => item.name === LOCODE_DB_HOST_SELECT_TARGETS_TOOL_NAME)!;
    const workspace = await createTempWorkspace();
    try {
      const container = createTestContainer({ cwd: workspace.cwd });
      let decision: 'allow' | 'deny' = 'deny';
      const permission = vi.fn(async (event) => {
        if (event.type === 'permission_request')
          await container.permissionChannel.resolve(event.requestId, { behavior: decision });
      });
      expect((await runTool(target, sessionInput, container, permission)).result.isError).toBe(
        true,
      );
      expect(JSON.stringify(permission.mock.calls)).toContain('db-a');
      expect(JSON.stringify(permission.mock.calls)).toContain('doc-b');
      expect((await f.store.read('session_test')).resource.status).toBe('selection-required');
      decision = 'allow';
      expect(
        (await runTool(target, sessionInput, container, permission)).result.data,
      ).toMatchObject({ saved: true });
      const writes = vi.spyOn(f.storage, 'writeAgentMetadata');
      for (const tool of tools.filter((item) => item.name !== target.name))
        expect((await runTool(tool, {}, container)).result.isError).toBeUndefined();
      expect(writes).not.toHaveBeenCalled();
      expect(
        createLocodeDatabaseMcpTools(f.bridge, false, f.store).some(
          (item) => item.name === target.name,
        ),
      ).toBe(false);
    } finally {
      await workspace.cleanup();
    }
  });

  it('checks again after the canonical DB permission wait and before native IO', async () => {
    const f = fixture();
    await select(f);
    const nativeWrite = vi.fn(async () => ({ confirmed: true }));
    const service = { applicationId: owner.applicationId, createDatabaseDraftTable: nativeWrite };
    const workspace = await createTempWorkspace();
    try {
      const permission = {
        async decide() {
          await select(f, {
            ...sessionInput,
            resourceId: 'db-b',
            replaceExisting: true,
          } as typeof sessionInput);
          return { behavior: 'allow' as const };
        },
      };
      const tools = createLocodeArtifactRuntimeTools(service as never, {
        beforeConfirmedWrite: (name, input, context) =>
          beforeLocodeDatabaseWrite(name, input, context, f.store, service as never),
      });
      const tool = tools.find((item) => item.name === 'mcp__locode_db__create_draft_table')!;
      const result = await runTool(
        tool,
        {
          resourceId: 'db-a',
          tableName: 'FIXTURE',
          tableLabelName: 'Fixture',
          columns: [],
          confirmWrite: true,
        },
        createTestContainer({ cwd: workspace.cwd, permissions: permission }),
      );
      expect(result.result.isError).toBe(true);
      expect(result.result.content).toContain('changed before dispatch');
      expect(nativeWrite).not.toHaveBeenCalled();
    } finally {
      await workspace.cleanup();
    }
  });

  it('keeps old-stage identities, allows original receipt-only recovery and leaves non-DB stages independent', async () => {
    const f = fixture();
    await select(f);
    const context = { services: { sessionId: 'session_test' } } as never;
    const service = {
      readStagedDatabaseTargets: vi.fn(async () => ({
        stageId: 'stage',
        docIds: ['doc-a'],
        resourceIds: ['db-a', 'db-b'],
        firstDesign: false,
        receiptOnly: false,
      })),
    };
    await expect(
      beforeLocodeDatabaseWrite(
        'mcp__locode_artifact__commit',
        { stageId: 'stage' },
        context,
        f.store,
        service as never,
      ),
    ).rejects.toThrow('no longer matches');
    await select(f, {
      ...sessionInput,
      docId: 'doc-a',
      replaceExisting: true,
    } as typeof sessionInput);
    await expect(
      beforeLocodeDatabaseWrite(
        'mcp__locode_artifact__commit',
        { stageId: 'stage' },
        context,
        f.store,
        service as never,
      ),
    ).resolves.toBeUndefined();
    f.catalog.documents = [];
    service.readStagedDatabaseTargets.mockResolvedValue({
      stageId: 'stage',
      docIds: ['doc-a'],
      resourceIds: ['db-a'],
      firstDesign: false,
      receiptOnly: true,
    });
    await expect(
      beforeLocodeDatabaseWrite(
        'mcp__locode_artifact__commit',
        { stageId: 'stage' },
        context,
        f.store,
        service as never,
      ),
    ).resolves.toBeUndefined();
    service.readStagedDatabaseTargets.mockResolvedValue({
      stageId: 'stage',
      docIds: [],
      resourceIds: [],
      firstDesign: false,
      receiptOnly: false,
    });
    await expect(
      beforeLocodeDatabaseWrite(
        'mcp__locode_artifact__commit',
        { stageId: 'stage' },
        context,
        f.store,
        service as never,
      ),
    ).resolves.toBeUndefined();
    service.readStagedDatabaseTargets.mockResolvedValue({
      stageId: 'first',
      docIds: ['new-native-id'],
      resourceIds: [],
      firstDesign: true,
      receiptOnly: false,
    });
    await expect(
      beforeLocodeDatabaseWrite(
        'mcp__locode_artifact__commit',
        { stageId: 'first' },
        context,
        f.store,
        service as never,
      ),
    ).resolves.toBeUndefined();
  });

  it('rejects child selection, but lets trusted children read root choices and retains their write checks', async () => {
    const f = fixture();
    const tool = createLocodeDatabaseMcpTools(f.bridge, true, f.store).find(
      (item) => item.name === LOCODE_DB_HOST_SELECT_TARGETS_TOOL_NAME,
    )!;
    const iterator = tool.execute(sessionInput, { agentId: 'child' } as never);
    expect((await iterator.next()).value).toMatchObject({ isError: true });
    expect(f.options.assertSession).not.toHaveBeenCalled();
  });

  it('requires both targets for a new table but does not require ER creation for existing-table writes', async () => {
    const f = fixture();
    const workspace = await createTempWorkspace();
    try {
      const execute = vi.fn(async function* () {
        return { content: 'Native result.' };
      });
      const make = (name: string) =>
        withLocodeDatabaseTargets(
          {
            name,
            description: 'Fixture',
            inputSchema: { type: 'object', properties: {} },
            execute,
          },
          f.store,
        );
      const container = createTestContainer({ cwd: workspace.cwd });
      const create = make('mcp__locode_db__create_draft_table');
      expect(
        (await runTool(create, { resourceId: 'db-a', confirmWrite: true }, container)).result
          .isError,
      ).toBe(true);
      f.catalog.resources = [resources[0]!];
      f.catalog.documents = [];
      expect(
        (await runTool(create, { resourceId: 'db-a', confirmWrite: true }, container)).result
          .isError,
      ).toBe(true);
      expect(
        (
          await runTool(
            make('mcp__locode_db__save_draft_table_columns'),
            { resourceId: 'db-a', confirmWrite: true },
            container,
          )
        ).result.isError,
      ).toBeUndefined();
      expect(
        (await runTool(make('mcp__locode_db__stage_design_document'), {}, container)).result
          .isError,
      ).toBeUndefined();
      f.catalog.documents = [documents[0]!];
      expect(
        (await runTool(create, { resourceId: 'db-a', confirmWrite: true }, container)).result
          .isError,
      ).toBeUndefined();
      expect(
        (
          await runTool(
            make('mcp__locode_artifact__stage'),
            { paths: [{ path: 'design.db.json', fileId: 'db-a' }] },
            container,
          )
        ).result.isError,
      ).toBe(true);
      expect(
        (
          await runTool(
            make('mcp__locode_artifact__stage'),
            { paths: [{ path: 'design.db.json', fileId: 'doc-a' }] },
            container,
          )
        ).result.isError,
      ).toBeUndefined();
    } finally {
      await workspace.cleanup();
    }
  });
});

describe('real Max/Mini checkpoint durability', () => {
  it('makes the real Locode host reject wrong root ownership/engine/project before discovery', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ level: 'off', maxLevel: 'off' })),
    );
    const projectId = 'target-host-' + crypto.randomUUID();
    const workspace = createMemoryWorkspaceAdapter();
    const f = fixture();
    const readResources = vi.fn(async () => ({ boundResources: f.catalog.resources }));
    const readDocuments = vi.fn(async () => ({
      documents: [] as Array<{
        docId: string;
        applicationId: string;
        docType: 'tableDesign';
        docName: string;
      }>,
    }));
    const host = await createLocodeRuntimeHost({
      projectId,
      workspace: workspace as never,
      sessionId: 'session_test',
      traceLevel: 'off',
      locodeContext: { ...owner },
      locodeDatabaseMcpTools: f.bridge,
      locodeArtifactService: {
        applicationId: owner.applicationId,
        listDatabaseResources: readResources,
        readNativeDesignDocuments: readDocuments,
      } as never,
    });
    try {
      expect(await host.hydrateDatabaseContext(host.session.id)).toMatchObject({
        resource: { status: 'selection-required' },
        document: { status: 'create-required' },
      });
      expect(f.bridge.executeCommand).not.toHaveBeenCalled();
      readDocuments.mockResolvedValueOnce({
        documents: [
          {
            docId: 'legacy-native',
            applicationId: owner.applicationId,
            docType: 'tableDesign',
            docName: 'Existing legacy document',
          },
        ],
      });
      expect(await host.hydrateDatabaseContext(host.session.id)).toMatchObject({
        document: { id: 'legacy-native', status: 'selected' },
      });
      const baseline = await host.db.sessions.get(host.session.id);
      for (const patch of [
        { metadata: { ...baseline!.metadata, userCode: 'other' } },
        { engineId: 'pi' as const },
        { metadata: { ...baseline!.metadata, locodeProjectId: 'other' } },
        { parentSessionId: 'other' },
        { visibility: 'internal' as const },
      ]) {
        await host.db.sessions.put({ ...baseline!, ...patch });
        f.bridge.executeCommand.mockClear();
        readResources.mockClear();
        readDocuments.mockClear();
        await expect(host.hydrateDatabaseContext(host.session.id)).rejects.toThrow();
        expect(f.bridge.executeCommand).not.toHaveBeenCalled();
        expect(readResources).not.toHaveBeenCalled();
        expect(readDocuments).not.toHaveBeenCalled();
      }
      await host.db.sessions.put(baseline!);
    } finally {
      await host.dispose();
      await ClaudeWebDatabase.delete('claude-code-agent-locode-' + projectId);
    }
  });
  it.each(['claude', 'pi'] as const)(
    'keeps %s confirmed choices through resume and its next real model checkpoint without auto-send',
    async (engineId) => {
      const db = new ClaudeWebDatabase('database-targets-' + crypto.randomUUID());
      databases.push(db);
      const storage = createIndexedDbStorageAdapter({ db });
      const f = fixture(storage, engineId);
      const workspace = createMemoryWorkspaceAdapter();
      let calls = 0;
      const model = new ScriptedBrowserModel(async (request) => {
        calls++;
        return browserStreamEvents(
          calls === 1
            ? [
                { type: 'message_start', messageId: 'choice-call' },
                {
                  type: 'tool_use_delta',
                  index: 0,
                  toolUseId: 'choice',
                  name: LOCODE_DB_HOST_SELECT_TARGETS_TOOL_NAME,
                  inputDelta: JSON.stringify(sessionInput),
                },
                { type: 'message_stop', stopReason: 'tool_calls' },
              ]
            : [
                { type: 'message_start', messageId: 'done-' + calls },
                { type: 'text_delta', text: 'Fixture done.' },
                { type: 'message_stop', stopReason: 'stop' },
              ],
        );
      });
      const runtime = await (
        engineId === 'claude' ? createClaudeCodeAgentRuntime : createPiAgentRuntime
      )({
        toolRegistry: { createTools: () => createLocodeDatabaseMcpTools(f.bridge, true, f.store) },
        adapters: { model, workspace, permissions: browserAutoPermission(), storage },
      });
      try {
        const session = await runtime.createSession({
          sessionId: 'session_test',
          cwd: workspace.cwd(),
          metadata: { userCode: owner.userCode },
        });
        const events = [];
        for await (const event of session.send({
          text: 'Confirm the fixture targets.',
          executionPolicy: { allowedTools: [LOCODE_DB_HOST_SELECT_TARGETS_TOOL_NAME] },
        })) {
          events.push(event);
          if (event.type === 'permission_request')
            await session.resolvePermission(event.requestId, { behavior: 'allow' });
        }
        expect(
          (await f.store.read(session.id)).document.id,
          JSON.stringify(
            events.filter((event) =>
              ['tool_result', 'runtime_error', 'result'].includes(event.type),
            ),
          ),
        ).toBe('doc-b');
        const before = await session.getMessages();
        await session.dispose();
        const restoredStore = new LocodeDatabaseTargetStore(f.options);
        const resumed = await runtime.createSession({
          sessionId: session.id,
          cwd: workspace.cwd(),
          resume: true,
          metadata: { userCode: owner.userCode, freshSessionMetadata: true },
        });
        expect(calls).toBe(2);
        expect((await resumed.getMessages()).map((message) => message.id)).toEqual(
          before.map((message) => message.id),
        );
        expect((await restoredStore.read(session.id)).resource.id).toBe('db-a');
        await collectBrowserEvents(resumed.send('Next manual checkpoint.'));
        expect(calls).toBe(3);
        expect((await restoredStore.read(session.id)).document.id).toBe('doc-b');
        expect((await db.sessions.get(session.id))?.metadata?.freshSessionMetadata).toBe(true);
      } finally {
        await runtime.dispose();
      }
    },
  );
});
