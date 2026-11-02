import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createToolSearchTool } from '../../core/src/tools/toolSearch.js';
import type { ToolExecutionContext } from '../../core/src/tools/types.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { FileStageRepository } from '../src/fileStageRepository.js';
import { MemoryStageRepository, type StageRepository } from '../src/stageRepository.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import {
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_DB_STAGE_DESIGN_DOCUMENT_TOOL_NAME,
  LOCODE_ARTIFACT_TOOLS,
} from '../src/toolDefinitions.js';
import { locodeToolSearchTerms } from '../src/locodeToolSearchTerms.js';

const input = {
  name: 'Reviewed ER',
  moduleId: 'module',
  path: 'design/Reviewed ER.db.json',
  expectedNoDesignDocuments: true as const,
};
function fixture(repository: StageRepository = new MemoryStageRepository()) {
  const requests: Array<{ path: string; body: any; token: string }> = [];
  const state = {
    revision: 0,
    generation: '7',
    loseResponse: false,
    receiptUnknown: false,
    failReadback: false,
    denied: false,
    topUnit: 'tenant',
  };
  let nodes: any[] = [];
  const documents = new Map<string, any>();
  const receipts = new Map<string, any>();
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify({ code: status === 200 ? 0 : status, data }), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  const fetchImpl: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const token = new Headers(init?.headers).get('x-auth-token') ?? '';
    requests.push({ path, body, token });
    if (token === 'expired') return json({ message: 'unauthenticated' }, 401);
    if (path.endsWith('/sys/auth/currentUser'))
      return json({ userCode: token === 'other-owner' ? 'other' : 'author' });
    if (path.includes('/app/info/'))
      return json({
        applicationId: path.split('/').at(-1),
        topUnit: state.topUnit,
        generation: state.generation,
      });
    if (path.endsWith('/app/module/module'))
      return json({ moduleId: 'module', applicationId: 'app' });
    if (path.endsWith('/app/module/list/app'))
      return json([{ moduleId: 'module', applicationId: 'app' }]);
    if (path.endsWith('/app/document/list/app'))
      return json([...documents.values()].map(({ docContent, ...doc }) => doc));
    if (path.endsWith('/app/document/validate-table-design/app'))
      return state.denied
        ? json({ message: 'forbidden' }, 403)
        : json({
            ok: true,
            persisted: false,
            applicationId: 'app',
            docType: 'tableDesign',
            operation: 'create',
            docId: body.docId,
            reviewedDrafts: [],
          });
    if (path.endsWith('/app/workspace/app/snapshot'))
      return json({
        mode: 'v2',
        generation: state.generation,
        revision: String(state.revision),
        fileTree: { version: 1, applicationId: 'app', nodes, tombstones: [] },
      });
    if (path.endsWith('/app/workspace/app/contents:batch')) {
      if (state.failReadback) throw new Error('native readback unavailable');
      return json({
        items: body.map((item: any) => ({
          status: documents.has(item.remoteId) ? 'ok' : 'missing',
          draft: documents.get(item.remoteId),
        })),
      });
    }
    if (path.endsWith('/app/workspace/app/commit')) {
      if (state.denied) return json({ status: 'rejected', message: 'forbidden' }, 403);
      if (
        body.expectedGeneration !== state.generation ||
        body.baseRevision !== String(state.revision) ||
        documents.size
      )
        return json({ status: 'conflict', code: 'WORKSPACE_DESIGN_DISCOVERY_STALE' }, 409);
      assert.equal(body.expectedNoDesignDocuments, true);
      for (const operation of body.operations) {
        nodes.push(operation.node);
        if (operation.kind === 'upsert')
          documents.set(operation.remoteId, structuredClone(operation.draft));
      }
      const receipt = {
        status: 'committed',
        revision: String(++state.revision),
        applicationId: 'app',
        operationId: body.operationId,
        transactionId: body.transactionId,
        generation: state.generation,
      };
      receipts.set(body.operationId, receipt);
      if (state.loseResponse) throw new Error('original commit acknowledgement lost');
      return json(receipt);
    }
    if (path.includes('/app/workspace/app/operations/')) {
      const operationId = path.split('/').at(-1)!;
      return json({
        applicationId: 'app',
        operationId,
        status: state.receiptUnknown ? 'unknown' : 'committed',
        result: state.receiptUnknown ? undefined : receipts.get(operationId),
      });
    }
    return json([]);
  };
  const service = (token = 'token-one', repositoryOverride = repository, applicationId = 'app') =>
    new LocodeArtifactService({
      applicationId,
      auth: { kind: 'session', token },
      baseUrl: 'https://example.invalid',
      apiPrefix: '/apis/locode',
      fetchImpl,
      stageRepository: repositoryOverride,
    });
  return {
    service,
    repository,
    state,
    requests,
    documents,
    removeDocuments() {
      documents.clear();
      nodes = [];
      state.revision++;
    },
  };
}

