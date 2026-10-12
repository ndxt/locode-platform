import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { LocodeBackendError } from '../src/client.js';
import { MemoryStageRepository, createStageRecord } from '../src/stageRepository.js';
import type { LocodeArtifactInput } from '../src/types.js';

interface WorkspaceTestOperation {
  kind: string;
  nodeId: string;
  remoteId: string;
  node: Record<string, unknown>;
  draft: Record<string, unknown>;
  publish: boolean;
}
interface WorkspaceTestRequest {
  baseRevision: string;
  operationId: string;
  operations: WorkspaceTestOperation[];
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function fixture() {
  const repository = new MemoryStageRepository();
  let nodes: Array<Record<string, unknown>> = [];
  const drafts = new Map<string, Record<string, unknown>>();
  const modules: Record<string, unknown>[] = [
    { moduleId: 'app1_common', applicationId: 'app1', moduleName: '通用' },
  ];
  let menuFingerprint = 'menu-before';
  const requests: Array<{ path: string; method: string; body: WorkspaceTestRequest }> = [];
  const receipts = new Map<string, { fingerprint: string; revision: string }>();
  let revision = 0;
  let loseNextReceipt = false;
  let failInventory = false;
  let draftReadFailure: number | 'network' | undefined;
  let blockedList:
    | { started: ReturnType<typeof deferred<void>>; gate: ReturnType<typeof deferred<void>> }
    | undefined;
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://example.test',
    stageRepository: repository,
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, method, body });
      let data: unknown = [];
      if (path.endsWith('/app/info/app1'))
        data = { generation: '7', applicationId: 'app1', appName: 'Example' };
      else if (path.endsWith('/app/module/list/app1')) data = modules;
      else if (path.endsWith('/app/module/menu/app1')) {
        if (method === 'PUT') {
          assert.equal(body.expectedFingerprint, menuFingerprint);
          for (let index = modules.length - 1; index >= 0; index -= 1)
            if (body.deleteModuleIds.includes(modules[index]!.moduleId)) modules.splice(index, 1);
          for (const patch of body.updates)
            Object.assign(modules.find((row) => row.moduleId === patch.moduleId)!, patch);
          modules.push(...body.creates);
          menuFingerprint = 'menu-after';
        }
        data = {
          applicationId: 'app1',
          fingerprint: menuFingerprint,
          modules: modules.filter((row) => row.moduleType === 'O'),
        };
      } else if (path.endsWith('/app/module') && method === 'POST') {
        modules.push(body);
        data = body;
      } else if (path.endsWith('/snapshot'))
        data = {
          mode: 'v2',
          generation: '7',
          revision: String(revision),
          fileTree: { version: 1, applicationId: 'app1', updatedAt: '', nodes, tombstones: [] },
        };
      else if (path.endsWith('/app/document/list/app1')) {
        if (failInventory) throw new Error('inventory unavailable');
        data = [...drafts.values()]
          .filter((draft) => draft.docId)
          .map((draft) => {
            const row = { ...draft };
            delete row.docContent;
            return row;
          });
        if (blockedList) {
          const blocked = blockedList;
          blockedList = undefined;
          blocked.started.resolve();
          await blocked.gate.promise;
        }
      } else if (path.endsWith('/dde/info/draft/query')) {
        data = [...drafts.values()].filter((draft) => draft.optApiId);
      } else if (path.endsWith('/dde/info/draft/api1')) {
        if (draftReadFailure === 'network') throw new Error('draft lookup unavailable');
        if (typeof draftReadFailure === 'number') {
          return Response.json({ message: 'draft lookup failed' }, { status: draftReadFailure });
        }
        if (!drafts.has('api1'))
          return Response.json({ message: 'Native draft not found' }, { status: 404 });
        data = drafts.get('api1');
      } else if (path.endsWith('/flow/define/draft/new-flow')) {
        return Response.json({ message: 'Native draft not found' }, { status: 404 });
      } else if (path.endsWith('/contents:batch')) {
        data = {
          items: body.map((item: { remoteId: string }) => ({
            status: drafts.has(item.remoteId) ? 'ok' : 'not_found',
            draft: drafts.get(item.remoteId),
          })),
        };
      } else if (path.endsWith('/commit')) {
        const known = receipts.get(body.operationId);
        if (known) {
          assert.equal(
            JSON.stringify(body),
            known.fingerprint,
            'retry must keep the exact prepared request',
          );
          data = { status: 'committed', revision: known.revision, idempotentReplay: true };
        } else {
          assert.equal(body.baseRevision, String(revision));
          for (const operation of body.operations) {
            if (operation.kind === 'replaceManifest')
              nodes = structuredClone(operation.manifest.nodes);
            else if (operation.kind === 'delete') {
              nodes = nodes.filter((node) => node.id !== operation.nodeId);
              drafts.delete(operation.remoteId);
            } else if (operation.node) {
              nodes = [
                ...nodes.filter((node) => node.id !== operation.node.id),
                structuredClone(operation.node),
              ];
              if (operation.draft) drafts.set(operation.remoteId, structuredClone(operation.draft));
            }
          }
          receipts.set(body.operationId, {
            fingerprint: JSON.stringify(body),
            revision: String(++revision),
          });
          data = { status: 'committed', revision: String(revision) };
          if (loseNextReceipt) {
            loseNextReceipt = false;
            throw new Error('receipt lost after commit');
          }
        }
      } else if (path.includes('/operations/')) {
        const operationId = path.split('/').at(-1)!;
        const known = receipts.get(operationId);
        const original = known ? JSON.parse(known.fingerprint) : null;
        data = {
          applicationId: 'app1',
          operationId,
          status: known ? 'committed' : 'unknown',
          ...(known
            ? {
                result: {
                  status: 'committed',
                  applicationId: 'app1',
                  operationId,
                  transactionId: original.transactionId,
                  generation: original.expectedGeneration,
                  revision: known.revision,
                },
              }
            : {}),
        };
      }
      return Response.json({ code: 0, data });
    },
  });
  return {
    service,
    repository,
    requests,
    drafts,
    modules,
    writes: () =>
      requests.filter((request) => request.method === 'POST' && request.path.endsWith('/commit')),
    blockNextList() {
      blockedList = { started: deferred<void>(), gate: deferred<void>() };
      return blockedList;
    },
    loseNextReceipt() {
      loseNextReceipt = true;
    },
    failInventory() {
      failInventory = true;
    },
    failDraftRead(failure: number | 'network') {
      draftReadFailure = failure;
    },
    seedPlan(id = 'plan1') {
      nodes.push({
        id,
        type: 'file',
        fileType: 'md',
        docType: 'plan',
        remoteId: id,
        name: '开发计划',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      });
      drafts.set(id, {
        docId: id,
        applicationId: 'app1',
        docType: 'plan',
        docName: '开发计划',
        docContent: '# 开发计划\n这不是 JSON。',
      });
    },
    async prepare(
      id = 'stage1',
      input: LocodeArtifactInput = { fileType: 'md', docType: 'plan', source: '# 新计划' },
    ) {
      await repository.put(
        createStageRecord({
          id,
          kind: 'artifact',
          applicationId: 'app1',
          payload: [
            {
              input,
              fileId: 'new1',
              name: '新计划',
              operation: 'create',
              moduleId: input.moduleId,
            },
          ],
          stepIds: ['artifact:new1'],
        }),
      );
      const record = (await repository.get(id))!;
      record.preparedRequest = await (
        service as unknown as {
          prepareArtifactWorkspaceCommit(
            artifacts: unknown[],
            app: { raw: object },
            id: string,
          ): Promise<Record<string, unknown>>;
        }
      ).prepareArtifactWorkspaceCommit(record.payload as unknown[], { raw: {} }, id);
      await repository.update(record);
      return id;
    },
  };
}

