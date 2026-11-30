import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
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
      } else if (path.endsWith('/page/info/draft/query')) {
        data = [...drafts.values()].filter((draft) => draft.pageId);
      } else if (path.endsWith('/dde/info/draft/api1')) {
        if (!drafts.has('api1'))
          return Response.json({ message: 'Native draft not found' }, { status: 404 });
        data = drafts.get('api1');
      } else if (path.endsWith('/flow/define/draft/new-flow')) {
        return Response.json({ message: 'Native draft not found' }, { status: 404 });
      } else if (path.endsWith('/contents:batch')) {
        assert.ok(Array.isArray(body));
        data = {
          items: body.map((item: { remoteId: string; docType: string }) => {
            assert.equal('fileType' in item, false, 'Workspace reads use semantic docType only.');
            assert.equal(typeof item.docType, 'string');
            const exists = nodes.some(
              (node) =>
                node.type === 'file' &&
                node.remoteId === item.remoteId &&
                node.docType === item.docType,
            );
            const draft = exists ? drafts.get(item.remoteId) : undefined;
            return { status: draft ? 'ok' : 'not_found', ...(draft ? { draft } : {}) };
          }),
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
    seedDocument(docType: 'plan' | 'requirement' | 'tableDesign', id: string = docType) {
      const docContent =
        docType === 'tableDesign'
          ? JSON.stringify({ version: 2, tables: [] })
          : `# ${docType}\nOriginal ${docType} source.\n`;
      nodes.push({
        id: `node-${id}`,
        type: 'file',
        docType,
        remoteId: id,
        name: id,
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      });
      const draft = { docId: id, applicationId: 'app1', docType, docName: id, docContent };
      drafts.set(id, draft);
      return draft;
    },
    seedFile(docType: 'page' | 'api', id: string) {
      nodes.push({
        id: `node-${id}`,
        type: 'file',
        docType,
        remoteId: id,
        name: id,
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      });
      drafts.set(id, {
        [docType === 'page' ? 'pageId' : 'optApiId']: id,
        applicationId: 'app1',
        [docType === 'page' ? 'pageName' : 'optName']: id,
      });
    },
    seedPlan(id = 'plan1') {
      nodes.push({
        id,
        type: 'file',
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
      input: LocodeArtifactInput = { docType: 'plan', source: '# 新计划' },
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

test('plan documents list as Markdown and can be read by path, ID or explicit docType', async () => {
  const f = fixture();
  f.seedPlan();
  const context = await f.service.getContext();
  const plan = context.artifacts.find((item) => item.fileId === 'plan1')!;
  assert.equal(plan.docType, 'plan');
  assert.equal(plan.path, '开发计划.md');
  for (const selector of [
    { path: plan.path },
    { fileId: plan.fileId },
    { fileId: plan.fileId, docType: 'plan' as const },
  ]) {
    assert.equal((await f.service.readFile(selector)).source, '# 开发计划\n这不是 JSON。');
  }
  assert.equal((await f.service.searchFiles({ docType: 'plan' })).total, 1);
});

for (const docType of ['plan', 'requirement', 'tableDesign'] as const) {
  test(`${docType} reads preserve the native document type and complete body by ID and path`, async () => {
    const f = fixture();
    const draft = f.seedDocument(docType);
    const found = (await f.service.searchFiles({ docType })).results[0]!;
    assert.equal(found.docType, docType);
    for (const selector of [
      { fileId: draft.docId },
      { fileId: draft.docId, docType },
      { path: found.path },
    ]) {
      const read = await f.service.readFile(selector);
      assert.equal(read.ref.fileId, draft.docId);
      assert.equal(read.ref.docType, docType);
      assert.equal(read.ref.raw.applicationId, 'app1');
      if (docType === 'tableDesign') assert.deepEqual(read.content, JSON.parse(draft.docContent));
      else assert.equal(read.source, draft.docContent);
    }
    const batches = f.requests.filter((request) => request.path.endsWith('/contents:batch'));
    assert.equal(batches.length, 3);
    for (const batch of batches) assert.deepEqual(batch.body, [{ remoteId: draft.docId, docType }]);
    assert.equal(f.writes().length, 0);
  });
}

test('a native ER node remains discoverable in every page of a mixed workspace catalog', async () => {
  const f = fixture();
  for (const docType of ['plan', 'requirement', 'tableDesign'] as const) f.seedDocument(docType);
  f.seedFile('page', 'page1');
  f.seedFile('api', 'api1');
  const treeIds: string[] = [];
  let offset: number | null = 0;
  let revision: string | undefined;
  while (offset !== null) {
    const page = await f.service.listFileTree({ offset, limit: 2, expectedRevision: revision });
    assert.equal(page.nodePage.total, 5);
    revision ??= page.workspaceSync.revision;
    assert.equal(page.workspaceSync.revision, revision);
    treeIds.push(...page.nodes.map((node) => node.remoteId!));
    offset = page.nodePage.nextOffset;
  }
  const searchIds: string[] = [];
  offset = 0;
  while (offset !== null) {
    const page = await f.service.searchFiles({ offset, limit: 2 });
    assert.equal(page.total, 5);
    searchIds.push(...page.results.map((file) => file.fileId));
    offset = page.nextOffset;
  }
  const expected = ['api1', 'page1', 'plan', 'requirement', 'tableDesign'];
  assert.deepEqual(treeIds.sort(), expected);
  assert.deepEqual(searchIds.sort(), expected);
  assert.equal(f.writes().length, 0);
});

test('document selectors reject a mismatched type or missing native ID without a write', async () => {
  const f = fixture();
  f.seedDocument('plan');
  await assert.rejects(
    f.service.readFile({ fileId: 'plan', docType: 'requirement' }),
    /type does not match/,
  );
  assert.equal(
    f.requests.some((request) => request.path.endsWith('/contents:batch')),
    false,
  );
  await assert.rejects(
    f.service.readFile({ fileId: 'missing', docType: 'plan' }),
    /Document not found/,
  );
  assert.equal(f.writes().length, 0);
});

for (const [field, value] of [
  ['docId', 'another-document'],
  ['applicationId', 'another-application'],
  ['docType', 'requirement'],
] as const) {
  test(`document read rejects a returned ${field} mismatch without recreating the artifact`, async () => {
    const f = fixture();
    const draft = f.seedDocument('plan');
    f.drafts.set('plan', { ...draft, [field]: value });
    await assert.rejects(
      f.service.readFile({ fileId: 'plan', docType: 'plan' }),
      /identity, application scope or type differs/,
    );
    assert.equal(f.writes().length, 0);
    assert.equal(f.drafts.size, 1);
  });
}

test('plan and requirement staging preserve their explicit document types', async () => {
  const f = fixture();
  f.seedPlan();
  const stage = await f.service.stageArtifacts([
    { docType: 'plan', fileId: 'plan1', name: '开发计划', source: '# 更新' },
    { docType: 'plan', name: '第二计划', source: '# 第二计划' },
    { docType: 'requirement', name: '需求', source: '# 需求' },
  ]);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  await f.service.commitStage(stage.stageId!);
  assert.deepEqual(
    f.writes()[0]!.body.operations.map((op) => op.draft.docType),
    ['plan', 'plan', 'requirement'],
  );
  assert.equal(f.drafts.get('plan1')?.docContent, '# 更新');
  assert.equal((await f.service.searchFiles({ docType: 'plan' })).total, 2);
  assert.equal(
    f.service.validateArtifacts([{ docType: 'plan', name: 'Bad', content: {} }]).ok,
    false,
  );
  assert.equal(
    f.service.validateArtifacts([{ docType: 'workspace', name: 'Bad', content: {} }]).ok,
    false,
  );
});

test('Markdown diff compares source text and reports new or changed checkpoints', async () => {
  const f = fixture();
  f.seedPlan();
  const [same, changed, empty, fresh] = await f.service.diffArtifacts({
    artifacts: [
      { docType: 'plan', fileId: 'plan1', source: '# 开发计划\n这不是 JSON。' },
      { docType: 'plan', fileId: 'plan1', source: '# 已完成阶段一' },
      { docType: 'plan', fileId: 'plan1', source: '' },
      { docType: 'requirement', fileId: 'new-plan', source: '# 新计划' },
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
    { fileId: 'plan1', name: 'Plan', docType: 'requirement', source: '# Updated' },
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

test('plan update keeps docType when inventory discovery fails', async () => {
  const f = fixture();
  f.seedPlan();
  f.failInventory();
  const stage = await f.service.stageArtifacts([
    { docType: 'plan', fileId: 'plan1', name: '开发计划', source: '# 保存计划' },
  ]);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  await f.service.commitStage(stage.stageId!);
  assert.equal(f.writes()[0]!.body.operations[0].node.docType, 'plan');
  assert.equal(f.writes()[0]!.body.operations[0].draft.docType, 'plan');
});