test('new exact public capability has prepare/write effects and searchable ER terms', () => {
  const tool = createLocodeArtifactRuntimeTools({} as never).find(
    (tool) => tool.name === LOCODE_DB_STAGE_DESIGN_DOCUMENT_TOOL_NAME,
  )!;
  assert.equal(tool.effects?.external, 'write');
  assert.ok(
    LOCODE_ARTIFACT_TOOLS.some((tool) => tool.name === LOCODE_DB_STAGE_DESIGN_DOCUMENT_TOOL_NAME),
  );
  assert.ok(locodeToolSearchTerms(tool.name).includes('创建ER文档'));
});

for (const query of ['更新已有表设计文档', '更新ER', '更新已有表结构文件', '创建ER文档']) {
  test(`ER discovery distinguishes an existing document update from first creation: ${query}`, async () => {
    const tools = createLocodeArtifactRuntimeTools({} as never);
    const activated: string[] = [];
    const search = createToolSearchTool({
      tools: () => tools,
      isActive: () => false,
      activate: (names) => activated.push(...names),
      maxActivatedTools: 1,
    });
    await search.execute({ query }, {} as ToolExecutionContext).next();
    assert.deepEqual(activated, [
      query === '创建ER文档'
        ? LOCODE_DB_STAGE_DESIGN_DOCUMENT_TOOL_NAME
        : LOCODE_ARTIFACT_STAGE_TOOL_NAME,
    ]);
  });
}

test('stages empty V2 without database discovery, table mutation or native document write; commit reads exact identity', async () => {
  const f = fixture();
  const stage = await f.service().stageDesignDocument(input);
  assert.equal(stage.ok, true);
  assert.match(stage.stageId!, /^locode-design-stage-/);
  assert.ok(stage.artifacts[0]!.fileId.length > 0 && stage.artifacts[0]!.fileId.length <= 32);
  assert.equal(f.documents.size, 0);
  const retained = await f.repository.get(stage.stageId!);
  assert.equal(retained?.preparedRequest?.expectedNoDesignDocuments, true);
  const ops = retained?.preparedRequest?.operations as any[];
  const doc = ops.find((operation) => operation.kind === 'upsert').draft;
  assert.deepEqual(JSON.parse(doc.docContent).resources, []);
  assert.deepEqual(JSON.parse(doc.docContent).tables, []);
  assert.equal(doc.moduleId, input.moduleId);
  assert.equal(doc.docId, stage.artifacts[0]!.fileId);
  const result = await f.service().commitStage(stage.stageId!);
  assert.equal(result.status, 'completed');
  assert.equal(result.committed[0]!.fileId, doc.docId);
  assert.equal(f.documents.size, 1);
  assert.ok(f.requests.some((request) => request.path.endsWith('/contents:batch')));
  assert.ok(!f.requests.some((request) => /resource\/|table\/|ddl|publish/i.test(request.path)));
  await assert.rejects(f.service().stageDesignDocument(input), /DESIGN_DOCUMENT_EXISTS/);
});

test('native documents outside workspace discovery block staging without creating a stage', async () => {
  const f = fixture();
  f.documents.set('orphan', { docId: 'orphan', applicationId: 'app', docType: 'tableDesign' });
  await assert.rejects(f.service().stageDesignDocument(input), /DESIGN_DOCUMENT_EXISTS/);
  assert.equal(f.requests.filter((request) => request.path.endsWith('/commit')).length, 0);
});

test('same owner across token refresh reuses original pending/unknown stage; changed intent never replaces it', async () => {
  const f = fixture();
  f.state.loseResponse = true;
  const stage = await f.service().stageDesignDocument(input);
  assert.deepEqual(await f.service('token-two').stageDesignDocument(input), stage);
  await assert.rejects(
    f.service().stageDesignDocument({ ...input, name: 'Changed' }),
    /CREATION_PENDING/,
  );
  await assert.rejects(f.service().commitStage(stage.stageId!), /UNCERTAIN|尚未确认/i);
  assert.deepEqual(await f.service('token-two').stageDesignDocument(input), stage);
  f.state.receiptUnknown = true;
  await assert.rejects(f.service('token-two').commitStage(stage.stageId!), /UNCERTAIN|尚未确认/i);
  assert.equal(f.requests.filter((request) => request.path.endsWith('/commit')).length, 1);
  f.state.receiptUnknown = false;
  assert.equal((await f.service('token-two').commitStage(stage.stageId!)).status, 'completed');
  assert.equal(f.requests.filter((request) => request.path.endsWith('/commit')).length, 1);
});

