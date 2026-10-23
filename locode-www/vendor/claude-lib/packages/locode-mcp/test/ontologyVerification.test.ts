import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { LOCODE_ARTIFACT_VALIDATE_TOOL_NAME } from '../src/toolDefinitions.js';
import { ontologyIntentNormalizer } from '../src/ontologyVerification.js';

function backendFixture(overrides: Record<string, unknown> = {}, dirtyCache = false) {
  const definition = {
    $schema: 'locode.business-ontology/v1',
    ontologyId: 'sample',
    displayName: 'Sample',
    scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'mod' },
    version: { number: 1, baseVersion: 0, state: 'draft' },
    objects: [],
  };
  return new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app',
    baseUrl: 'https://example.test',
    ...(dirtyCache
      ? {
          ontologyWorkspace: {
            snapshot: async () => ({
              generation: '7',
              files: [
                {
                  fileId: 'native-doc',
                  fileType: 'ontology',
                  name: 'Model',
                  localRevision: 2,
                  syncStatus: 'pending',
                },
              ],
            }),
            readFile: async () => ({
              moduleId: 'mod',
              content: { ...definition, displayName: 'Unsaved cached edit' },
            }),
          },
        }
      : {}),
    fetchImpl: async (url) => {
      const path = new URL(String(url)).pathname;
      let data: unknown;
      if (path.endsWith('/snapshot'))
        data = {
          mode: 'v2',
          generation: '7',
          revision: '1',
          fileTree: {
            version: 1,
            applicationId: 'app',
            nodes: [
              {
                id: 'workspace-node',
                type: 'file',
                name: 'model',
                fileType: 'ontology',
                remoteId: 'native-doc',
                parentId: null,
                createdAt: 1,
                updatedAt: 1,
              },
            ],
          },
        };
      else if (path.endsWith('/contents:batch'))
        data = {
          items: [
            {
              status: 'ok',
              draft: {
                docId: 'native-doc',
                applicationId: 'app',
                moduleId: 'mod',
                docType: 'ontology',
                docContent: JSON.stringify(definition),
                ...overrides,
              },
            },
          ],
        };
      else throw new Error('Unexpected endpoint: ' + path);
      return Response.json({ code: 0, data });
    },
  });
}

test('native document HTTP read carries authoritative module identity into ontology verification', async () => {
  const result = await backendFixture().readOntologyVerification({ fileId: 'native-doc' });
  assert.equal(result.valid, true);
  assert.deepEqual(result.identity, {
    applicationId: 'app',
    generation: '7',
    fileId: 'native-doc',
    fileType: 'ontology',
    moduleId: 'mod',
  });
});

test('save verification reads native module bodies instead of treating cached dirty content as saved', async () => {
  const service = backendFixture({}, true);
  const cached = (await service.validateOntologyDraft('app', 'mod')) as {
    definition: { displayName: string };
  };
  assert.equal(cached.definition.displayName, 'Unsaved cached edit');
  const verified = await service.readOntologyVerification({ fileId: 'native-doc' });
  assert.equal(
    (verified.actual as { definition: { displayName: string } }).definition.displayName,
    'Sample',
  );
});

for (const [field, value] of [
  ['docId', 'other-doc'],
  ['applicationId', 'other-app'],
  ['docType', 'md'],
]) {
  test(`document HTTP read rejects wrong ${field}`, async () => {
    await assert.rejects(
      backendFixture({ [field!]: value }).readFile({ fileId: 'native-doc', fileType: 'ontology' }),
      /identity|scope|type/i,
    );
  });
}

