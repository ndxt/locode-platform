import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeBackendClient } from '../src/client.js';
import { SpecialtyTools } from '../src/specialtyTools.js';

function fixture(channel: string, actions: string[]) {
  const paths: string[] = [];
  const posts: { path: string; body: unknown }[] = [];
  const client = new LocodeBackendClient({
    baseUrl: 'http://127.0.0.1:8080',
    apiPrefix: '/apis',
    fetchImpl: async (input, init) => {
      const path = new URL(String(input)).pathname;
      paths.push(path);
      if (path === '/apis/specialty/capabilities') {
        assert.equal(init?.method, 'GET');
        assert.equal(init?.body, undefined);
      } else {
        assert.equal(init?.method, 'POST');
        posts.push({ path, body: JSON.parse(String(init?.body)) });
      }
      return Response.json({
        code: 0,
        data: path.endsWith('/capabilities') ? { channel, actions } : { total: 0 },
      });
    },
  });
  return { tools: new SpecialtyTools(client), paths, posts };
}
const prefix = 'mcp__locode_domain_knowledge__';
test('the platform MCP discovers knowledge globally and checks the live delegation again on call', async () => {
  const actions = ['read', 'search', 'source_register', 'release_withdraw'];
  const { tools, paths } = fixture('mcp', actions);
  const names = (await tools.list()).map((tool) => tool.name);
  assert.ok(names.includes(prefix + 'source_register'));
  assert.ok(!names.includes(prefix + 'release_withdraw'));
  await tools.call(prefix + 'source_register', {
    operationId: 'sample',
    locator: '第1款',
    permission: '仅准定位',
    allowExternalAgent: true,
  });
  assert.ok(paths.includes('/apis/specialty/source_register'));
  actions.splice(2);
  await assert.rejects(tools.call(prefix + 'source_register', {}));
  assert.deepEqual(paths, [
    '/apis/specialty/capabilities',
    '/apis/specialty/capabilities',
    '/apis/specialty/source_register',
    '/apis/specialty/capabilities',
  ]);
});
test('a platform web session cannot expose private candidates to an external agent', async () => {
  const { tools, paths } = fixture('web', ['read', 'candidate_list']);
  assert.deepEqual(
    (await tools.list()).map((tool) => tool.name),
    [prefix + 'read'],
  );
  await assert.rejects(tools.call(prefix + 'candidate_list', {}));
  assert.ok(!paths.includes('/apis/specialty/candidate_list'));
});

test('candidate history forwards status, time bounds and page controls', async () => {
  const { tools, posts } = fixture('mcp', ['candidate_list']);
  const name = prefix + 'candidate_list';
  const filters = {
    status: 'published',
    updatedFrom: 1795449600000,
    updatedBefore: 1795536000000,
    offset: 30,
    limit: 30,
  };
  await tools.call(name, filters);
  for (const invalid of [
    { status: 'pending' },
    { updatedFrom: '2026-11-24' },
    { limit: 201 },
    { offset: -1 },
  ]) {
    await assert.rejects(tools.call(name, invalid));
  }
  assert.deepEqual(posts, [{ path: '/apis/specialty/candidate_list', body: filters }]);
});

test('knowledge search forwards clause, source region and cursor to the public service', async () => {
  const { tools, posts } = fixture('mcp', ['search', 'read']);
  const name = prefix + 'search';
  const filters = {
    documentNumber: 'GB/T 44890-2024',
    sourceRef: 'example.guide@1.0.0#approval',
    sourceRole: 'transition',
    sourceSubject: '在办申请',
    sourceMatchMode: 'strict',
    clause: '8.2.2',
    sourceRegion: '江苏省/南京市',
    limit: 20,
  };
  const next = { ...filters, cursor: 'f41aa979-3a79-4e50-8d7a-7e6a92d0e061' };
  await tools.call(name, filters);
  await tools.call(name, next);
  const current = { entryId: 'example.acceptance' };
  await tools.call(prefix + 'read', current);
  await assert.rejects(tools.call(name, { history: true }));
  await assert.rejects(tools.call(name, { sourceMatchMode: 'nearby' }));
  await assert.rejects(tools.call(prefix + 'read', { ref: 'example.acceptance@1.0.0' }));
  await assert.rejects(tools.call(prefix + 'read', { entryId: 'example.acceptance@1.0.0' }));
  assert.deepEqual(posts, [
    { path: '/apis/specialty/search', body: filters },
    { path: '/apis/specialty/search', body: next },
    { path: '/apis/specialty/read', body: current },
  ]);
});

