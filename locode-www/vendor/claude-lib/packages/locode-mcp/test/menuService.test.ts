import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocodeMenuService } from '../src/menuService.js';
import { LocodeBackendClient } from '../src/client.js';
import { MemoryStageRepository, type StageRepository } from '../src/stageRepository.js';
import { FileStageRepository } from '../src/fileStageRepository.js';
import { ProjectGenerationSession } from '../src/projectGeneration.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { createLocodeMcpServer } from '../src/server.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  LOCODE_MENU_LIST_TOOL_NAME,
  LOCODE_MENU_STAGE_TOOL_NAME,
  LOCODE_MENU_COMMIT_TOOL_NAME,
  resolveLocodeToolWireName,
} from '../src/toolDefinitions.js';
import { isLocodeExecutionFailure } from '../src/executionFeedback.js';
import type { LocodeMenuOperation } from '../src/types.js';

function moduleRow(moduleId: string, extra: Record<string, unknown> = {}) {
  return {
    moduleId,
    applicationId: 'app1',
    moduleType: 'O',
    moduleName: moduleId,
    preModuleId: 'app1',
    pageCode: 'old-page',
    isInToolbar: 'T',
    orderInd: 10,
    iconUri: 'custom-icon',
    ...extra,
  };
}

function fixture(repository: StageRepository = new MemoryStageRepository()) {
  const state = {
    applicationId: 'app1',
    generation: '3',
    fingerprint: 'native-before',
    modules: [
      moduleRow('menu', {
        moduleConfig: { keep: true, nullable: null },
        moduleDesc: 'preserve',
        sourceId: 'source',
      }),
      moduleRow('hidden', { isInToolbar: 'F', preModuleId: 'menu', orderInd: 9 }),
      moduleRow('untouched', { orderInd: '9223372036854775807', moduleConfig: { keep: 'all' } }),
    ] as Record<string, unknown>[],
    loseReceipt: false,
    applyNone: false,
    partialApply: false,
    unavailable: false,
    unavailableAfterPut: false,
    reject: false,
    race: false,
    corruptConfig: false,
    resetOnReadback: false,
    receiptOnly: false,
  };
  const requests: {
    path: string;
    method: string;
    body?: Record<string, unknown>;
    generation: string | null;
  }[] = [];
  let puts = 0;
  const snapshot = () => ({
    applicationId: state.applicationId,
    fingerprint: state.fingerprint,
    modules: structuredClone(state.modules),
  });
  const fetchImpl: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({
      path,
      method,
      body,
      generation: new Headers(init?.headers).get('X-Project-Generation'),
    });
    if (path.endsWith('/app/info/app1'))
      return Response.json({
        code: 0,
        data: { applicationId: state.applicationId, generation: state.generation },
      });
    assert.ok(path.endsWith('/app/module/menu/app1'), 'Only the native atomic menu route is used');
    if (method === 'PUT') {
      puts += 1;
      const persisted = (
        await Promise.all(
          // The fixture sees every newly created stage through its request flag below.
          stageIds.map((id) => repository.get(id)),
        )
      ).find((record) => record?.menuWritePending);
      assert.equal(persisted?.menuWritePending, true, 'Persist uncertainty before the sole PUT');
      assert.deepEqual(persisted?.preparedRequest, body);
      if (state.reject) return Response.json({ code: 701, message: 'rejected' });
      if (state.race) state.fingerprint = 'concurrent-change';
      if (body.expectedFingerprint !== state.fingerprint)
        return Response.json({ message: 'fingerprint conflict' }, { status: 409 });
      const next = structuredClone(state.modules);
      if (!state.applyNone) {
        const deletes = new Set(body.deleteModuleIds as string[]);
        for (let index = next.length - 1; index >= 0; index -= 1)
          if (deletes.has(String(next[index]!.moduleId))) next.splice(index, 1);
        const updates = body.updates as Record<string, unknown>[];
        for (const patch of state.partialApply ? updates.slice(0, 1) : updates)
          Object.assign(next.find((row) => row.moduleId === patch.moduleId)!, patch, {
            lastUpdateTime: 'server-audit',
            lastUpdator: 'UserD',
          });
        if (!state.partialApply) next.push(...(body.creates as Record<string, unknown>[]));
        if (state.corruptConfig) next[0]!.moduleConfig = { keep: false };
        state.fingerprint = 'native-after';
        if (!state.receiptOnly) state.modules = next;
      }
      state.unavailable = state.unavailableAfterPut;
      if (state.loseReceipt) throw new Error('receipt lost');
      return Response.json({ code: 0, data: snapshot() });
    }
    if (state.unavailable) throw new Error('readback unavailable');
    if (state.resetOnReadback && puts > 0) state.generation = '4';
    return Response.json({ code: 0, data: snapshot() });
  };
  const stageIds: string[] = [];
  const service = (authContextHash = 'identity', applicationId = 'app1') =>
    new LocodeMenuService({
      applicationId,
      client: new LocodeBackendClient({ baseUrl: 'https://example.test', fetchImpl }),
      stageRepository: repository,
      authContextHash,
      projectGeneration: new ProjectGenerationSession(),
    });
  const active = service();
  const stage = async (
    operations: LocodeMenuOperation[] = [
      { action: 'update', moduleId: 'menu', pageCode: 'new-page' },
    ],
  ) => {
    const result = await active.stageOperations(operations);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.ok(result.stageId);
    stageIds.push(result.stageId);
    return result;
  };
  return {
    state,
    requests,
    repository,
    service,
    active,
    stage,
    stageIds,
    fetchImpl,
    puts: () => puts,
  };
}

