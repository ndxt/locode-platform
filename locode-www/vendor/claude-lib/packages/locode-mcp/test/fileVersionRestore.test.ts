import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { fileVersionRestorationArtifact } from '../src/fileVersionRestore.js';
import { MemoryStageRepository } from '../src/stageRepository.js';
import { LOCODE_ARTIFACT_COMMIT_TOOL_NAME } from '../src/toolDefinitions.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import type { LocodeArtifactRef } from '../src/types.js';
import { isRecord } from '../src/utils.js';

const app = 'app-one';
const moduleId = 'current-module';
const sourceId = 'a'.repeat(32);
const commitId = 'b'.repeat(40);
const archivedText = '# Earlier version\r\n\r\n保留换行。';
const archivePath = 'Old directory/Old name.md.json';

function record(value: unknown): Record<string, unknown> {
  assert.ok(isRecord(value));
  return value;
}

function fixture(
  options: {
    historicalApp?: string;
    historicalType?: string;
    changeAfterRead?: 'revision' | 'generation';
  } = {},
) {
  const repository = new MemoryStageRepository();
  const calls: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  let historyRead = false;
  const directory = {
    id: 'folder-current',
    type: 'directory',
    name: 'Current directory',
    parentId: null,
    createdAt: 1,
    updatedAt: 1,
  };
  const node = {
    id: 'current-node',
    type: 'file',
    remoteId: sourceId,
    docType: 'requirement',
    name: 'Current filename',
    parentId: directory.id,
    createdAt: 2,
    updatedAt: 2,
  };
  const draft = {
    docId: sourceId,
    applicationId: app,
    moduleId,
    docType: 'requirement',
    docName: 'Current title',
    docContent: '# Current text',
  };
  const historical = {
    ...draft,
    docType: options.historicalType ?? draft.docType,
    moduleId: 'archived-module',
    docName: 'Old title',
    docContent: archivedText,
  };
  const ok = (data: unknown) => Response.json({ code: 0, data });
  const service = new LocodeArtifactService({
    applicationId: app,
    stageRepository: repository,
    baseUrl: 'https://locode.test',
    fetchImpl: async (input, init) => {
      const url = new URL(String(input));
      const path = url.pathname;
      const body = init?.body === undefined ? undefined : JSON.parse(String(init.body));
      calls.push({ path, method: init?.method ?? 'GET', body });
      const revision = historyRead && options.changeAfterRead === 'revision' ? '6' : '5';
      const generation = historyRead && options.changeAfterRead === 'generation' ? '8' : '7';
      if (path.endsWith(`/app/workspace/${app}/snapshot`))
        return ok({
          mode: 'v2',
          revision,
          generation,
          fileTree: {
            version: 1,
            applicationId: app,
            updatedAt: '',
            nodes: [directory, node],
            tombstones: [],
          },
        });
      if (path.endsWith(`/app/workspace/${app}/contents:batch`)) {
        assert.deepEqual(body, [{ remoteId: sourceId, docType: 'requirement' }]);
        return ok({ items: [{ status: 'ok', draft }] });
      }
      if (path.endsWith(`/commits/${commitId}`))
        return ok({
          commitId,
          manifest: {
            sourceApplicationId: options.historicalApp ?? app,
            snapshotType: 'DRAFT',
            objects: [
              {
                objectKey: { kind: 'document', portableKey: sourceId },
                sourceKey: { docId: sourceId },
                definitions: [
                  {
                    state: 'CURRENT',
                    version: null,
                    locations: [{ role: 'BODY', path: archivePath }],
                  },
                ],
              },
            ],
          },
        });
      if (path.endsWith(`/commits/${commitId}/files`)) {
        assert.equal(url.searchParams.get('path'), archivePath);
        historyRead = true;
        return ok({ path: archivePath, text: JSON.stringify(historical) });
      }
      if (path.endsWith(`/app/info/${app}`))
        return ok({ applicationId: app, appName: 'QA', topUnit: 'tenant', generation });
      const module = {
        applicationId: app,
        moduleId,
        moduleName: 'Current module',
        moduleType: 'O',
      };
      if (path.endsWith(`/app/module/${moduleId}`)) return ok(module);
      if (path.endsWith(`/app/module/list/${app}`)) return ok([module]);
      if (path.endsWith(`/app/document/list/${app}`)) return ok([draft]);
      if (path.endsWith('/draft/query')) return ok([]);
      if (path.endsWith(`/app/workspace/${app}/commit`))
        return ok({ status: 'committed', revision: '6' });
      throw new Error(`Unexpected request ${path}`);
    },
  });
  return { service, calls, repository, node, draft };
}

