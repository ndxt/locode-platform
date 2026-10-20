import assert from 'node:assert/strict';
import test from 'node:test';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import {
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
} from '../src/toolDefinitions.js';

// Unit contract fixture only: public tool execution reaches the canonical service boundary.
// This does not constitute native or Browser field acceptance.
const oldDocId = 'f57f68e259323e623ad0b5e256174a1f';
const selectedDocId = 'f068997d8e364ed5b3e675bf0f0a1f06';
const graphId = '4ab7f95d63a446428c80e030a2281a18';
const path = '/workspace/B15_20261010_UserD/B03_20261013_H2_SELECTION.db.json';

function fixture(
  options: {
    nativeDocId?: string;
    envelope?: unknown;
    synced?: boolean;
    nativeResolver?: boolean;
  } = {},
) {
  const envelope = options.envelope ?? {
    type: 'database-er-module-table-design',
    version: 2,
    format: 'unified',
    resources: [{ resourceId: 'TestOnt01:H2', resourceName: 'Test H2', databaseType: 'h2' }],
    tables: [],
    graph: {
      id: graphId,
      name: 'Bound empty design',
      tableIds: [],
      tables: [],
      relations: [],
      groups: [],
    },
    extension: { unchanged: { marker: 'preserve-exact' } },
  };
  const oldDocument = {
    resourceId: 'TestOnt01:H2',
    tables: [{ id: 'old-member', tableName: 'KEEP' }],
  };
  const oldBefore = structuredClone(oldDocument);
  const calls: Array<{ operation: string; artifacts: unknown[] }> = [];
  const preparation: unknown[] = [];
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'TestOnt01',
    validateArtifactsWithContext: async (artifacts: unknown[]) => {
      calls.push({ operation: 'validate', artifacts });
      return { ok: true, issues: [] };
    },
    diffArtifacts: async (input: { artifacts: unknown[] }) => {
      calls.push({ operation: 'diff', artifacts: input.artifacts });
      return [{ fileId: selectedDocId, changed: true }];
    },
    stageArtifacts: async (artifacts: unknown[]) => {
      calls.push({ operation: 'stage', artifacts });
      return { ok: true, issues: [], stageId: 'test-stage', artifacts: [] };
    },
  };
  const tools = createLocodeArtifactRuntimeTools(service as never, {
    skillProvider: { list: () => [], read: () => '', readSkills: new Set(['locode', 'locode-db']) },
    prepareArtifactStage: async (scope) => {
      preparation.push(scope);
      if (options.synced === false) throw new Error('Selected artifact is not synchronized.');
    },
    ...(options.nativeResolver === false
      ? {}
      : {
          resolveArtifactReference: async () => ({
            fileId: options.nativeDocId ?? selectedDocId,
            expectedNodeRevision: '9',
            expectedContentRevision: '12',
          }),
        }),
  });
  const services = {
    sessionId: 'db-path-fixture',
    currentDirectory: '/workspace',
    abortSignal: new AbortController().signal,
    workspace: {
      cwd: () => '/workspace',
      resolvePath: async (value: string) => value,
      readTextWithMetadata: async () => ({
        exists: true,
        content: JSON.stringify(envelope),
        version: 'local-1',
      }),
    },
    appState: { get: () => ({}) },
  };
  async function run(name: string, input: unknown) {
    const tool = tools.find((item) => item.name === name)!;
    const iterator = tool.execute(input, {
      toolUseId: 'db-test-use',
      agentId: 'db-test-agent',
      services,
    } as never);
    let next = await iterator.next();
    while (!next.done) next = await iterator.next();
    return next.value;
  }
  return { envelope, oldDocument, oldBefore, calls, preparation, run };
}

for (const [name, operation] of [
  [LOCODE_ARTIFACT_VALIDATE_TOOL_NAME, 'validate'],
  [LOCODE_ARTIFACT_DIFF_TOOL_NAME, 'diff'],
  [LOCODE_ARTIFACT_STAGE_TOOL_NAME, 'stage'],
] as const) {
  test(`selected db path reaches ${operation} with explicit native docId, full content and no graph-id substitution`, async () => {
    const f = fixture();
    const result = await f.run(name, {
      applicationId: 'TestOnt01',
      paths: [{ path, fileId: selectedDocId, docType: 'tableDesign' }],
    });
    assert.equal(result.isError, undefined, result.content);
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0]!.operation, operation);
    assert.deepEqual(f.calls[0]!.artifacts, [
      {
        fileType: 'db',
        path: 'B15_20261010_UserD/B03_20261013_H2_SELECTION.db.json',
        fileId: selectedDocId,
        docType: 'tableDesign',
        content: f.envelope,
        expectedNodeRevision: '9',
        expectedContentRevision: '12',
      },
    ]);
    assert.equal(
      Object.hasOwn((f.calls[0]!.artifacts[0] as { content: object }).content, 'id'),
      false,
    );
    assert.deepEqual(f.oldDocument, f.oldBefore);
  });
}

