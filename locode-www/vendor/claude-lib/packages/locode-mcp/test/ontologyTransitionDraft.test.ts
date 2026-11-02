import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  generateOntologyTransitionDraft,
  type OntologyTransitionInput,
} from '../src/ontologyTransitionDraft.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import {
  LOCODE_ONTOLOGY_TRANSITION_DRAFT_TOOL_NAME as TRANSITION,
  resolveLocodeToolWireName,
} from '../src/toolDefinitions.js';
import {
  selectOntologyGenerationCandidates,
  type OntologyGenerationCandidate,
} from '../src/ontologyCandidateSelection.js';

function model(
  objectId = 'request',
  actionId = 'approve',
  to = 'approved',
): OntologyTransitionInput {
  const source = { kind: 'table', tableId: 'table-1', serviceId: 'resource-1' };
  return {
    ...{
      $schema: 'locode.business-ontology/v1',
      displayName: 'Fixture',
      scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'm' },
      version: { number: 1, baseVersion: 0, state: 'draft' },
    },
    ontologyId: 'test-model',
    objects: [
      {
        id: objectId,
        displayName: objectId,
        key: { properties: ['id'], source },
        properties: [
          {
            id: 'id',
            ...{ displayName: 'ID', type: 'string' },
            source: { ...source, kind: 'column', column: 'record_id' },
          },
          {
            id: 'status',
            ...{ displayName: 'Status', type: 'string' },
            source: { ...source, kind: 'column', column: 'record_status' },
          },
        ],
      },
    ],
    lifecycles: [
      {
        id: 'lifecycle',
        object: objectId,
        stateProperty: 'status',
        states: ['pending', to],
        transitions: [{ id: 'decision', action: actionId, from: ['pending'], to }],
      },
    ],
    actions: [
      {
        id: actionId,
        displayName: actionId,
        target: objectId,
        kind: 'command',
        effects: [{ kind: 'state', property: 'status', to }],
      },
    ],
  };
}
const options = {
  lifecycleId: 'lifecycle',
  transitionId: 'decision',
  binding: { serviceId: 'resource-1', tableId: 'table-1', tableName: 'test_record' },
  storedKeyExpression: 'loadedRecord.id',
};

test('conflicting action effects cannot silently generate a partial state update', () => {
  for (const effect of [
    { kind: 'state', property: 'status', to: 'rejected' },
    { kind: 'state', to: 'rejected' },
    { kind: 'property', property: 'status', to: 'rejected' },
    { kind: 'property', property: 'id', to: 'different-record' },
  ]) {
    const input = model();
    input.actions![0]!.effects!.push(effect);
    assert.throws(() => generateOntologyTransitionDraft(input, options));
  }
  const input = model();
  input.actions![0]!.effects!.push({ kind: 'property', property: 'comment', to: 'checked' });
  const fragment = generateOntologyTransitionDraft(input, options);
  assert.equal(fragment.runnable, false);
  assert.ok(fragment.blockers.some((item) => item.includes('other action effects')));
});

test('service generates without design approval and preserves complete auxiliary input evidence', async () => {
  const definition = {
    ...model(),
    scope: { topUnit: 'source-tenant', applicationId: 'source-app', moduleId: 'source-module' },
    policies: [{ roles: ['missing-role'] }],
    notes: { incomplete: true },
    'x-design-review': { status: 'staged', reviewId: 'optional-note' },
  };
  const payload = {
    kind: 'ontology-design-generation-context',
    runnable: false,
    scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'module' },
    definition,
    sourceDocuments: { '': definition },
    contentHash: 'hash-1',
    draftRevisions: { '': 1 },
  };
  const service = new LocodeArtifactService({
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async () =>
      new Response(JSON.stringify({ code: 0, data: payload }), {
        headers: { 'Content-Type': 'application/json' },
      }),
  });
  const result = await service.generateOntologyTransition('module', options);
  assert.equal('designReviewId' in result, false);
  assert.equal(result.runnable, false);
  assert.deepEqual(result.scope, payload.scope);
  assert.deepEqual(result.sourceDocuments, { '': definition });
  assert.deepEqual(result.draftRevisions, { '': 1 });
  definition['x-design-review'].status = 'unreviewed';
  await assert.doesNotReject(service.generateOntologyTransition('module', options));
  payload.scope.applicationId = 'foreign-app';
  await assert.rejects(service.generateOntologyTransition('module', options), /native scope/);
  payload.scope.applicationId = 'app';
  payload.scope.moduleId = 'foreign-module';
  await assert.rejects(service.generateOntologyTransition('module', options), /native scope/);
});