test('knowledge search and candidate edits forward the structured customer classification', async () => {
  const { tools, posts } = fixture('mcp', ['search', 'candidate_update']);
  const filters = {
    industry: 'water-utility',
    dateFrom: '2026-01-01',
    dateTo: '2026-03-31',
    customerType: 'enterprise',
    customerOwnership: 'state-owned',
    customerSize: 'sme',
  };
  await tools.call(prefix + 'search', filters);
  await assert.rejects(tools.call(prefix + 'search', { customerType: 'state-owned' }), /allowed/);

  const entry = {
    schemaVersion: '1',
    entryId: 'fixture',
    version: '1.0.0',
    kind: 'term',
    title: '案例',
    summary: '案例',
    bodyMarkdown: '案例',
    aliases: [],
    tags: { industry: ['water-utility'], business: ['maintenance'] },
    applicability: { conditions: [], exceptions: [], validity: { mode: 'reference' } },
    details: {},
    generationTargets: ['requirement'],
    generationGuidance: {},
    sourceRefs: [
      {
        ref: 'example.guide@1.0.0',
        anchor: 'approval',
        supports: ['/summary'],
        claim: '受理时核对申请主体。',
        role: 'primary',
        subjects: ['申请主体'],
        validity: { mode: 'reference' },
      },
    ],
    relations: [],
    openQuestions: [],
  };
  const revision = { candidateId: 'fixture', expectedRevision: 1, operationId: 'test' };
  await tools.call(prefix + 'candidate_update', { ...revision, entry });
  for (const invalid of [
    { subjects: [] },
    { role: 'other' },
    { claim: '' },
    { supports: ['summary'] },
    { validity: { mode: 'period' } },
    { validity: { mode: 'unknown', from: '2025-01-01' } },
  ]) {
    await assert.rejects(
      tools.call(prefix + 'candidate_update', {
        ...revision,
        entry: { ...entry, sourceRefs: [{ ...entry.sourceRefs[0], ...invalid }] },
      }),
    );
  }
  const classified = {
    ...entry,
    customerContext: { organizationType: 'enterprise', ownership: 'state-owned', size: 'sme' },
  };
  await tools.call(prefix + 'candidate_update', { ...revision, entry: classified });
  await assert.rejects(
    tools.call(prefix + 'candidate_update', {
      ...revision,
      entry: { ...classified, customerContext: { organizationType: 'government', size: 'sme' } },
    }),
    /schema is false/,
  );
  assert.deepEqual(posts, [
    { path: '/apis/specialty/search', body: filters },
    { path: '/apis/specialty/candidate_update', body: { ...revision, entry } },
    { path: '/apis/specialty/candidate_update', body: { ...revision, entry: classified } },
  ]);
});

test('unnumbered official source identity requires issuer, title, date and official location', async () => {
  const { tools, posts } = fixture('mcp', ['candidate_update']);
  const revision = { candidateId: 'fixture', expectedRevision: 1, operationId: 'id' };
  const source = {
    schemaVersion: '1',
    sourceId: 'public.notice',
    version: '1.0.0',
    sourceKind: 'policy',
    title: '公开通知',
    issuer: '发布机关',
    publishedOn: '2026-01-01',
    officialUrl: 'https://gov.example/notice',
    documentNumberStatus: 'unnumbered',
    anchors: [{ id: 'start', locator: '第一段' }],
  };
  const call = (card: unknown) =>
    tools.call(prefix + 'candidate_update', { ...revision, sources: [card] });
  await call(source);
  await assert.rejects(call({ ...source, documentNumber: '2026-01' }));
  await assert.rejects(call({ ...source, sourceKind: 'standard' }));
  const { issuer, ...incomplete } = source;
  assert.ok(issuer);
  await assert.rejects(call(incomplete));
  assert.equal(posts.length, 1);
});

