import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import {
  readOntologyWorkspaceReport,
  type OntologyWorkspaceAccess,
} from '../src/ontologyWorkspace.js';

const definition = () => ({
  $schema: 'locode.business-ontology/v1',
  ontologyId: 'model',
  displayName: 'Model',
  scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'mod' },
  version: { number: 1, baseVersion: 0, state: 'draft' },
  groups: [{ id: 'group', label: 'Group' }],
  objects: [{ id: 'record', displayName: 'Record' }],
  actions: [
    {
      id: 'recordAction',
      displayName: 'Record',
      kind: 'command',
      target: 'record',
      implementation: { kind: 'dde-api', optApiId: 'api', nodeId: 'recordNode' },
    },
  ],
});

test('Node document checks reuse one authorized index and one document batch without reading APIs', async () => {
  const requests: { path: string; body: unknown }[] = [];
  const root = definition();
  const fragment = {
    'x-ontology-group': 'group',
    version: { number: 2 },
    actions: [
      {
        id: 'groupAction',
        displayName: 'Group',
        kind: 'command',
        target: 'record',
        group: 'group',
      },
    ],
  };
  const saved = new Map<string, unknown>([
    ['root', root],
    ['fragment', fragment],
  ]);
  const service = new LocodeArtifactService({
    applicationId: 'app',
    projectGeneration: '7',
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path, body });
      let data;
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
                id: 'root-node',
                type: 'file',
                fileType: 'ontology',
                remoteId: 'root',
                name: 'Root',
                parentId: null,
              },
              {
                id: 'group-node',
                type: 'file',
                fileType: 'ontology',
                remoteId: 'fragment',
                name: 'Group',
                parentId: null,
              },
              {
                id: 'api-node',
                type: 'file',
                fileType: 'api',
                remoteId: 'api',
                name: 'API',
                parentId: null,
              },
              {
                id: 'other-node',
                type: 'file',
                fileType: 'ontology',
                remoteId: 'other-model',
                remoteModuleId: 'other-module',
                name: 'Other module model',
                parentId: null,
              },
            ],
          },
        };
      else if (path.endsWith('/contents:batch'))
        data = {
          items: body.map((ref: { remoteId: string }) => ({
            status: 'ok',
            draft: {
              docId: ref.remoteId,
              applicationId: 'app',
              moduleId: 'mod',
              docType: 'ontology',
              docContent: JSON.stringify(saved.get(ref.remoteId)),
            },
          })),
        };
      else throw new Error('Unexpected network access: ' + path);
      return Response.json({ code: 0, data });
    },
  });
  const before = structuredClone(root);
  const report = (await service.validateOntologyDraft('app', 'mod')) as {
    diagnostics: unknown[];
    artifactCheck: string;
    draftRevisions: unknown;
  };
  assert.deepEqual(report.diagnostics, []);
  assert.equal(report.artifactCheck, 'not-requested');
  assert.deepEqual(report.draftRevisions, { '': 1, group: 2 });
  assert.equal(requests.filter((r) => r.path.endsWith('/snapshot')).length, 2);
  assert.deepEqual(
    requests.filter((r) => r.path.endsWith('/contents:batch')).map((r) => r.body),
    [
      [
        { remoteId: 'root', fileType: 'ontology' },
        { remoteId: 'fragment', fileType: 'ontology' },
      ],
    ],
  );
  assert.deepEqual(root, before);
});

test('native source collection respects the existing workspace 100-document batch limit', async () => {
  const model = definition();
  model.groups = Array.from({ length: 100 }, (_, i) => ({ id: `group${i}`, label: `Group ${i}` }));
  const batchSizes: number[] = [];
  const nodes = Array.from({ length: 101 }, (_, i) => ({
    id: `node${i}`,
    remoteId: `doc${i}`,
    remoteModuleId: 'mod',
    type: 'file',
    fileType: 'ontology',
    name: `Model ${i}`,
    parentId: null,
  }));
  const service = new LocodeArtifactService({
    applicationId: 'app',
    projectGeneration: '7',
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      let data;
      if (path.endsWith('/snapshot'))
        data = {
          mode: 'v2',
          generation: '7',
          revision: '1',
          fileTree: { version: 1, applicationId: 'app', nodes },
        };
      else if (path.endsWith('/contents:batch')) {
        const refs = JSON.parse(String(init?.body)) as { remoteId: string }[];
        batchSizes.push(refs.length);
        assert.ok(refs.length <= 100);
        data = {
          items: refs.map((ref) => ({
            status: 'ok',
            draft: {
              docId: ref.remoteId,
              docType: 'ontology',
              applicationId: 'app',
              moduleId: 'mod',
              docContent: JSON.stringify(
                ref.remoteId === 'doc0'
                  ? model
                  : {
                      'x-ontology-group': `group${Number(ref.remoteId.slice(3)) - 1}`,
                      version: { number: 1 },
                    },
              ),
            },
          })),
        };
      } else throw new Error('Unexpected route: ' + path);
      return Response.json({ code: 0, data });
    },
  });
  const report = (await service.validateOntologyDraft('app', 'mod')) as {
    diagnostics: unknown[];
    sources: unknown[];
  };
  assert.deepEqual(report.diagnostics, []);
  assert.equal(report.sources.length, 101);
  assert.deepEqual(batchSizes, [100, 1]);
});