test('plan documents list as Markdown and can be read by path, ID or explicit file type', async () => {
  const f = fixture();
  f.seedPlan();
  const context = await f.service.getContext();
  const plan = context.artifacts.find((item) => item.fileId === 'plan1')!;
  assert.equal(plan.fileType, 'md');
  assert.equal(plan.path, '开发计划.md');
  for (const selector of [
    { path: plan.path },
    { fileId: plan.fileId },
    { fileId: plan.fileId, fileType: 'md' as const },
  ]) {
    assert.equal((await f.service.readFile(selector)).source, '# 开发计划\n这不是 JSON。');
  }
  assert.equal((await f.service.searchFiles({ fileType: 'md' })).total, 1);
});

test('plan staging preserves explicit and existing docType while new Markdown defaults to requirement', async () => {
  const f = fixture();
  f.seedPlan();
  const stage = await f.service.stageArtifacts([
    { fileType: 'md', fileId: 'plan1', name: '开发计划', source: '# 更新' },
    { fileType: 'md', docType: 'plan', name: '第二计划', source: '# 第二计划' },
    { fileType: 'md', name: '需求', source: '# 需求' },
  ]);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  await f.service.commitStage(stage.stageId!);
  assert.deepEqual(
    f.writes()[0]!.body.operations.map((op) => op.draft.docType),
    ['plan', 'plan', 'requirement'],
  );
  assert.equal(f.drafts.get('plan1')?.docContent, '# 更新');
  assert.equal((await f.service.searchFiles({ fileType: 'md' })).total, 3);
  assert.equal(
    f.service.validateArtifacts([{ fileType: 'md', docType: 'plan', name: 'Bad', content: {} }]).ok,
    false,
  );
  assert.equal(
    f.service.validateArtifacts([
      { fileType: 'document', docType: 'workspace', name: 'Bad', content: {} },
    ]).ok,
    false,
  );
});

