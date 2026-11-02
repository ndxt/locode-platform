import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { MemoryStageRepository } from '../src/stageRepository.js';
import type { LocodeArtifactInput } from '../src/types.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { LocodeBackendError } from '../src/client.js';
import {
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
} from '../src/toolDefinitions.js';

const documentId = '0123456789abcdef0123456789abcdef';
const moduleId = 'module';
const envelope = () => ({
  type: 'database-er-module-table-design',
  format: 'unified',
  version: 2,
  resources: [{ resourceId: 'resource' }],
  tables: [
    {
      id: 'canvas',
      resourceId: 'resource',
      tableName: 'PROBE',
      sources: {
        draft: {
          id: 'shared',
          draftFingerprint: 'current',
          columns: [{ name: 'ID', type: 'string' }],
        },
      },
    },
  ],
  graph: { tables: [{ id: 'canvas', position: { x: 0, y: 0 } }] },
});

/** Native proof endpoint is mocked; exercises the real public shared service and zero-stage failures. */
function fixture(
  options: {
    existing?: boolean;
    rejectProof?: boolean;
    invalidReceipt?: boolean;
    normalizedContent?: unknown;
    sourcesUpdated?: unknown;
  } = {},
) {
  const calls: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
  const repository = new MemoryStageRepository();
  let puts = 0;
  const originalPut = repository.put.bind(repository);
  repository.put = async (record) => {
    puts++;
    await originalPut(record);
  };
  const native = {
    docId: documentId,
    applicationId: 'app',
    moduleId,
    docType: 'tableDesign',
    docName: 'Design',
    docContent: JSON.stringify(envelope()),
  };
  const nodes = options.existing
    ? [
        {
          id: 'document-node',
          type: 'file',
          remoteId: documentId,
          remoteModuleId: moduleId,
          name: 'Design',
          parentId: null,
          docType: 'tableDesign',
          nodeRevision: '2',
          contentRevision: '3',
        },
      ]
    : [];
  const response = (data: unknown) => Response.json({ code: 0, data });
  const service = new LocodeArtifactService({
    applicationId: 'app',
    projectGeneration: '7',
    baseUrl: 'https://fixture.invalid',
    stageRepository: repository,
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      const body: Record<string, unknown> = init?.body ? JSON.parse(String(init.body)) : {};
      calls.push({ path, method, body });
      if (path.endsWith('/app/document/validate-table-design/app')) {
        if (options.rejectProof)
          return Response.json({ code: 704, message: 'Native source rejected' });
        return response({
          ok: true,
          persisted: false,
          applicationId: options.invalidReceipt ? 'foreign' : 'app',
          docType: 'tableDesign',
          operation: body.operation,
          docId: body.docId ?? null,
          reviewedDrafts: [],
          ...(Object.hasOwn(options, 'normalizedContent')
            ? {
                normalizedContent: options.normalizedContent,
                sourcesUpdated: options.sourcesUpdated,
              }
            : {}),
        });
      }
      if (path.endsWith('/app/workspace/app/snapshot'))
        return response({
          mode: 'v2',
          generation: '7',
          revision: '41',
          fileTree: { version: 1, applicationId: 'app', nodes, tombstones: [] },
        });
      if (path.endsWith('/app/workspace/app/contents:batch'))
        return response({ items: [{ status: 'ok', draft: native }] });
      if (path.endsWith('/app/info/app'))
        return response({ applicationId: 'app', generation: '7' });
      if (path.endsWith('/app/module/list/app'))
        return response([
          { moduleId, applicationId: 'app', moduleName: 'Module', moduleType: 'C' },
        ]);
      if (path.endsWith('/app/module/module')) return response({ moduleId, applicationId: 'app' });
      if (path.endsWith('/app/document/list/app'))
        return response(options.existing ? [native] : []);
      if (method !== 'GET') throw new Error('Unexpected mutation in mock fixture');
      return response([]);
    },
  });
  return { service, calls, repository, puts: () => puts };
}