test('selected unreviewed candidates generate a fragment without entering the saved or published model', async () => {
  const full = model();
  const base = {
    ...full,
    actions: [],
    lifecycles: [],
  };
  const candidates: OntologyGenerationCandidate[] = [
    { candidateId: 'action', category: 'actions', content: full.actions![0]! },
    { candidateId: 'lifecycle', category: 'lifecycles', content: full.lifecycles![0]! },
  ].map((item) => ({
    ...item,
    revision: 2,
    status: 'pending',
    contentHash: item.candidateId + '-hash',
  }));
  const requests: string[] = [];
  const service = new LocodeArtifactService({
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (url) => {
      const path = new URL(String(url)).pathname;
      requests.push(path);
      const payload = path.includes('/generation-context/')
        ? {
            kind: 'ontology-design-generation-context',
            scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'module' },
            sourceDocuments: { '': base },
            draftRevisions: { '': 1 },
            runnable: false,
            definition: base,
            contentHash: 'base-hash',
          }
        : candidates.find((item) => path.endsWith('/' + item.candidateId));
      return new Response(JSON.stringify({ code: 0, data: payload }), {
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  const result = await service.generateOntologyTransition('module', options, [
    'action',
    'lifecycle',
  ]);
  assert.equal(result.config.runParams.targetState, 'approved');
  assert.equal(result.candidateEvidence.length, 2);
  assert.equal(result.candidateEvidence[0]?.status, 'pending');
  assert.equal(result.candidateEvidence[0]?.applicationId, 'app');
  assert.equal(result.candidateEvidence[0]?.moduleId, 'module');
  assert.equal(result.candidateBusinessConfirmationRequired, true);
  assert.equal(result.runnable, false);
  assert.deepEqual(base.actions, []);
  assert.deepEqual(base.lifecycles, []);
  assert.equal(requests.length, 6);
  candidates[0]!.status = 'deferred';
  const deferred = await service.generateOntologyTransition('module', options, [
    'action',
    'lifecycle',
  ]);
  assert.equal(deferred.candidateEvidence[0]?.status, 'deferred');
  assert.equal(deferred.candidateBusinessConfirmationRequired, true);
});

test('transition tool uses auxiliary context through both tool names and rejects malformed input before IO', async () => {
  let reads = 0;
  const service = new LocodeArtifactService({
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (_url, init) => {
      reads++;
      assert.equal(init?.method ?? 'GET', 'GET');
      const definition = {
        ...model(),
      };
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            kind: 'ontology-design-generation-context',
            scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'm' },
            sourceDocuments: { '': model() },
            runnable: false,
            definition,
            contentHash: 'h',
            draftRevisions: { '': 1 },
          },
        }),
        { headers: { 'Content-Type': 'application/json' } },
      );
    },
  });
  for (const name of [TRANSITION, resolveLocodeToolWireName(TRANSITION)]) {
    const result = (await executeLocodeArtifactTool(service, name, {
      moduleId: 'm',
      ...options,
    })) as any;
    assert.equal(result.runnable, false);
    assert.equal('designReviewId' in result, false);
    assert.equal(result.config.runParams.targetState, 'approved');
  }
  assert.equal(reads, 4);
  for (const invalid of [
    {},
    { moduleId: 'm', ...options, binding: null },
    { moduleId: 'm', ...options, candidateIds: ['a', 'a'] },
    { moduleId: 'm', ...options, binding: { ...options.binding, tableName: 'x;delete' } },
  ]) {
    await assert.rejects(executeLocodeArtifactTool(service, TRANSITION, invalid));
  }
  assert.equal(reads, 4);
  const tool = createLocodeArtifactRuntimeTools(service).find((item) => item.name === TRANSITION)!;
  assert.deepEqual(tool.effects, { workspace: 'none', external: 'read' });
});