test('Markdown diff compares source text and reports new or changed checkpoints', async () => {
  const f = fixture();
  f.seedPlan();
  const [same, changed, empty, fresh] = await f.service.diffArtifacts({
    artifacts: [
      { fileType: 'md', fileId: 'plan1', source: '# 开发计划\n这不是 JSON。' },
      { fileType: 'md', fileId: 'plan1', source: '# 已完成阶段一' },
      { fileType: 'md', fileId: 'plan1', source: '' },
      { fileType: 'md', fileId: 'new-plan', source: '# 新计划' },
    ],
  });
  assert.equal(same?.changed, false);
  assert.equal(changed?.changed, true);
  assert.equal(empty?.changed, true);
  assert.equal(fresh?.changed, null);
  assert.equal(fresh?.baseReadback, 'unavailable');
  assert.equal(fresh?.changePage.total, null);
  assert.match(JSON.stringify(changed?.changes), /source/);
  assert.equal(f.writes().length, 0);
});

test('existing document type conflicts fail validation and staging before writes', async () => {
  const f = fixture();
  f.seedPlan();
  const input: LocodeArtifactInput = {
    fileType: 'md',
    fileId: 'plan1',
    name: 'Plan',
    docType: 'requirement',
    source: '# Updated',
  };
  for (const result of [
    await f.service.validateArtifactsWithContext([input]),
    await f.service.stageArtifacts([input]),
  ]) {
    assert.equal(result.ok, false);
    assert.ok(
      result.issues.some(
        (issue) =>
          issue.code === 'DOCUMENT_TYPE_IMMUTABLE' &&
          issue.message.includes('plan') &&
          issue.message.includes('requirement'),
      ),
    );
    assert.equal('stageId' in result, false);
  }
  assert.equal(f.writes().length, 0);
  assert.equal(f.drafts.get('plan1')?.docType, 'plan');
});

test('existing document type guard uses the workspace identity when inventory fails', async () => {
  const f = fixture();
  f.seedPlan();
  f.failInventory();
  const result = await f.service.stageArtifacts([
    { fileType: 'md', fileId: 'plan1', name: 'Plan', docType: 'requirement', source: '# Updated' },
  ]);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.code === 'DOCUMENT_TYPE_IMMUTABLE'));
  assert.equal(f.writes().length, 0);
});