test('failed native readback retains original dispatched stage and reads receipt instead of replaying', async () => {
  const f = fixture();
  const stage = await f.service().stageDesignDocument(input);
  f.state.failReadback = true;
  await assert.rejects(f.service().commitStage(stage.stageId!), /UNCERTAIN|尚未确认/i);
  assert.equal((await f.repository.get(stage.stageId!))?.workspaceCommitPending, true);
  f.state.failReadback = false;
  assert.equal((await f.service().commitStage(stage.stageId!)).status, 'completed');
  assert.equal(f.requests.filter((request) => request.path.endsWith('/commit')).length, 1);
});

test('completed document may be deleted then newly reviewed with a fresh stage while original receipt remains', async () => {
  const f = fixture();
  const original = await f.service().stageDesignDocument(input);
  await f.service().commitStage(original.stageId!);
  f.removeDocuments();
  const next = await f.service().stageDesignDocument({ ...input, name: 'New reviewed ER' });
  assert.notEqual(next.stageId, original.stageId);
  assert.notEqual(next.artifacts[0]!.fileId, original.artifacts[0]!.fileId);
  assert.equal((await f.repository.get(original.stageId!))?.state, 'completed');
  await f.service().commitStage(next.stageId!);
  assert.equal(f.documents.size, 1);
});

test('different native owners, tenants and applications cannot restore another owners stage; invalid auth fails closed', async () => {
  const f = fixture();
  const stage = await f.service().stageDesignDocument(input);
  await assert.rejects(f.service('other-owner').commitStage(stage.stageId!), /Unknown or expired/);
  const otherStage = await f.service('other-owner').stageDesignDocument(input);
  assert.notEqual(otherStage.stageId, stage.stageId);
  f.state.topUnit = 'another-tenant';
  await assert.rejects(f.service().commitStage(stage.stageId!), /Unknown or expired/);
  await assert.rejects(
    f.service('token-one', f.repository, 'other-app').commitStage(stage.stageId!),
    /Unknown or expired/,
  );
  await assert.rejects(f.service('expired').stageDesignDocument(input));
  assert.equal(f.documents.size, 0);
});

test('new generation cannot turn an original unknown commit into verified success', async () => {
  const f = fixture();
  f.state.loseResponse = true;
  const stage = await f.service().stageDesignDocument(input);
  await assert.rejects(f.service().commitStage(stage.stageId!));
  f.state.generation = '8';
  await assert.rejects(f.service().commitStage(stage.stageId!), /GENERATION|UNCERTAIN|尚未确认/i);
  assert.equal(f.requests.filter((request) => request.path.endsWith('/commit')).length, 1);
  assert.equal((await f.repository.get(stage.stageId!))?.workspaceCommitPending, true);
});

test('current native commit permissions are required after same-owner token refresh', async () => {
  const f = fixture();
  const stage = await f.service().stageDesignDocument(input);
  f.state.denied = true;
  await assert.rejects(
    f.service('token-two').commitStage(stage.stageId!),
    /REJECTED|forbidden|403/,
  );
  assert.equal(f.documents.size, 0);
});