const input = { kind: 'document' as const, sourceId, commitId };

test('restore stages the fixed Markdown body, then artifact commit writes only its current workspace file', async () => {
  const { service, calls, repository, node, draft } = fixture();
  const result = await service.stageFileVersionRestore(input);
  assert.ok(result.stageId, JSON.stringify(result.issues));
  assert.equal(result.saved, false);
  assert.equal(result.published, false);
  assert.ok(calls.every((call) => call.method === 'GET' || call.path.endsWith('/contents:batch')));
  const prepared = (await repository.get(result.stageId))?.preparedRequest;
  assert.equal(prepared?.baseRevision, '5');
  assert.equal(prepared.expectedGeneration, '7');
  const committed = record(
    await executeLocodeArtifactTool(service, LOCODE_ARTIFACT_COMMIT_TOOL_NAME, {
      stageId: result.stageId,
    }),
  );
  assert.ok(Array.isArray(committed.committed));
  assert.equal(committed.committed.length, 1);
  assert.equal(record(committed.committed[0]).published, false);
  const writes = calls.filter(
    (call) => call.method !== 'GET' && !call.path.endsWith('/contents:batch'),
  );
  assert.equal(writes.length, 1);
  assert.ok(writes[0]!.path.endsWith(`/app/workspace/${app}/commit`));
  const operations = writes[0]!.body?.operations;
  assert.ok(Array.isArray(operations));
  assert.equal(operations.length, 1);
  const operation = record(operations[0]);
  assert.equal(operation.kind, 'upsert');
  assert.equal(operation.publish, false);
  const savedNode = record(operation.node);
  for (const key of ['id', 'parentId', 'name', 'remoteId'] as const)
    assert.equal(savedNode[key], node[key]);
  const saved = record(operation.draft);
  for (const key of ['docId', 'moduleId', 'applicationId', 'docName', 'docType'] as const)
    assert.equal(saved[key], draft[key]);
  assert.equal(saved.docContent, archivedText);
});

test('restore rejects a changed generation or workspace revision before returning a usable stage', async () => {
  for (const changeAfterRead of ['generation', 'revision'] as const) {
    const { service, calls, repository } = fixture({ changeAfterRead });
    repository.put = () => {
      throw new Error('A stale restore must never create a durable stage.');
    };
    await assert.rejects(
      () => service.stageFileVersionRestore(input),
      /generation|workspace changed/i,
    );
    assert.ok(
      calls.every((call) => call.method === 'GET' || call.path.endsWith('/contents:batch')),
    );
  }
});

test('restore rejects another project, a different native kind or a changed document type', async () => {
  for (const [options, kind, expected] of [
    [{ historicalApp: 'another-app' }, 'document', /selected project/i],
    [{}, 'api', /target type differs/i],
    [{ historicalType: 'plan' }, 'document', /Markdown type/i],
  ] as const) {
    const { service, calls } = fixture(options);
    await assert.rejects(() => service.stageFileVersionRestore({ ...input, kind }), expected);
    assert.ok(
      calls.every((call) => call.method === 'GET' || call.path.endsWith('/contents:batch')),
    );
  }
});

function target(docType: LocodeArtifactRef['docType'], content: Record<string, unknown>) {
  const ref = {
    docType,
    fileId: sourceId,
    moduleId,
    name: 'Current title',
    path: 'Current directory/file',
    raw: {},
  };
  return { ref, content: { ...content, id: sourceId, name: ref.name } };
}

test('page and mobile restore the selected state definitions, including their absence', () => {
  const historicalState = { archived: { default: 'old' }, total: { default: 2 } };
  const native = {
    pageId: sourceId,
    pageDefinition: {
      body: { id: 'root', component: 'Text', props: { value: '${state.archived}' } },
    },
  };
  for (const docType of ['page', 'mobile'] as const) {
    const current = target(docType, {
      surface: docType,
      state: { currentOnly: { default: false }, total: { default: 99 } },
    });
    const restored = record(
      fileVersionRestorationArtifact(
        'page',
        { ...native, dataStructure: { state: historicalState } },
        current,
      ).content,
    );
    assert.deepEqual(restored.state, historicalState);
    assert.deepEqual(record(restored.body).props, { value: '${state.archived}' });
    assert.equal(restored.surface, docType);
    const empty = record(
      fileVersionRestorationArtifact('page', { ...native, dataStructure: {} }, current).content,
    );
    assert.equal(Object.hasOwn(empty, 'state'), false);
  }
});