test('plan rename and copy retain text and docType; file operations refresh cached paths', async () => {
  const f = fixture();
  f.seedPlan();
  await f.service.getContext();
  const rename = await f.service.stageFileOperations([
    { action: 'rename', nodeId: 'plan1', newName: '新计划' },
  ]);
  assert.equal(rename.ok, true, JSON.stringify(rename));
  await f.service.commitFileOperationStage(rename.stageId!);
  assert.equal((await f.service.searchFiles({ query: '开发计划' })).total, 0);
  assert.equal(
    (await f.service.readFile({ path: '新计划.md' })).source,
    '# 开发计划\n这不是 JSON。',
  );
  const copy = await f.service.stageFileOperations([
    { action: 'copy', nodeId: 'plan1', newName: '副本' },
  ]);
  assert.equal(copy.ok, true, JSON.stringify(copy));
  await f.service.commitFileOperationStage(copy.stageId!);
  const copied = (await f.service.searchFiles({ query: '副本' })).results[0]!;
  assert.notEqual(copied.fileId, 'plan1');
  assert.equal(copied.docType, 'plan');
  assert.equal((await f.service.readFile({ fileId: copied.fileId })).ref.raw.docType, 'plan');
  assert.equal(
    (await f.service.readFile({ path: copied.path })).source,
    '# 开发计划\n这不是 JSON。',
  );
  const folder = await f.service.stageFileOperations([{ action: 'mkdir', newName: '归档' }]);
  assert.equal(folder.ok, true, JSON.stringify(folder));
  const folderId = folder.preview[0]!.createdNodeIds![0]!;
  await f.service.commitFileOperationStage(folder.stageId!);
  const moved = await f.service.stageFileOperations([
    { action: 'move', nodeId: 'plan1', targetParentId: folderId },
  ]);
  assert.equal(moved.ok, true, JSON.stringify(moved));
  await f.service.commitFileOperationStage(moved.stageId!);
  assert.equal(
    (await f.service.searchFiles({ query: '新计划' })).results[0]?.path,
    '归档/新计划.md',
  );
});

for (const failOldRead of [false, true]) {
  test(`context ignores a ${failOldRead ? 'failed' : 'successful'} old in-flight load after commit`, async () => {
    const f = fixture();
    const stageId = await f.prepare();
    const blocked = f.blockNextList();
    const oldReads = [f.service.getContext(), f.service.getContext()];
    await blocked.started.promise;
    await f.service.commitStage(stageId);
    const freshBlocked = f.blockNextList();
    const freshReads = [f.service.getContext(), f.service.getContext()];
    await freshBlocked.started.promise;
    if (failOldRead) blocked.gate.reject(new Error('obsolete context read failed'));
    else blocked.gate.resolve();
    await new Promise((resolve) => setImmediate(resolve));
    freshReads.push(f.service.getContext());
    freshBlocked.gate.resolve();
    await Promise.all(freshReads);
    for (const context of await Promise.all(oldReads))
      assert.equal(context.artifacts[0]?.fileId, 'new1');
    assert.equal((await f.service.getContext()).artifacts[0]?.fileId, 'new1');
    assert.equal(f.requests.filter((r) => r.path.endsWith('/app/document/list/app1')).length, 2);
  });
}

test('lost receipt invalidates context and retry/replay never creates a second write operation', async () => {
  const f = fixture();
  await f.service.getContext();
  const stageId = await f.prepare();
  f.loseNextReceipt();
  await assert.rejects(f.service.commitStage(stageId), /receipt lost/);
  assert.equal((await f.service.searchFiles()).results[0]?.fileId, 'new1');
  await f.service.commitStage(stageId);
  assert.equal((await f.service.commitStage(stageId)).replayed, true);
  assert.equal(f.writes().length, 1);
  assert.equal(f.requests.filter((request) => request.path.includes('/operations/')).length, 1);
  assert.equal((await f.service.getContext()).artifacts.length, 1);
});