function fixture(options: Parameters<typeof createLocodeArtifactRuntimeTools>[1] = {}) {
  let definition: Record<string, unknown> = {
    $schema: 'locode.business-ontology/v1',
    ontologyId: 'logical-model',
    displayName: 'Verification fixture',
    scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'mod' },
    objects: [],
    version: { number: 2, baseVersion: 1, state: 'draft' },
    'x-ontology-group': '',
  };
  const requests: string[] = [];
  let generation = '7';
  let workspaceDefinition: Record<string, unknown> | undefined;
  let workspaceFileId = 'native-doc';
  let mutation: (() => void) | undefined;
  let snapshots = 0;
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      requests.push(path);
      let data;
      if (path.endsWith('/snapshot')) {
        snapshots++;
        if (snapshots === 2) mutation?.();
        data = {
          mode: 'v2',
          generation,
          revision: '1',
          fileTree: {
            version: 1,
            applicationId: 'app',
            nodes: [
              {
                id: 'model-node',
                remoteId: workspaceFileId,
                type: 'file',
                fileType: 'ontology',
                name: 'Model',
                parentId: null,
              },
            ],
          },
        };
      } else if (path.endsWith('/contents:batch')) {
        const refs = JSON.parse(String(init?.body)) as { remoteId: string }[];
        data = {
          items: refs.map((reference) => ({
            status: 'ok',
            draft: {
              docId: reference.remoteId,
              docType: 'ontology',
              applicationId: 'app',
              moduleId: 'mod',
              docContent: JSON.stringify(workspaceDefinition ?? definition),
            },
          })),
        };
      } else throw new Error('Unexpected native verification route: ' + path);
      return Response.json({ code: 0, data });
    },
  });
  let ref = { fileId: 'native-doc', fileType: 'ontology', moduleId: 'mod', name: 'model', raw: {} };
  const fileCalls: unknown[] = [];
  service.readFile = async (input) => {
    fileCalls.push(input);
    return structuredClone({ ref, content: definition }) as never;
  };
  const readFixtureFile = service.readFile;
  const withNativeSignal = service.withRequestSignal.bind(service);
  service.withRequestSignal = (signal) => {
    const scoped = withNativeSignal(signal);
    scoped.readFile = async (input) => {
      signal.throwIfAborted();
      return readFixtureFile(input);
    };
    return scoped;
  };
  const verifier = createLocodeArtifactRuntimeTools(service, options).find(
    (tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  )!.taskVerification!;
  let local = structuredClone(definition);
  const services = {
    workspace: {
      cwd: () => '/workspace',
      resolvePath: async (path: string) => path,
      readTextWithMetadata: async () => ({
        exists: true,
        content: JSON.stringify(local),
        version: 'local-r1',
      }),
    },
    currentDirectory: '/workspace',
    abortSignal: new AbortController().signal,
  } as never;
  return {
    verifier,
    services,
    requests,
    fileCalls,
    get definition() {
      return definition;
    },
    set definition(value) {
      definition = value;
    },
    set local(value: Record<string, unknown>) {
      local = value;
    },
    set generation(value: string) {
      generation = value;
    },
    set workspaceDefinition(value: Record<string, unknown>) {
      workspaceDefinition = value;
    },
    set workspaceFileId(value: string) {
      workspaceFileId = value;
    },
    set mutation(value: () => void) {
      mutation = value;
    },
    set ref(value: typeof ref) {
      ref = value;
    },
  };
}