test('menu operations trim identity references before lookup, preview, frozen request and readback', async () => {
  const f = fixture();
  const operations: LocodeMenuOperation[] = [
    { action: 'create', moduleId: ' parent-new ', moduleName: 'Parent' },
    { action: 'create', moduleId: ' child-new ', parentId: '\tparent-new\n', moduleName: 'Child' },
    { action: 'update', moduleId: ' menu ', pageCode: ' new-page ' },
    { action: 'move', moduleId: '\thidden\n', parentId: ' parent-new ' },
    { action: 'sort', parentId: ' parent-new ', orderedModuleIds: [' child-new ', ' hidden '] },
    { action: 'delete', moduleId: ' untouched ' },
  ];
  const original = structuredClone(operations);
  const stage = await f.stage(operations);
  assert.equal(f.puts(), 0);
  assert.ok(
    stage.preview.every(
      (item) => item.moduleId === undefined || item.moduleId === item.moduleId.trim(),
    ),
  );
  const retained = await f.repository.get(stage.stageId!);
  assert.deepEqual((retained!.payload as { operations: LocodeMenuOperation[] }).operations, [
    { action: 'create', moduleId: 'parent-new', moduleName: 'Parent' },
    { action: 'create', moduleId: 'child-new', parentId: 'parent-new', moduleName: 'Child' },
    { action: 'update', moduleId: 'menu', pageCode: 'new-page' },
    { action: 'move', moduleId: 'hidden', parentId: 'parent-new' },
    { action: 'sort', parentId: 'parent-new', orderedModuleIds: ['child-new', 'hidden'] },
    { action: 'delete', moduleId: 'untouched' },
  ]);
  const saved = await f.active.commitStage(stage.stageId!);
  assert.equal(saved.status, 'completed');
  assert.equal(f.puts(), 1);
  const request = f.requests.find((item) => item.method === 'PUT')!.body!;
  assert.deepEqual(request.deleteModuleIds, ['untouched']);
  assert.ok(
    (request.creates as Record<string, unknown>[]).some(
      (item) => item.moduleId === 'child-new' && item.preModuleId === 'parent-new',
    ),
  );
  assert.ok(
    saved.snapshot!.modules.some(
      (item) => item.moduleId === 'hidden' && item.preModuleId === 'parent-new',
    ),
  );
  assert.ok(
    saved.snapshot!.modules.some(
      (item) => item.moduleId === 'menu' && item.pageCode === 'new-page',
    ),
  );
  assert.deepEqual(operations, original);
});