for (const input of [
  { applicationId: 'TestOnt01', paths: [path] },
  { applicationId: 'TestOnt01', paths: [{ path, docType: 'tableDesign' }] },
  {
    applicationId: 'TestOnt01',
    paths: [{ path, fileId: `${selectedDocId} `, docType: 'tableDesign' }],
  },
  { applicationId: 'TestOnt01', paths: [{ path, fileId: graphId, docType: 'tableDesign' }] },
  { applicationId: 'TestOnt01', paths: [{ path, fileId: 'TestOnt01:H2', docType: 'tableDesign' }] },
  { applicationId: 'TestOnt01', paths: [{ path, fileId: oldDocId, docType: 'tableDesign' }] },
  { applicationId: 'TestOnt01', paths: [{ path, fileId: selectedDocId, docType: 'plan' }] },
]) {
  test(`database path rejects missing or mismatched explicit choice ${JSON.stringify(input)}`, async () => {
    const f = fixture();
    const result = await f.run(LOCODE_ARTIFACT_VALIDATE_TOOL_NAME, input);
    assert.equal(result.isError, true);
    assert.equal(f.calls.length, 0);
    assert.deepEqual(f.oldDocument, f.oldBefore);
  });
}

test('database public stage retains the selected dirty guard rather than flushing another design', async () => {
  const f = fixture({ synced: false });
  const result = await f.run(LOCODE_ARTIFACT_STAGE_TOOL_NAME, {
    applicationId: 'TestOnt01',
    paths: [{ path, fileId: selectedDocId, docType: 'tableDesign' }],
  });
  assert.equal(result.isError, true);
  assert.equal(f.calls.length, 0);
  assert.deepEqual(f.preparation, [{ paths: [path] }]);
  assert.deepEqual(f.oldDocument, f.oldBefore);
});

test('database public validate rejects malformed V2 without service access', async () => {
  const f = fixture({ envelope: { graph: { id: selectedDocId }, tables: [] } });
  const result = await f.run(LOCODE_ARTIFACT_VALIDATE_TOOL_NAME, {
    applicationId: 'TestOnt01',
    paths: [{ path, fileId: selectedDocId, docType: 'tableDesign' }],
  });
  assert.equal(result.isError, true);
  assert.equal(f.calls.length, 0);
});

test('database path requires a native resolver even with an explicit document ID', async () => {
  const f = fixture({ nativeResolver: false });
  const result = await f.run(LOCODE_ARTIFACT_VALIDATE_TOOL_NAME, {
    applicationId: 'TestOnt01',
    paths: [{ path, fileId: selectedDocId, docType: 'tableDesign' }],
  });
  assert.equal(result.isError, true);
  assert.match(result.content, /native workspace identity resolution/);
  assert.equal(f.calls.length, 0);
});

test('database hydration preserves an existing root ID field without rewriting it to docId', async () => {
  const envelope = {
    ...(fixture().envelope as Record<string, unknown>),
    id: 'current-extension-id',
  };
  const f = fixture({ envelope });
  const result = await f.run(LOCODE_ARTIFACT_VALIDATE_TOOL_NAME, {
    applicationId: 'TestOnt01',
    paths: [{ path, fileId: selectedDocId, docType: 'tableDesign' }],
  });
  assert.equal(result.isError, undefined, result.content);
  assert.deepEqual((f.calls[0]!.artifacts[0] as { content: unknown }).content, envelope);
});

test('explicit selected db path derives tableDesign when the path entry omits docType', async () => {
  const f = fixture();
  const result = await f.run(LOCODE_ARTIFACT_VALIDATE_TOOL_NAME, {
    applicationId: 'TestOnt01',
    paths: [{ path, fileId: selectedDocId }],
  });
  assert.equal(result.isError, undefined, result.content);
  assert.equal((f.calls[0]!.artifacts[0] as { docType: string }).docType, 'tableDesign');
  assert.equal((f.calls[0]!.artifacts[0] as { fileId: string }).fileId, selectedDocId);
});