test('native page and API conversion restores the design and preserves the target identity and surface', () => {
  const page = fileVersionRestorationArtifact(
    'page',
    {
      pageId: sourceId,
      pageName: 'Old title',
      pageDefinition: JSON.stringify({
        surface: 'page',
        body: { id: 'old-root', component: 'Container' },
      }),
    },
    target('mobile', { surface: 'mobile' }),
  );
  const content = record(page.content);
  assert.equal(content.surface, 'mobile');
  assert.equal(content.name, 'Current title');
  assert.equal(content.id, sourceId);
  assert.equal(record(content.body).id, 'old-root');

  const api = fileVersionRestorationArtifact(
    'api',
    {
      optApiId: sourceId,
      optName: 'Old API',
      moduleId: 'archived-module',
      routeUrl: '/historical',
      dataOptDescJson: JSON.stringify({ nodes: [], edges: [] }),
    },
    target('api', { meta: { moduleId, creator: 'current-owner' } }),
  );
  const gateway = record(api.content);
  assert.equal(gateway.name, 'Current title');
  assert.equal(gateway.type, 'api-gateway');
  assert.equal(record(gateway.meta).moduleId, moduleId);
  assert.equal(record(gateway.meta).creator, 'current-owner');
  assert.equal(record(gateway.meta).routeUrl, '/historical');
});

test('flow restores native graph rows while keeping the current module context', () => {
  const flow = fileVersionRestorationArtifact(
    'flow',
    {
      flowCode: sourceId,
      flowName: 'Historical flow',
      moduleId: 'earlier',
      flowJsonDesc: {
        roles: ['old-role'],
        stages: ['old-stage'],
        variables: ['old-var'],
        organizes: ['old-unit'],
      },
      nodeList: [{ nodeId: 'old-start', nodeType: 'A', nodeName: 'Historical start' }],
      transList: [],
    },
    target('flow', {
      attrs: { flowCode: sourceId, flowName: 'Current title', moduleId },
      roles: ['current-role'],
      variables: ['current-var'],
      stages: [],
      organizes: [],
    }),
  );
  const content = record(flow.content);
  assert.equal(record(content.attrs).moduleId, moduleId);
  assert.equal(record(content.attrs).flowName, 'Current title');
  assert.deepEqual(content.roles, ['current-role']);
  assert.deepEqual(content.variables, ['current-var']);
  assert.deepEqual(content.stages, []);
  assert.deepEqual(content.organizes, []);
  assert.ok(Array.isArray(content.nodes));
  assert.equal(content.nodes.length, 1);
  assert.equal(record(content.nodes[0]).id, 'old-start');
});

test('ontology and table design restore semantic contents into the current document identity', () => {
  const ontologyTarget = target('ontology', {
    ontologyId: 'current-model',
    scope: { applicationId: app, moduleId },
    version: { number: 0, state: 'draft' },
    'x-ontology-group': 'current-group',
    displayName: 'Current model',
  });
  const ontology = fileVersionRestorationArtifact(
    'document',
    {
      docType: 'ontology',
      docContent: {
        ontologyId: 'old-model',
        scope: { applicationId: 'old-app' },
        version: { number: 4 },
        'x-ontology-group': '',
        'x-design-review': { old: true },
        objects: [{ id: 'order' }],
        links: [],
        actions: [{ id: 'approve' }],
      },
    },
    ontologyTarget,
  );
  const model = record(ontology.content);
  for (const key of ['scope', 'ontologyId', 'version', 'x-ontology-group', 'displayName'])
    assert.deepEqual(model[key], record(ontologyTarget.content)[key]);
  assert.deepEqual(model.objects, [{ id: 'order' }]);
  assert.deepEqual(model.actions, [{ id: 'approve' }]);
  assert.equal(Object.hasOwn(model, 'x-design-review'), false);

  const currentGraph = { id: 'current-graph', name: 'Current ER graph', tables: [], groups: [] };
  const envelope = {
    type: 'database-er-module-table-design',
    format: 'unified',
    version: 2,
    resources: [],
    tables: [],
    graph: currentGraph,
  };
  const historicalGraph = {
    id: 'old-graph',
    name: 'Historical graph',
    tables: [],
    groups: [{ id: 'sales', name: 'Sales', order: 10 }],
  };
  const table = fileVersionRestorationArtifact(
    'document',
    {
      docType: 'tableDesign',
      docContent: { ...envelope, graph: historicalGraph },
    },
    { ref: target('tableDesign', {}).ref, content: envelope },
  );
  const design = record(table.content);
  assert.equal(table.fileId, sourceId);
  assert.equal(Object.hasOwn(design, 'docId'), false);
  assert.equal(design.version, 2);
  assert.deepEqual(design.graph, {
    ...historicalGraph,
    id: currentGraph.id,
    name: currentGraph.name,
  });
});