test('menu snapshot includes hidden O modules and exact long order without legacy aliases', async () => {
  const f = fixture();
  const result = await f.active.listMenus();
  assert.equal(result.fingerprint, 'native-before');
  assert.equal(result.menus.find((row) => row.moduleId === 'menu')?.children?.[0]?.visible, false);
  assert.equal(
    result.menus.find((row) => row.moduleId === 'untouched')?.orderInd,
    '9223372036854775807',
  );
  assert.equal(f.puts(), 0);
});

test('menu capacity applies to final native mutations rather than the authoring operation count', async () => {
  const f = fixture();
  const staged = await f.active.stageOperations(
    Array.from({ length: 101 }, (_, index) => ({
      action: 'update',
      moduleId: 'menu',
      moduleName: `Name ${index}`,
    })),
  );
  assert.equal(staged.ok, true);
  f.stageIds.push(staged.stageId!);
  assert.equal((await f.active.commitStage(staged.stageId!)).status, 'completed');
  const request = f.requests.find((entry) => entry.method === 'PUT')!.body!;
  assert.deepEqual(request.updates, [{ moduleId: 'menu', moduleName: 'Name 100' }]);
  const tooMany = fixture();
  await assert.rejects(
    () =>
      tooMany.active.stageOperations(
        Array.from({ length: 101 }, (_, index) => ({
          action: 'create',
          moduleId: `new-${index}`,
          moduleName: `New ${index}`,
        })),
      ),
    /100 mutations/,
  );
  assert.equal(tooMany.puts(), 0);
});

test('menu stage freezes full rows; single presence-patch PUT clears fields and preserves configuration', async () => {
  const f = fixture();
  const operations: LocodeMenuOperation[] = [
    { action: 'update' as const, moduleId: 'menu', pageCode: null, iconUri: null, visible: false },
  ];
  const staged = await f.active.stageOperations(operations);
  f.stageIds.push(staged.stageId!);
  operations[0]!.pageCode = 'changed-after-review';
  const saved = (await f.repository.get(staged.stageId!))!;
  assert.equal(
    (saved.payload as { before: { modules: Record<string, unknown>[] } }).before.modules[0]!
      .sourceId,
    'source',
  );
  assert.equal(staged.expectedFingerprint, 'native-before');
  assert.equal(f.puts(), 0);
  const result = await f.active.commitStage(staged.stageId!);
  assert.equal(result.status, 'completed');
  assert.deepEqual(f.requests.find((r) => r.method === 'PUT')?.body, {
    expectedFingerprint: 'native-before',
    creates: [],
    deleteModuleIds: [],
    updates: [{ moduleId: 'menu', pageCode: null, iconUri: null, isInToolbar: 'F' }],
  });
  assert.equal(f.requests.find((r) => r.method === 'PUT')?.generation, '3');
  assert.equal(result.snapshot?.modules.find((row) => row.moduleId === 'menu')?.pageCode, null);
  assert.deepEqual(result.snapshot?.modules.find((row) => row.moduleId === 'menu')?.moduleConfig, {
    keep: true,
    nullable: null,
  });
  assert.equal(
    result.snapshot?.modules.find((row) => row.moduleId === 'untouched')?.orderInd,
    '9223372036854775807',
  );
  const count = f.requests.length;
  assert.equal((await f.active.commitStage(staged.stageId!)).replayed, true);
  assert.equal(f.requests.length, count);
});