test('generation rejects a design revision changed between context reads', async () => {
  let reads = 0;
  const service = new LocodeArtifactService({
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async () => {
      reads++;
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            kind: 'ontology-design-generation-context',
            scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'm' },
            sourceDocuments: { '': model() },
            runnable: false,
            contentHash: 'h',
            draftRevisions: { '': reads },
            definition: {
              ...model(),
            },
          },
        }),
        { headers: { 'Content-Type': 'application/json' } },
      );
    },
  });
  await assert.rejects(
    service.generateOntologyTransition('m', options),
    /changed during generation/,
  );
});

test('generation freezes source documents as well as the backend content hash', async () => {
  for (const changed of ['sourceDocuments', 'contentHash']) {
    let reads = 0;
    const definition = model();
    const service = new LocodeArtifactService({
      applicationId: 'app',
      baseUrl: 'https://example.test',
      fetchImpl: async () => {
        const payload = {
          kind: 'ontology-design-generation-context',
          runnable: false,
          scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'm' },
          definition,
          sourceDocuments: { '': { ...definition, note: 'before' } },
          contentHash: 'h',
          draftRevisions: { '': 1 },
        };
        if (++reads === 2) {
          if (changed === 'contentHash') payload.contentHash = 'changed';
          else payload.sourceDocuments[''].note = 'after';
        }
        return new Response(JSON.stringify({ code: 0, data: payload }), {
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });
    await assert.rejects(
      service.generateOntologyTransition('m', options),
      /changed during generation/,
    );
  }
});

test('generation rejects a candidate re-reviewed while its fragment is being generated', async () => {
  const full = model();
  let candidateReads = 0;
  const service = new LocodeArtifactService({
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (url) => {
      const context = {
        kind: 'ontology-design-generation-context',
        scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'm' },
        sourceDocuments: { '': model() },
        runnable: false,
        contentHash: 'h',
        draftRevisions: { '': 1 },
        definition: {
          ...full,
          actions: [],
        },
      };
      const candidate = {
        candidateId: 'action',
        category: 'actions',
        content: full.actions![0],
        status: 'accepted',
        contentHash: 'c',
        revision: ++candidateReads,
        reviews: [{ decision: 'accepted', contentHash: 'c', user: 'reviewer' }],
      };
      const payload = String(url).includes('/generation-context/') ? context : candidate;
      return new Response(JSON.stringify({ code: 0, data: payload }), {
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  await assert.rejects(
    service.generateOntologyTransition('m', options, ['action']),
    /Candidate changed/,
  );
});

test('candidate selection preserves optional review notes and rejects invalid identity proofs or collisions', () => {
  const input = model();
  const candidate: OntologyGenerationCandidate = {
    candidateId: 'candidate',
    category: 'actions',
    content: input.actions![0]!,
    contentHash: 'hash',
    revision: 2,
    status: 'accepted',
    reviews: [{ decision: 'accepted', contentHash: 'hash', user: 'reviewer' }],
  };
  assert.throws(() => selectOntologyGenerationCandidates(input, [candidate]));
  input.actions = [];
  assert.throws(() => selectOntologyGenerationCandidates(input, [candidate, candidate]));
  candidate.reviews![0]!.contentHash = 'old-hash';
  candidate.status = 'pending';
  assert.doesNotThrow(() => selectOntologyGenerationCandidates(input, [candidate]));
  candidate.revision = 0;
  assert.throws(() => selectOntologyGenerationCandidates(input, [candidate]));
});

test('approval, rejection and non-approval transitions share a model-driven projection', () => {
  for (const [object, action, state] of [
    ['request', 'approve', 'approved'],
    ['request', 'reject', 'rejected'],
    ['task', 'finish', 'completed'],
  ]) {
    const result = generateOntologyTransitionDraft(model(object, action, state), options);
    assert.equal(result.config.runParams.targetState, state);
    assert.equal(result.trace.actionId, action);
    assert.equal(result.trace.objectId, object);
    assert.equal(result.runnable, false);
    assert.equal(result.expectedAffectedRows, 1);
    assert.equal(result.transactionErrorPolicy, 'rollbackOnError');
    assert.equal(result.config.isAppendRequestParams, false);
    assert.ok(result.config.runSql.includes('record_status in (:sourceState0)'));
  }
});

test('model changes update bound parameters and trace without interpolating state values into SQL', () => {
  const original = model();
  const changed = model('request', 'approve', "approved' OR 1=1 --");
  const before = generateOntologyTransitionDraft(original, options);
  const after = generateOntologyTransitionDraft(changed, options);
  assert.equal(before.config.runSql, after.config.runSql);
  assert.notEqual(before.trace.to, after.trace.to);
  assert.equal(after.config.runParams.targetState, "approved' OR 1=1 --");
  assert.deepEqual(after.config.runParams.objectKey, {
    __type__: 'variable',
    value: 'loadedRecord.id',
  });
});

test('mismatched effects, read actions, wrong targets and missing candidates cannot generate a fragment', () => {
  for (const mutate of [
    (m: OntologyTransitionInput) => {
      m.actions![0]!.effects![0]!.to = 'rejected';
    },
    (m: OntologyTransitionInput) => {
      m.actions![0]!.kind = 'query';
    },
    (m: OntologyTransitionInput) => {
      m.actions![0]!.target = 'other';
    },
    (m: OntologyTransitionInput) => {
      m.actions = [];
    },
    (m: OntologyTransitionInput) => {
      m.lifecycles = [];
    },
    (m: OntologyTransitionInput) => {
      m.objects[0]!.properties[1]!.source!.tableId = 'drift';
    },
    (m: OntologyTransitionInput) => {
      m.lifecycles![0]!.transitions[0]!.from = ['unknown'];
    },
    (m: OntologyTransitionInput) => {
      m.lifecycles![0]!.transitions[0]!.from = ['approved'];
    },
    (m: OntologyTransitionInput) => {
      m.objects[0]!.key.properties.push('other');
    },
    (m: OntologyTransitionInput) => {
      m.objects[0]!.properties[1]!.source!.column = 'record_id';
    },
    (m: OntologyTransitionInput) => {
      m.actions!.push(m.actions![0]!);
    },
  ]) {
    const input = model();
    mutate(input);
    assert.throws(() => generateOntologyTransitionDraft(input, options));
  }
  assert.throws(() =>
    generateOntologyTransitionDraft(model(), {
      ...options,
      binding: { ...options.binding, tableName: 'test_record;delete' },
    }),
  );
});

test('multiple source states remain separate positional binding candidates', () => {
  const input = model();
  input.lifecycles![0]!.states!.push('queued');
  input.lifecycles![0]!.transitions[0]!.from.push('queued');
  const before = structuredClone(input);
  const result = generateOntologyTransitionDraft(input, options);
  assert.equal(result.config.runParams.sourceState1, 'queued');
  assert.ok(result.config.runSql.includes(':sourceState0, :sourceState1'));
  assert.deepEqual(input, before);
});

test('offline runner records input evidence and refuses to overwrite a reviewed output', () => {
  const directory = mkdtempSync(join(tmpdir(), 'ontology-transition-'));
  const input = join(directory, 'model.json');
  const settings = join(directory, 'options.json');
  const output = join(directory, 'fragment.json');
  try {
    writeFileSync(input, JSON.stringify(model()));
    writeFileSync(settings, JSON.stringify(options));
    const run = () =>
      spawnSync(
        process.execPath,
        ['--import', 'tsx', 'test/generateOntologyTransitionDraft.ts', input, settings, output],
        { cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8' },
      );
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    const bytes = readFileSync(output, 'utf8');
    const result = JSON.parse(bytes);
    assert.match(result.sourceSha256, /^[0-9a-f]{64}$/);
    assert.match(result.optionsSha256, /^[0-9a-f]{64}$/);
    assert.equal(result.runnable, false);
    assert.notEqual(run().status, 0);
    assert.equal(readFileSync(output, 'utf8'), bytes);
  } finally {
    for (const file of [input, settings, output]) {
      try {
        unlinkSync(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
    rmdirSync(directory);
  }
});