function cachedWorkspace() {
  let calls = 0;
  let mutate: (() => void) | undefined;
  const files = [
    {
      fileId: 'root',
      fileType: 'ontology',
      name: 'Model',
      remoteContentRevision: '1',
      syncStatus: 'clean',
    },
    {
      fileId: 'api',
      fileType: 'api',
      name: 'API',
      runtimeId: 'api',
      remoteContentRevision: '1',
      syncStatus: 'clean',
    },
  ];
  const reads: string[] = [];
  const model = definition();
  const workspace: OntologyWorkspaceAccess = {
    snapshot: async () => {
      calls++;
      if (calls === 2) mutate?.();
      return { generation: '7', files: structuredClone(files) };
    },
    readFile: async (fileId) => {
      reads.push(fileId);
      return {
        moduleId: 'mod',
        content:
          fileId === 'root' ? structuredClone(model) : { id: 'api', nodes: [{ id: 'recordNode' }] },
      };
    },
  };
  return {
    workspace,
    reads,
    files,
    model,
    set mutate(value: () => void) {
      mutate = value;
    },
  };
}

test('cached document checks read no implementation bodies; explicit association checks read only referenced files', async () => {
  const cached = cachedWorkspace();
  const service = new LocodeArtifactService({
    applicationId: 'app',
    projectGeneration: '7',
    ontologyWorkspace: cached.workspace,
    fetchImpl: async () => {
      throw new Error('Cached validation must not fetch');
    },
  });
  const report = (await service.validateOntologyDraft('app', 'mod')) as {
    diagnostics: unknown[];
    artifactCheck: string;
  };
  assert.deepEqual(cached.reads, ['root']);
  assert.equal(report.artifactCheck, 'not-requested');
  assert.deepEqual(report.diagnostics, []);
  const external = (await service.detectOntologyDrift('app', 'mod')) as {
    diagnostics: unknown[];
    artifactCheck: string;
  };
  assert.deepEqual(cached.reads, ['root', 'root', 'api']);
  assert.deepEqual(external.diagnostics, []);
  assert.equal(external.artifactCheck, 'workspace');
});

test('unrecognized implementation clues are preserved and never guessed into API reads', async () => {
  const cached = cachedWorkspace();
  const clue = { kind: 'gateway-node', gatewayFileId: 'api', nodeId: 'recordNode' };
  Object.assign(cached.model.actions[0]!, { implementation: clue });
  const report = await readOntologyWorkspaceReport(cached.workspace, 'app', 'mod', {
    artifacts: true,
  });
  assert.deepEqual(cached.reads, ['root']);
  assert.equal(report.diagnostics[0]?.code, 'ONT-IMPL-407');
  assert.deepEqual(
    (report.definition.actions as { implementation: unknown }[])[0]!.implementation,
    clue,
  );
});

test('new index identities and relevant content changes invalidate an in-flight report', async () => {
  for (const kind of ['new-file', 'content'] as const) {
    const cached = cachedWorkspace();
    cached.mutate = () => {
      if (kind === 'new-file')
        cached.files.push({
          fileId: 'new',
          fileType: 'api',
          name: 'New',
          runtimeId: 'new',
          remoteContentRevision: '1',
          syncStatus: 'clean',
        });
      else cached.files[0]!.remoteContentRevision = '2';
    };
    await assert.rejects(
      readOntologyWorkspaceReport(cached.workspace, 'app', 'mod'),
      /versions changed/,
    );
  }
});

test('a cache hydration transition does not make the same saved document appear changed', async () => {
  const cached = cachedWorkspace();
  Object.assign(cached.files[0]!, { syncStatus: 'metadata-only', localRevision: 1 });
  cached.mutate = () => Object.assign(cached.files[0]!, { syncStatus: 'clean', localRevision: 2 });
  const first = await readOntologyWorkspaceReport(cached.workspace, 'app', 'mod', {
    artifacts: true,
  });
  const next = await readOntologyWorkspaceReport(cached.workspace, 'app', 'mod', {
    artifacts: true,
  });
  assert.deepEqual(first.diagnostics, []);
  assert.equal(first.inputHash, next.inputHash);
});