test('same-generation stale menu stage never rebases and permanently requires a new plan', async () => {
  const f = fixture();
  const staged = await f.stage();
  f.state.modules[0]!.pageCode = 'other-edit';
  f.state.fingerprint = 'concurrent';
  await assert.rejects(f.active.commitStage(staged.stageId!), /fingerprint changed/);
  await assert.rejects(f.active.commitStage(staged.stageId!), /new reviewed plan/);
  assert.equal(f.puts(), 0);
  assert.equal(f.state.modules[0]!.pageCode, 'other-edit');
});

test('server CAS rejection after preflight leaves every row untouched and cannot retry PUT', async () => {
  const f = fixture();
  const staged = await f.stage();
  const baseline = structuredClone(f.state.modules);
  f.state.race = true;
  await assert.rejects(f.active.commitStage(staged.stageId!), /fingerprint conflict/);
  await assert.rejects(f.active.commitStage(staged.stageId!), /new reviewed plan/);
  assert.deepEqual(f.state.modules, baseline);
  assert.equal(f.puts(), 1);
  assert.equal((await f.repository.get(staged.stageId!))?.menuWritePending, undefined);
});

test('another stage reaching the same desired content still invalidates the frozen fingerprint', async () => {
  const f = fixture();
  const staged = await f.stage();
  f.state.modules[0]!.pageCode = 'new-page';
  f.state.fingerprint = 'other-stage-after';
  await assert.rejects(f.active.commitStage(staged.stageId!), /fingerprint changed/);
  assert.equal(f.puts(), 0);
});

test('create, update, and descendant delete form one atomic reviewed batch', async () => {
  const f = fixture();
  const staged = await f.active.stageOperations([
    { action: 'delete', moduleId: 'menu' },
    { action: 'create', moduleId: 'new', moduleName: 'new', visible: false },
    { action: 'create', moduleId: 'new-child', moduleName: 'child', parentId: 'new' },
    { action: 'update', moduleId: 'untouched', pageCode: 'exact-page' },
  ]);
  assert.equal(staged.ok, true);
  f.stageIds.push(staged.stageId!);
  const [first, second] = await Promise.all([
    f.active.commitStage(staged.stageId!),
    f.service().commitStage(staged.stageId!),
  ]);
  assert.equal(first.status, 'completed');
  assert.equal(second.replayed, true);
  assert.equal(f.puts(), 1);
  const request = f.requests.find((row) => row.method === 'PUT')!.body!;
  assert.deepEqual(request.deleteModuleIds, ['menu', 'hidden']);
  assert.equal((request.creates as unknown[]).length, 2);
  assert.equal(first.snapshot!.modules.length, 3);
  assert.deepEqual(
    first.snapshot!.modules.find((row) => row.moduleId === 'untouched')?.moduleConfig,
    { keep: 'all' },
  );
});

test('known atomic business rejection closes the original stage; a no-op never sends PUT', async () => {
  const f = fixture();
  const staged = await f.stage();
  f.state.reject = true;
  await assert.rejects(f.active.commitStage(staged.stageId!), /rejected/);
  await assert.rejects(f.active.commitStage(staged.stageId!), /new reviewed plan/);
  assert.equal(f.puts(), 1);
  assert.equal((await f.repository.get(staged.stageId!))?.menuWritePending, undefined);
  const noop = fixture();
  const plan = await noop.active.stageOperations([
    { action: 'update', moduleId: 'menu', pageCode: 'old-page' },
  ]);
  noop.stageIds.push(plan.stageId!);
  assert.equal((await noop.active.commitStage(plan.stageId!)).status, 'completed');
  assert.equal(noop.puts(), 0);
});