test('menu commits invalidate context and completed replay skips outer map binding', async () => {
  const f = fixture();
  await f.service.getContext();
  const stage = await f.service.stageMenuOperations([
    { action: 'create', moduleId: 'business', moduleName: '业务菜单' },
  ]);
  assert.equal(stage.ok, true, JSON.stringify(stage));
  await f.service.commitMenuStage(stage.stageId!);
  assert.ok((await f.service.getContext()).modules.some((item) => item.moduleId === 'business'));
  const count = f.requests.length;
  assert.equal((await f.service.commitMenuStage(stage.stageId!)).replayed, true);
  assert.equal(f.requests.length, count);
});

test('unconfirmed retired module ownership is rejected without automatic mapping or writes', async () => {
  const f = fixture();
  const api: LocodeArtifactInput = apiInput();
  for (const moduleId of ['app1_files', 'app1_flow']) {
    for (const input of [
      { ...api, moduleId },
      { ...api, content: { ...api.content, meta: { moduleId } } },
    ]) {
      const original = structuredClone(input);
      const validated = await f.service.validateArtifactsWithContext([input]);
      assert.equal(validated.ok, false, JSON.stringify(validated));
      assert.ok(validated.issues.some((issue) => issue.code === 'LOCODE_LEGACY_INTERNAL_MODULE'));
      assert.equal(
        validated.issues.some((issue) => issue.code === 'LOCODE_LEGACY_INTERNAL_MODULE_REPAIRED'),
        false,
      );
      const stage = await f.service.stageArtifacts([input]);
      assert.equal(stage.ok, false, JSON.stringify(stage));
      assert.equal(stage.stageId, undefined);
      assert.deepEqual(input, original);
    }
  }
  assert.equal(f.writes().length, 0);
  const selected = {
    ...api,
    moduleId: 'business_files',
    content: { ...api.content, meta: { moduleId: 'app1_files' } },
  };
  assert.equal(
    f.service
      .validateArtifacts([selected])
      .issues.some((issue) => issue.code === 'LOCODE_LEGACY_INTERNAL_MODULE'),
    false,
  );
  const foreign = await f.service.stageArtifacts([{ ...api, moduleId: 'other_files' }]);
  assert.equal(foreign.artifacts[0]?.moduleId, 'other_files');
  assert.equal(
    foreign.issues.some((issue) => issue.code === 'LOCODE_LEGACY_INTERNAL_MODULE_REPAIRED'),
    false,
  );
  await assert.rejects(
    f.prepare('unreviewed-stage', { ...api, moduleId: 'app1_files' }),
    /LOCODE_LEGACY_INTERNAL_MODULE/,
  );
  assert.equal((await f.repository.get('unreviewed-stage'))?.preparedRequest, undefined);
  assert.equal(f.writes().length, 0);
});

test('only a verified native common module can supply current API repair ownership', async () => {
  for (const moduleId of ['app1_files', 'app1_flow']) {
    for (const inherited of [false, true]) {
      const f = fixture();
      Object.assign(f.modules[0]!, { moduleId: 'native-common-id', moduleType: 'C' });
      if (inherited)
        f.drafts.set('api1', { optApiId: 'api1', optName: 'API', applicationId: 'app1', moduleId });
      else f.drafts.delete('api1');
      const input = inherited ? apiInput() : { ...apiInput(), moduleId };
      const original = structuredClone(input);
      const validated = await f.service.validateArtifactsWithContext([input]);
      assert.equal(validated.ok, true, JSON.stringify(validated));
      assert.equal(
        validated.issues.find((issue) => issue.code === 'LOCODE_LEGACY_INTERNAL_MODULE_REPAIRED')
          ?.severity,
        'warning',
        JSON.stringify({ moduleId, inherited, validated }),
      );
      const stage = await f.service.stageArtifacts([input]);
      assert.equal(stage.ok, true, JSON.stringify(stage));
      assert.equal(stage.artifacts[0]?.moduleId, 'native-common-id');
      assert.equal(stage.artifacts[0]?.fileId, 'api1');
      assert.deepEqual(input, original);
      assert.equal(f.writes().length, 0);
    }
  }
});