for (const toolName of [LOCODE_ARTIFACT_VALIDATE_TOOL_NAME, LOCODE_ARTIFACT_STAGE_TOOL_NAME]) {
  test(`${toolName} public handler preserves the real native rejection and no stage`, async () => {
    const f = fixture({ rejectProof: true });
    await assert.rejects(
      executeLocodeArtifactTool(f.service, toolName, {
        artifacts: [{ docType: 'tableDesign', moduleId, name: 'Design', content: envelope() }],
      }),
      (error: unknown) => {
        assert.ok(error instanceof LocodeBackendError);
        assert.equal(error.businessCode, 704);
        assert.equal(error.message, 'Native source rejected');
        return true;
      },
    );
    assert.equal(f.puts(), 0);
    assert.equal(
      f.calls.filter((c) => c.path.endsWith('/app/document/validate-table-design/app')).length,
      1,
    );
    assert.equal(
      f.calls.some((c) => c.path.endsWith('/commit')),
      false,
    );
  });
  test(`${toolName} public handler accepts an omitted create identity and keeps native source proof`, async () => {
    const f = fixture();
    const content = envelope();
    const result = (await executeLocodeArtifactTool(f.service, toolName, {
      artifacts: [{ docType: 'tableDesign', moduleId, name: 'Design', content }],
    })) as { ok: boolean; issues: unknown[] };
    assert.equal(result.ok, true, JSON.stringify(result.issues));
    const proofs = f.calls.filter((c) =>
      c.path.endsWith('/app/document/validate-table-design/app'),
    );
    assert.equal(proofs.length, 1);
    assert.equal(proofs[0]!.body.operation, 'create');
    assert.equal(Object.hasOwn(proofs[0]!.body, 'docId'), false);
    assert.equal(proofs[0]!.body.moduleId, moduleId);
    assert.deepEqual(proofs[0]!.body.content, content);
    assert.equal(f.puts(), toolName === LOCODE_ARTIFACT_STAGE_TOOL_NAME ? 1 : 0);
    assert.equal(
      f.calls.some((c) => c.path.endsWith('/commit')),
      false,
    );
  });
  test(`${toolName} public handler rejects an explicitly unusable identity before proof or stage`, async () => {
    for (const fileId of ['', ' ', null, 42]) {
      const f = fixture();
      await assert.rejects(
        executeLocodeArtifactTool(f.service, toolName, {
          artifacts: [
            {
              docType: 'tableDesign',
              fileId,
              moduleId,
              name: 'Design',
              content: envelope(),
            },
          ],
        }),
        /fileId must be a non-empty string/,
      );
      assert.equal(f.calls.length, 0);
      assert.equal(f.puts(), 0);
    }
  });
}