for (const mode of ['lost', 'unapplied', 'partial', 'config', 'generation'] as const) {
  test(`menu ${mode} outcome requires independent complete readback and never repeats mutation`, async () => {
    const f = fixture();
    const staged = await f.active.stageOperations([
      { action: 'update', moduleId: 'menu', pageCode: 'new-page' },
      { action: 'update', moduleId: 'hidden', visible: true },
    ]);
    f.stageIds.push(staged.stageId!);
    f.state.loseReceipt = true;
    f.state.unavailableAfterPut = mode === 'lost';
    f.state.applyNone = mode === 'unapplied';
    f.state.partialApply = mode === 'partial';
    f.state.corruptConfig = mode === 'config';
    f.state.resetOnReadback = mode === 'generation';
    const first = await f.active.commitStage(staged.stageId!);
    assert.equal(first.status, 'uncertain');
    assert.deepEqual(first.committed, []);
    assert.equal(first.snapshot, undefined);
    assert.equal(first.readbackOnly, true);
    assert.equal((await f.repository.get(staged.stageId!))?.menuWritePending, true);
    f.state.unavailable = false;
    const second = await f.service().commitStage(staged.stageId!);
    assert.equal(second.status, mode === 'lost' ? 'completed' : 'uncertain');
    assert.equal(f.puts(), 1);
  });
}

test('successful PUT receipt is insufficient without independent readback', async () => {
  const f = fixture();
  const staged = await f.stage();
  f.state.receiptOnly = true;
  assert.equal((await f.active.commitStage(staged.stageId!)).status, 'uncertain');
  assert.equal((await f.active.commitStage(staged.stageId!)).status, 'uncertain');
  assert.equal(f.puts(), 1);
});

test('hidden menu edits retain an unselected historical parent and do not reorder other rows', async () => {
  const f = fixture();
  f.state.modules[1]!.preModuleId = 'native-common-module';
  const staged = await f.active.stageOperations([
    { action: 'update', moduleId: 'hidden', pageCode: 'published-page' },
  ]);
  f.stageIds.push(staged.stageId!);
  assert.equal((await f.active.commitStage(staged.stageId!)).status, 'completed');
  assert.deepEqual(f.requests.find((r) => r.method === 'PUT')?.body?.updates, [
    { moduleId: 'hidden', pageCode: 'published-page' },
  ]);
  assert.equal(f.state.modules[1]!.preModuleId, 'native-common-module');
});

test('expired, failed, running-without-original-request, foreign app/auth stages cannot dispatch', async () => {
  for (const mode of ['expired', 'failed', 'running', 'missing-request', 'auth', 'app']) {
    const f = fixture();
    const staged = await f.stage();
    const record = (await f.repository.get(staged.stageId!))!;
    if (mode === 'expired') record.expiresAt = '2000-01-01T00:00:00Z';
    if (mode === 'failed') record.state = 'failed';
    if (mode === 'running' || mode === 'missing-request') record.state = 'running';
    if (mode === 'missing-request') record.menuWritePending = true;
    await f.repository.update(record);
    const before = f.requests.length;
    await assert.rejects(
      (mode === 'auth'
        ? f.service('other')
        : mode === 'app'
          ? f.service('identity', 'app2')
          : f.active
      ).commitStage(staged.stageId!),
    );
    assert.equal(f.requests.length, before);
    assert.equal(f.puts(), 0);
  }
});

test('malformed, foreign, noneditable, duplicate, and unsafe snapshot rows fail closed', async () => {
  for (const change of [
    (f: ReturnType<typeof fixture>) => {
      f.state.applicationId = 'app2';
    },
    (f: ReturnType<typeof fixture>) => {
      f.state.modules[0]!.applicationId = 'app2';
    },
    (f: ReturnType<typeof fixture>) => {
      f.state.modules[0]!.moduleType = 'C';
    },
    (f: ReturnType<typeof fixture>) => {
      f.state.modules[0]!.moduleType = 'A';
    },
    (f: ReturnType<typeof fixture>) => {
      f.state.modules.push(f.state.modules[0]!);
    },
    (f: ReturnType<typeof fixture>) => {
      f.state.modules[0]!.orderInd = Number.MAX_SAFE_INTEGER + 1;
    },
    (f: ReturnType<typeof fixture>) => {
      f.state.modules[0]!.preModuleId = 'hidden';
    },
  ]) {
    const f = fixture();
    change(f);
    await assert.rejects(
      f.active.stageOperations([{ action: 'update', moduleId: 'menu', pageCode: 'page' }]),
    );
    assert.equal(f.puts(), 0);
  }
});