function apiInput(): LocodeArtifactInput {
  return {
    fileType: 'api',
    fileId: 'api1',
    content: {
      id: 'api1',
      name: 'API',
      type: 'api-gateway',
      meta: { taskType: 'G', routeUrl: '/test/list' },
      nodes: [
        {
          id: 'start',
          kind: 'start',
          label: '开始',
          position: { x: 0, y: 0 },
          config: { httpMethod: 'GET', path: '/test/list' },
        },
        {
          id: 'end',
          kind: 'end',
          label: '结束',
          position: { x: 240, y: 0 },
          config: { resultType: 'data', returnData: { __type__: 'variable', value: 'start' } },
        },
      ],
      edges: [
        {
          id: 'edge1',
          source: 'start',
          sourceHandle: 'request',
          target: 'end',
          targetHandle: 'result',
        },
      ],
    },
  };
}

test('plan update keeps docType when inventory discovery fails', async () => {
  const f = fixture();
  f.seedPlan();
  f.failInventory();
  const stage = await f.service.stageArtifacts([
    { fileType: 'md', fileId: 'plan1', name: '开发计划', source: '# 保存计划' },
  ]);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  await f.service.commitStage(stage.stageId!);
  assert.equal(f.writes()[0]!.body.operations[0].node.docType, 'plan');
  assert.equal(f.writes()[0]!.body.operations[0].draft.docType, 'plan');
});

test('unconfirmed inherited retired ownership requires explicit current business ownership', async () => {
  const f = fixture();
  f.modules.push({ moduleId: 'business', applicationId: 'app1', moduleName: '业务' });
  f.drafts.set('api1', {
    optApiId: 'api1',
    optName: 'API',
    applicationId: 'app1',
    moduleId: 'app1_files',
  });
  const input = apiInput();
  const original = structuredClone(input);
  const inherited = await f.service.validateArtifactsWithContext([input]);
  assert.equal(inherited.ok, false, JSON.stringify(inherited));
  assert.ok(
    inherited.issues.some(
      (issue) =>
        issue.code === 'ARTIFACT_COMMON_MODULE_MISSING' &&
        issue.target === 'moduleId' &&
        issue.severity === 'error',
    ),
    JSON.stringify(inherited),
  );
  const rejected = await f.service.stageArtifacts([input]);
  assert.equal(rejected.ok, false, JSON.stringify(rejected));
  assert.equal(rejected.stageId, undefined);
  assert.deepEqual(input, original);
  const selected = { ...input, moduleId: 'business' };
  const selectedOriginal = structuredClone(selected);
  const explicit = await f.service.validateArtifactsWithContext([selected]);
  assert.equal(explicit.ok, true, JSON.stringify(explicit));
  assert.equal(
    explicit.issues.some((issue) => issue.code === 'LOCODE_LEGACY_INTERNAL_MODULE'),
    false,
  );
  const stage = await f.service.stageArtifacts([selected]);
  assert.equal(stage.ok, true, JSON.stringify(stage));
  assert.equal(stage.artifacts[0]?.moduleId, 'business');
  assert.equal(stage.artifacts[0]?.fileId, 'api1');
  assert.deepEqual(selected, selectedOriginal);
  assert.equal(f.drafts.get('api1')?.moduleId, 'app1_files');
  assert.equal(f.writes().length, 0);
});

test('legacy repair prefers current remote business ownership and retains artifact content and identity', async () => {
  const f = fixture();
  f.modules.push({ moduleId: 'business', applicationId: 'app1', moduleName: '业务' });
  f.drafts.set('api1', {
    optApiId: 'api1',
    optName: 'API',
    applicationId: 'app1',
    moduleId: 'business',
  });
  const input = { ...apiInput(), moduleId: 'app1_files' };
  const original = structuredClone(input);
  const stage = await f.service.stageArtifacts([input]);
  assert.equal(stage.ok, true, JSON.stringify(stage));
  assert.equal(stage.artifacts[0]?.moduleId, 'business');
  assert.equal(stage.artifacts[0]?.fileId, 'api1');
  assert.deepEqual(input, original);
  const record = await f.repository.get(stage.stageId!);
  const operation = (record!.preparedRequest!.operations as WorkspaceTestOperation[]).at(-1);
  assert.equal(operation.draft.moduleId, 'business');
  assert.equal(operation.remoteId, 'api1');
  assert.equal(f.writes().length, 0);
});