test('ontology verification binds the selected backend document and stable merged diagnostics', async () => {
  const f = fixture();
  assert.equal(f.verifier.supports('/workspace/model.ontology.json'), true);
  const result = await f.verifier.read('/workspace/model.ontology.json', f.services);
  assert.equal(result.valid, true);
  assert.deepEqual(result.identity, {
    applicationId: 'app',
    generation: '7',
    fileId: 'native-doc',
    fileType: 'ontology',
    moduleId: 'mod',
  });
  assert.equal((result.actual as any).definition.ontologyId, 'logical-model');
  assert.deepEqual((result.actual as any).revisions, { '': 2 });
  assert.match((result.actual as any).mergedContentSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(f.fileCalls, [
    { path: 'model.ontology.json', fileType: 'ontology' },
    { fileId: 'native-doc', fileType: 'ontology' },
  ]);
});

test('ontology write intent excludes only backend-managed review/revision fields and retains business fields', async () => {
  const f = fixture();
  f.local = {
    ...f.definition,
    version: { number: 1, baseVersion: 0, state: 'draft', contentHash: 'keep' },
    'x-design-review': { status: 'approved' },
  };
  const prepared = (await f.verifier.prepare!('/workspace/model.ontology.json', f.services)) as any;
  assert.equal(prepared.definition.ontologyId, 'logical-model');
  assert.deepEqual(prepared.definition.version, { contentHash: 'keep' });
  assert.equal('x-design-review' in prepared.definition, false);
  assert.deepEqual(prepared.definition.objects, []);
  assert.equal(f.requests.length, 0);
});

test('ontology intent normalization is idempotent and preserves old frozen business content', () => {
  const frozen = {
    ontologyId: 'old-intended-model',
    version: { number: 3, baseVersion: 2, state: 'draft', contentHash: 'keep-hash' },
    objects: [{ id: 'obj.old', source: { version: 'keep-source-version' } }],
    actions: [{ id: 'act.old', security: { policy: 'keep-policy' } }],
    'x-design-review': { status: 'pending' },
  };
  const snapshot = structuredClone(frozen);
  const normalized = ontologyIntentNormalizer.normalize(frozen);
  assert.deepEqual(normalized, {
    definition: {
      ontologyId: 'old-intended-model',
      version: { contentHash: 'keep-hash' },
      objects: frozen.objects,
      actions: frozen.actions,
    },
  });
  assert.deepEqual(ontologyIntentNormalizer.normalize(normalized), normalized);
  assert.deepEqual(frozen, snapshot);
});

test('ontology intent normalization rejects malformed and context-bearing wrappers', () => {
  for (const value of [null, 'text', [], { definition: [] }, { definition: {}, revisions: {} }])
    assert.throws(() => ontologyIntentNormalizer.normalize(value), /intent|intended/i);
});

test('the multi-artifact verifier normalizes ontology intent without changing other file intent', () => {
  const f = fixture();
  const normalizer = f.verifier.intentNormalizer!;
  assert.deepEqual(normalizer.normalize(f.definition, '/workspace/model.ontology.json'), {
    definition: { ...f.definition, version: {} },
  });
  const api = { name: 'plain-api', version: { number: 2 }, 'x-design-review': { keep: true } };
  assert.deepEqual(normalizer.normalize(api, '/workspace/model.api.json'), api);
  assert.equal(normalizer.normalize('{}', '/workspace/notes.md'), '{}');
  assert.equal(f.requests.length, 0);
});

test('shared document errors cannot silently pass native verification', async () => {
  const f = fixture();
  f.definition = { ...f.definition, objects: [{ id: 'bad identity', displayName: 'Invalid' }] };
  const result = await f.verifier.read('/workspace/model.ontology.json', f.services);
  assert.equal(result.valid, false);
  assert.ok((result.actual as any).diagnostics.some((d: any) => d.code === 'ONT-SCH-101'));
  assert.ok(f.requests.every((path) => !path.includes('/ontology/draft/validate/')));
});

test('requirements design without an implementation association has no pending-implementation warning', async () => {
  const f = fixture();
  f.definition = {
    ...f.definition,
    objects: [{ id: 'record', displayName: 'Record' }],
    actions: [{ id: 'recordAction', displayName: 'Record', kind: 'command', target: 'record' }],
  };
  const result = await f.verifier.read('/workspace/model.ontology.json', f.services);
  assert.equal(result.valid, true);
  assert.deepEqual((result.actual as any).diagnostics, []);
});

test('pending implementation clues survive native verification and warnings do not grant execution or publication', async () => {
  const f = fixture();
  const implementation = {
    kind: 'gateway-node',
    gatewayFileId: 'native-gateway-file',
    nodeId: 'node_record',
  };
  f.definition = {
    ...f.definition,
    objects: [{ id: 'record', displayName: 'Record' }],
    actions: [
      {
        id: 'recordAction',
        displayName: 'Record action',
        kind: 'command',
        target: 'record',
        implementation,
      },
    ],
  };
  const result = await f.verifier.read('/workspace/model.ontology.json', f.services);
  assert.equal(result.valid, true);
  assert.deepEqual((result.actual as any).definition.actions[0].implementation, implementation);
  assert.deepEqual(
    (ontologyIntentNormalizer.normalize(f.definition) as any).definition.actions[0].implementation,
    implementation,
  );
  assert.equal((result.actual as any).diagnostics[0].code, 'ONT-IMPL-407');
  assert.match(result.details.join(' '), /ONT-IMPL-407/);
  assert.match(result.details.join(' '), /publication|approval|runtime/i);
});

test('a workspace report from another project generation is rejected', async () => {
  const f = fixture();
  f.generation = '8';
  await assert.rejects(
    f.verifier.read('/workspace/model.ontology.json', f.services),
    /generation/i,
  );
});

for (const kind of ['revision', 'content', 'identity']) {
  test(`rejects ${kind} change during diagnostic collection`, async () => {
    const f = fixture();
    f.mutation = () => {
      if (kind === 'revision')
        f.definition = { ...f.definition, version: { number: 3, baseVersion: 2, state: 'draft' } };
      else if (kind === 'content') f.definition = { ...f.definition, displayName: 'Modified' };
      else
        f.ref = {
          fileId: 'another-doc',
          fileType: 'ontology',
          moduleId: 'mod',
          name: 'model',
          raw: {},
        };
    };
    await assert.rejects(
      f.verifier.read('/workspace/model.ontology.json', f.services),
      /changed|identity|revision/i,
    );
  });
}

test('a selected document absent from workspace sources cannot borrow another models diagnostics', async () => {
  const f = fixture();
  f.workspaceFileId = 'another-doc';
  await assert.rejects(f.verifier.read('/workspace/model.ontology.json', f.services), /revision/i);
});

for (const kind of ['module', 'application', 'native-id', 'type']) {
  test(`rejects wrong ontology ${kind} before collecting diagnostics`, async () => {
    const f = fixture({ resolveArtifactReference: async () => ({ fileId: 'native-doc' }) });
    if (kind === 'module' || kind === 'application')
      f.definition = {
        ...f.definition,
        scope: {
          topUnit: 'tenant',
          applicationId: kind === 'application' ? 'other' : 'app',
          moduleId: kind === 'module' ? 'other' : 'mod',
        },
      };
    else
      f.ref = {
        fileId: kind === 'native-id' ? 'wrong-doc' : 'native-doc',
        fileType: kind === 'type' ? 'api' : 'ontology',
        moduleId: 'mod',
        name: 'model',
        raw: {},
      };
    await assert.rejects(
      f.verifier.read('/workspace/model.ontology.json', f.services),
      /scope|identity/i,
    );
    assert.equal(f.requests.length, 0);
  });
}

test('ontology identity resolution preserves the local version and never borrows a logical id', async () => {
  const calls: unknown[] = [];
  const f = fixture({
    resolveArtifactReference: async (...args) => {
      calls.push(args);
      return { fileId: 'native-doc' };
    },
  });
  await f.verifier.read('/workspace/model.ontology.json', f.services);
  assert.equal((calls[0] as any)[0], '/workspace/model.ontology.json');
  assert.equal((calls[0] as any)[1].version, 'local-r1');
  assert.equal(JSON.parse((calls[0] as any)[1].content).ontologyId, 'logical-model');
  assert.deepEqual(f.fileCalls[0], { fileId: 'native-doc', fileType: 'ontology' });
});