for (const repositoryKind of ['memory', 'file']) {
  test(`${repositoryKind} cleanup preserves expired uncertain menu request for read-only recovery`, async () => {
    const directory = await mkdtemp(join(tmpdir(), 'locode-menu-test-'));
    try {
      const repository =
        repositoryKind === 'file'
          ? new FileStageRepository(directory)
          : new MemoryStageRepository();
      const f = fixture(repository);
      const staged = await f.stage();
      f.state.loseReceipt = true;
      f.state.unavailableAfterPut = true;
      assert.equal((await f.active.commitStage(staged.stageId!)).status, 'uncertain');
      const record = (await repository.get(staged.stageId!))!;
      record.expiresAt = '2000-01-01T00:00:00Z';
      await repository.update(record);
      await repository.cleanup();
      assert.equal((await repository.get(staged.stageId!))?.menuWritePending, true);
      f.state.unavailable = false;
      const fresh = repositoryKind === 'file' ? fixture(new FileStageRepository(directory)) : f;
      if (repositoryKind === 'file') {
        fresh.state.modules = structuredClone(f.state.modules);
        fresh.state.fingerprint = f.state.fingerprint;
      }
      assert.equal((await fresh.service().commitStage(staged.stageId!)).status, 'completed');
      assert.equal(f.puts(), 1);
      assert.equal(repositoryKind === 'file' ? fresh.puts() : 0, 0);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
}

test('browser runtime and MCP expose the same complete menu fingerprint and clear-field schema', async () => {
  const f = fixture();
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    projectGeneration: '3',
    baseUrl: 'https://example.test',
    fetchImpl: f.fetchImpl,
  });
  const tool = createLocodeArtifactRuntimeTools(service).find(
    (item) => item.name === LOCODE_MENU_LIST_TOOL_NAME,
  )!;
  const iterator = tool.execute({}, {
    toolUseId: 'menu-list',
    services: { sessionId: 'session' },
  } as never);
  let browser = await iterator.next();
  while (!browser.done) browser = await iterator.next();
  assert.notEqual(browser.value.isError, true);
  const server = createLocodeMcpServer(service);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'menu-test', version: '1' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const mcp = await client.callTool({
      name: resolveLocodeToolWireName(LOCODE_MENU_LIST_TOOL_NAME),
      arguments: {},
    });
    assert.notEqual(mcp.isError, true);
    assert.deepEqual(
      JSON.parse(JSON.stringify(mcp.structuredContent?.result)),
      JSON.parse(String(browser.value.content)),
    );
    const tools = await client.listTools();
    const stageSchema = tools.tools.find(
      (item) => item.name === resolveLocodeToolWireName(LOCODE_MENU_STAGE_TOOL_NAME),
    )!.inputSchema;
    const operations = stageSchema.properties!.operations as {
      items: { properties: { pageCode: { type: string[] } } };
    };
    assert.deepEqual(operations.items.properties.pageCode.type, ['string', 'null']);
    assert.ok(
      tools.tools
        .find((item) => item.name === resolveLocodeToolWireName(LOCODE_MENU_COMMIT_TOOL_NAME))!
        .description?.includes('never repeat PUT'),
    );
    assert.equal(
      isLocodeExecutionFailure(LOCODE_MENU_COMMIT_TOOL_NAME, { status: 'uncertain' }),
      true,
    );
    const before = f.requests.length;
    const rejected = await client.callTool({
      name: resolveLocodeToolWireName(LOCODE_MENU_STAGE_TOOL_NAME),
      arguments: {
        operations: [{ action: 'update', moduleId: 'menu', orderInd: Number.MAX_SAFE_INTEGER + 1 }],
      },
    });
    assert.equal(rejected.isError, true);
    assert.equal(f.requests.length, before);
  } finally {
    await client.close();
    await server.close();
  }
});