test('editors can delete a specific candidate revision while the delegation is active', async () => {
  const actions = ['candidate_delete'];
  const { tools, posts } = fixture('mcp', actions);
  const [deletion] = await tools.list();
  assert.equal(deletion.name, prefix + 'candidate_delete');
  assert.equal(deletion.annotations?.destructiveHint, true);
  const body = { candidateId: 'sample', expectedRevision: 2, operationId: 'delete-sample' };
  await assert.rejects(tools.call(deletion.name, { ...body, expectedRevision: 0 }), /must be >= 1/);
  await tools.call(deletion.name, body);
  actions.length = 0;
  await assert.rejects(tools.call(deletion.name, body), /not available/);
  assert.deepEqual(posts, [{ path: '/apis/specialty/candidate_delete', body }]);
});

test('batch publication posts the ordered candidate selections once and checks the live delegation', async () => {
  const action = 'release_publish_batch';
  const actions = [action];
  const { tools, posts } = fixture('mcp', actions);
  const publish = prefix + action;
  assert.deepEqual(
    (await tools.list()).map((tool) => tool.name),
    [publish],
  );
  const first = { candidateId: 'new', expectedRevision: 1, contentHash: 'a'.repeat(64) };
  const next = { candidateId: 'revised', expectedRevision: 3, contentHash: 'b'.repeat(64) };
  const body = { operationId: 'document-import', items: [next, first] };
  const fullBatch = Array.from({ length: 125 }, (_, i) => ({ ...first, candidateId: String(i) }));
  for (const items of [
    [],
    [first, first],
    [first, { ...first, expectedRevision: 2 }],
    [{ candidateId: 'missing-hash', expectedRevision: 1 }],
    [{ ...next, expectedRevision: 0 }],
    [{ ...next, contentHash: 'unverified' }],
    [{ ...first, entry: {} }],
  ]) {
    await assert.rejects(tools.call(publish, { ...body, items }));
  }
  await assert.rejects(tools.call(publish, { items: body.items }));
  await tools.call(publish, body);
  const fullDocument = { operationId: 'full-document', items: fullBatch };
  await tools.call(publish, fullDocument);
  actions.length = 0;
  await assert.rejects(tools.call(publish, body), /not available/);
  assert.deepEqual(
    posts,
    [body, fullDocument].map((body) => ({ path: '/apis/specialty/' + action, body })),
  );
});

test('direct publication forwards the selected revision and exact content hash under a publishing delegation', async () => {
  const actions = ['release_publish', 'release_withdraw'];
  const { tools, posts } = fixture('mcp', actions);
  assert.deepEqual(
    (await tools.list()).map((tool) => tool.name),
    [prefix + 'release_publish'],
  );
  const publish = prefix + 'release_publish';
  const revision = { candidateId: 'sample', expectedRevision: 3, operationId: 'publish-sample' };
  await assert.rejects(tools.call(publish, revision), /contentHash/);
  await assert.rejects(tools.call(publish, { ...revision, contentHash: 'abc' }), /pattern/);
  const body = { ...revision, contentHash: 'c'.repeat(64) };
  await tools.call(publish, body);
  actions.length = 0;
  await assert.rejects(tools.call(publish, body), /not available/);
  assert.deepEqual(posts, [{ path: '/apis/specialty/release_publish', body }]);
});

test('bulk source region publication uses fixed refs and hashes', async () => {
  const name = prefix + 'entry_source_region_publish';
  const { tools, posts } = fixture('mcp', ['entry_source_region_publish']);
  assert.deepEqual(
    (await tools.list()).map((tool) => tool.name),
    [name],
  );
  const body = {
    operationId: 'source-region-1',
    sourceRegion: '江苏省/南京市',
    entries: [{ ref: 'sample.approval@1.0.0', expectedHash: 'a'.repeat(64) }],
  };
  await tools.call(name, body);
  await assert.rejects(tools.call(name, { ...body, entries: [] }));
  assert.deepEqual(posts, [{ path: '/apis/specialty/entry_source_region_publish', body }]);
});