test('legacy repair refuses missing or foreign common modules and unreadable remote ownership', async () => {
  for (const foreign of [false, true]) {
    const f = fixture();
    f.modules.splice(0);
    if (foreign)
      f.modules.push({ moduleId: 'app1_common', applicationId: 'other', moduleName: '外部' });
    const stage = await f.service.stageArtifacts([{ ...apiInput(), moduleId: 'app1_files' }]);
    assert.equal(stage.ok, false);
    assert.equal(stage.stageId, undefined);
    assert.ok(stage.issues.some((issue) => issue.code === 'ARTIFACT_COMMON_MODULE_MISSING'));
    assert.equal(f.writes().length, 0);
  }
  const f = fixture();
  f.failDraftRead(403);
  await assert.rejects(
    f.service.stageArtifacts([{ ...apiInput(), moduleId: 'app1_files' }]),
    /draft lookup failed/,
  );
  assert.equal(f.writes().length, 0);
});

test('legacy compatibility does not give a new flow an implicit business module', async () => {
  const f = fixture();
  const content = {
    id: 'new-flow',
    name: 'Flow',
    type: 'workflow-flow',
    attrs: { flowName: 'Flow' },
    nodes: [
      { id: 'start', type: 'start', x: 0, y: 0, properties: { nodeName: '开始' } },
      { id: 'end', type: 'end', x: 100, y: 0, properties: { nodeName: '结束' } },
    ],
    edges: [
      { id: 'edge', startNodeId: 'start', endNodeId: 'end', type: 'customLine', properties: {} },
    ],
  };
  for (const moduleId of [undefined, 'app1_flow']) {
    const stage = await f.service.stageArtifacts([
      { fileType: 'flow', content, ...(moduleId ? { moduleId } : {}) },
    ]);
    assert.equal(stage.ok, false, JSON.stringify(stage));
    assert.equal(stage.stageId, undefined);
  }
  assert.equal(f.writes().length, 0);
});

test('legacy repair rereads ownership instead of adopting stale cached inventory', async () => {
  const f = fixture();
  f.modules.push({ moduleId: 'business', applicationId: 'app1', moduleName: '业务' });
  f.drafts.set('api1', {
    optApiId: 'api1',
    optName: 'API',
    applicationId: 'app1',
    moduleId: 'app1_files',
  });
  await f.service.getContext();
  f.drafts.set('api1', {
    optApiId: 'api1',
    optName: 'API',
    applicationId: 'app1',
    moduleId: 'business',
  });
  const stage = await f.service.stageArtifacts([apiInput()]);
  assert.equal(stage.ok, true, JSON.stringify(stage));
  assert.equal(stage.artifacts[0]?.moduleId, 'business');
});

test('context validation allows a new draft ID only when fallback lookup explicitly returns 404', async () => {
  const f = fixture();
  f.failInventory();
  f.failDraftRead(404);
  const validation = await f.service.validateArtifactsWithContext([apiInput()]);
  assert.equal(validation.ok, true, JSON.stringify(validation.issues));
  const stage = await f.service.stageArtifacts([apiInput()]);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  assert.ok(stage.stageId);
  assert.equal(f.writes().length, 0);
});

for (const failure of [403, 'network'] as const) {
  test(`context validation preserves fallback draft lookup ${failure} failures`, async () => {
    const f = fixture();
    f.failInventory();
    f.failDraftRead(failure);
    await assert.rejects(f.service.validateArtifactsWithContext([apiInput()]), (error: unknown) =>
      failure === 403
        ? error instanceof LocodeBackendError && error.httpStatus === 403
        : error instanceof Error && error.message === 'draft lookup unavailable',
    );
    assert.equal(f.writes().length, 0);
  });
}