for (const mode of ['validate', 'stage'] as const) {
  const execute = (service: LocodeArtifactService, artifacts: LocodeArtifactInput[]) =>
    mode === 'validate'
      ? service.validateArtifactsWithContext(artifacts)
      : service.stageArtifacts(artifacts);
  test(`${mode} rejects table design JSON declared as a page before any I/O or stage`, async () => {
    const f = fixture();
    const result = await execute(f.service, [
      {
        docType: 'page',
        moduleId,
        name: 'Design',
        content: envelope(),
      },
    ]);
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((issue) => issue.code === 'ARTIFACT_DOCUMENT_TYPE_INVALID'));
    assert.equal(f.calls.length, 0);
    assert.equal(f.puts(), 0);
  });
  test(`${mode} rejects observed misplaced columns before proof I/O or local stage`, async () => {
    const f = fixture();
    const content = envelope();
    Object.assign(content.tables[0]!, { columns: [{ columnName: 'ID', fieldType: 'string' }] });
    Object.assign(content.graph.tables[0]!, { data: { columns: [] } });
    const result = await execute(f.service, [
      { docType: 'tableDesign', moduleId, name: 'Design', content },
    ]);
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((i) => i.code === 'TABLE_DESIGN_STRUCTURE_INVALID'));
    assert.equal(f.calls.length, 0);
    assert.equal(f.puts(), 0);
  });
  test(`${mode} does not treat a canvas/fabricated draft ID as native proof`, async () => {
    const f = fixture({ rejectProof: true });
    const content = envelope();
    content.tables[0]!.sources.draft.id = 'b03a20261013f02a5e1c000000000001';
    await assert.rejects(
      execute(f.service, [{ docType: 'tableDesign', moduleId, name: 'Design', content }]),
    );
    assert.equal(f.puts(), 0);
    assert.equal(
      f.calls.filter((c) => c.path.endsWith('/app/document/validate-table-design/app')).length,
      1,
    );
    assert.equal(
      f.calls.filter(
        (c) => c.method !== 'GET' && !c.path.endsWith('/app/document/validate-table-design/app'),
      ).length,
      0,
    );
  });
  test(`${mode} retains optional create fileId and exact source input`, async () => {
    const f = fixture();
    const content = envelope();
    const before = JSON.stringify(content);
    const result = await execute(f.service, [
      { docType: 'tableDesign', moduleId, name: 'Design', content },
    ]);
    assert.equal(result.ok, true, JSON.stringify(result.issues));
    const proof = f.calls.find((c) => c.path.endsWith('/app/document/validate-table-design/app'))!;
    assert.equal(proof.body.operation, 'create');
    assert.equal(Object.hasOwn(proof.body, 'docId'), false);
    assert.equal(proof.body.moduleId, moduleId);
    assert.deepEqual(proof.body.content, content);
    assert.equal(JSON.stringify(content), before);
    assert.equal(f.puts(), mode === 'stage' ? 1 : 0);
  });
  test(`${mode} binds actual existing native document even with a workspace node selector`, async () => {
    const f = fixture({ existing: true });
    const result = await execute(f.service, [
      { docType: 'tableDesign', fileId: 'document-node', name: 'Design', content: envelope() },
    ]);
    assert.equal(result.ok, true, JSON.stringify(result.issues));
    const proof = f.calls.find((c) => c.path.endsWith('/app/document/validate-table-design/app'))!;
    assert.equal(proof.body.operation, 'update');
    assert.equal(proof.body.docId, documentId);
    assert.equal(proof.body.moduleId, moduleId);
  });
  test(`${mode} rejects foreign proof receipt and creates no local stage`, async () => {
    const f = fixture({ invalidReceipt: true });
    await assert.rejects(
      execute(f.service, [
        { docType: 'tableDesign', moduleId, name: 'Design', content: envelope() },
      ]),
      /TABLE_DESIGN_SOURCE_INVALID/,
    );
    assert.equal(f.puts(), 0);
  });
  test(`${mode} adopts authoritative source snapshots without changing the caller or writing shared tables`, async () => {
    const content = envelope();
    const normalized = envelope();
    normalized.tables[0]!.sources.draft.draftFingerprint = 'native-new';
    normalized.tables[0]!.sources.draft.columns.push({ name: 'TITLE', type: 'string' });
    const f = fixture({ normalizedContent: normalized, sourcesUpdated: true });
    const result = await execute(f.service, [
      { docType: 'tableDesign', moduleId, name: 'Design', content },
    ]);
    assert.equal(result.ok, true);
    assert.deepEqual(result.normalizedContents, [{ artifactIndex: 0, content: normalized }]);
    assert.deepEqual(content, envelope());
    assert.deepEqual(normalized.graph, content.graph);
    if ('stageId' in result && result.stageId) {
      const record = await f.repository.get<Array<{ input: LocodeArtifactInput }>>(result.stageId);
      assert.deepEqual(record?.payload[0]?.input.content, normalized);
      const operations = record?.preparedRequest?.operations as Array<{
        draft?: { docContent?: string };
      }>;
      assert.deepEqual(JSON.parse(operations[0]!.draft!.docContent!), normalized);
    }
    assert.equal(
      f.calls.filter((c) => c.path.endsWith('/app/document/validate-table-design/app')).length,
      1,
    );
    assert.equal(
      f.calls.some(
        (c) => c.method !== 'GET' && !c.path.endsWith('/app/document/validate-table-design/app'),
      ),
      false,
    );
  });
  test(`${mode} rejects malformed source normalization instead of staging an unverified replacement`, async () => {
    for (const options of [
      { normalizedContent: envelope(), sourcesUpdated: false },
      { normalizedContent: { type: 'unrelated' }, sourcesUpdated: true },
      { normalizedContent: null, sourcesUpdated: true },
    ]) {
      const f = fixture(options);
      await assert.rejects(
        execute(f.service, [
          { docType: 'tableDesign', moduleId, name: 'Design', content: envelope() },
        ]),
        /TABLE_DESIGN_SOURCE_INVALID/,
      );
      assert.equal(f.puts(), 0);
    }
  });
}