test('durable repository reconstruction and concurrent instances retain same create slot beyond ordinary expiry', async () => {
  const root = await mkdtemp(join(tmpdir(), 'locode-first-design-'));
  try {
    const f = fixture(new FileStageRepository(root));
    const [left, right] = await Promise.all([
      f.service().stageDesignDocument(input),
      f.service('token-two', new FileStageRepository(root)).stageDesignDocument(input),
    ]);
    assert.equal(left.stageId, right.stageId);
    await f.repository.cleanup(Date.now() + 10 * 24 * 60 * 60 * 1000);
    assert.deepEqual(
      await f.service('token-two', new FileStageRepository(root)).stageDesignDocument(input),
      left,
    );
    await assert.rejects(
      f
        .service('token-two', new FileStageRepository(root))
        .stageDesignDocument({ ...input, name: 'Different' }),
      /CREATION_PENDING/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

async function finish(
  tool: ReturnType<typeof createLocodeArtifactRuntimeTools>[number],
  input: unknown,
  extra: object = {},
  behavior = 'allow',
) {
  const iterator = tool.execute(input, {
    toolUseId: 'test',
    services: {
      sessionId: 'root',
      abortSignal: new AbortController().signal,
      currentDirectory: '',
      appState: { get: () => ({}) },
      permissionChannel: {
        async *request() {
          return { behavior };
        },
      },
    },
    ...extra,
  } as never);
  let step = await iterator.next();
  while (!step.done) step = await iterator.next();
  return step.value;
}

test('root-only design staging remains enforced without a Skill-read gate', async () => {
  const f = fixture();
  const tools = createLocodeArtifactRuntimeTools(f.service());
  const tool = tools.find((tool) => tool.name === LOCODE_DB_STAGE_DESIGN_DOCUMENT_TOOL_NAME)!;
  const child = await finish(tool, input, { agentId: 'child' });
  assert.equal(child.isError, true);
  assert.equal(f.requests.length, 0);
  const staged = await executeLocodeArtifactTool(f.service(), tool.name, input);
  assert.equal((staged as any).ok, true);
  assert.equal(
    f.requests.some((request) => request.path.endsWith('/commit')),
    false,
  );
});

test('permission denial preserves original stage and sends no native commit', async () => {
  const f = fixture();
  const stage = await f.service().stageDesignDocument(input);
  const tool = createLocodeArtifactRuntimeTools(f.service()).find(
    (tool) => tool.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  )!;
  const result = await finish(tool, { stageId: stage.stageId }, {}, 'deny');
  assert.equal(result.isError, true);
  assert.equal(f.requests.filter((request) => request.path.endsWith('/commit')).length, 0);
  assert.equal((await f.repository.get(stage.stageId!))?.state, 'pending');
});

test('post-permission host validation occurs before dispatch and child cannot commit a first-design stage', async () => {
  const f = fixture();
  const stage = await f.service().stageDesignDocument(input);
  let checks = 0;
  const order: string[] = [];
  const tool = createLocodeArtifactRuntimeTools(f.service(), {
    beforeConfirmedWrite: async () => {
      checks++;
      order.push('selection-check');
      throw new Error('Selected design changed while permission was pending');
    },
  }).find((tool) => tool.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME)!;
  const child = await finish(tool, { stageId: stage.stageId }, { agentId: 'child' });
  assert.equal(child.isError, true);
  assert.equal(checks, 0);
  const denied = await finish(tool, { stageId: stage.stageId }, {}, 'deny');
  assert.equal(denied.isError, true);
  assert.equal(checks, 0);
  const result = await finish(
    tool,
    { stageId: stage.stageId },
    {
      acquireWorkspaceWriter: async () => {
        order.push('writer-acquired');
        return () => {
          order.push('writer-released');
        };
      },
    },
  );
  assert.equal(result.isError, true);
  assert.equal(checks, 1);
  assert.deepEqual(order, ['writer-acquired', 'selection-check', 'writer-released']);
  assert.equal(f.requests.filter((request) => request.path.endsWith('/commit')).length, 0);
  assert.equal((await f.repository.get(stage.stageId!))?.workspaceCommitPending, undefined);
  assert.deepEqual(await f.service().readStagedDatabaseTargets(stage.stageId!), {
    stageId: stage.stageId,
    docIds: [stage.artifacts[0]!.fileId],
    resourceIds: [],
    firstDesign: true,
    receiptOnly: false,
  });
});

test('a definite native rejection permits fresh reviewed intent without replacing the old stage or losing its failure', async () => {
  const f = fixture();
  const original = await f.service().stageDesignDocument(input);
  f.state.denied = true;
  await assert.rejects(f.service().commitStage(original.stageId!));
  const rejected = await f.repository.get(original.stageId!);
  assert.equal(rejected?.workspaceCommitPending, undefined);
  assert.equal(rejected?.state, 'failed');
  f.state.denied = false;
  const next = await f.service().stageDesignDocument({ ...input, name: 'Fresh review' });
  assert.notEqual(next.stageId, original.stageId);
  assert.deepEqual(await f.repository.get(original.stageId!), rejected);
});

test('missing original create evidence blocks reconstruction instead of silently minting another ID', async () => {
  const f = fixture();
  const stage = await f.service().stageDesignDocument(input);
  await f.repository.delete(stage.stageId!);
  await assert.rejects(f.service().stageDesignDocument(input), /Original stage is unavailable/);
  assert.equal(f.requests.filter((request) => request.path.endsWith('/commit')).length, 0);
});

test('strict discovery rejection requires native rediscovery rather than blind restaging', async () => {
  const f = fixture();
  const stage = await f.service().stageDesignDocument(input);
  f.state.revision++;
  await assert.rejects(f.service().commitStage(stage.stageId!), (error: any) => {
    assert.equal(error.diagnostic.outcome, 'rejected');
    assert.equal(error.diagnostic.recovery, 'read-diff-restage');
    assert.match(error.diagnostic.guidance, /不要重复创建/);
    return true;
  });
  assert.equal(f.documents.size, 0);
  assert.equal((await f.repository.get(stage.stageId!))?.workspaceCommitPending, undefined);
});
