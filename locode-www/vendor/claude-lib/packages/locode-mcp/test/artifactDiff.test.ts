import assert from 'node:assert/strict';
import test from 'node:test';
import { artifactDiffDigest, projectArtifactDiff } from '../src/artifactDiff.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { LOCODE_ARTIFACT_DIFF_TOOL_NAME } from '../src/toolDefinitions.js';

test('diff retains false, zero and null while bounding long strings and nested values', () => {
  const result = projectArtifactDiff(
    { enabled: true, count: 1, nullable: 'before', text: 'old', removed: false },
    {
      enabled: false,
      count: 0,
      nullable: null,
      text: 'x'.repeat(200_000),
      nested: { payload: 'private-large-body'.repeat(10_000) },
    },
    0,
    25,
  );
  assert.equal(result.changePage.total, 6);
  assert.equal(result.changePage.nextOffset, null);
  const byPath = new Map(result.changes.map((change) => [change.path, change]));
  assert.deepEqual(byPath.get('$.enabled')?.afterValue, { kind: 'boolean', value: false });
  assert.deepEqual(byPath.get('$.count')?.afterValue, { kind: 'number', value: 0 });
  assert.deepEqual(byPath.get('$.nullable')?.afterValue, { kind: 'null', value: null });
  assert.equal(byPath.get('$.removed')?.type, 'removed');
  assert.equal(byPath.get('$.text')?.afterValue?.length, 200_000);
  assert.equal(byPath.get('$.text')?.afterValue?.preview?.length, 160);
  assert.equal(byPath.get('$.text')?.afterValue?.truncated, true);
  assert.equal(byPath.get('$.nested')?.afterValue?.kind, 'object');
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 1500);
  assert.doesNotMatch(JSON.stringify(result), /private-large-body/);
  assert.equal('after' in byPath.get('$.nested')!, false);
});

test('diff counts all 503 changes beyond the old silent 200 cap; all pages have complete paths', () => {
  const before = Object.fromEntries(Array.from({ length: 503 }, (_, i) => [`field_${i}`, i]));
  const after = Object.fromEntries(Array.from({ length: 503 }, (_, i) => [`field_${i}`, i + 1]));
  const paths: string[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const page = projectArtifactDiff(before, after, offset, 25);
    assert.equal(page.changePage.total, 503);
    assert.ok(page.changes.length <= 25);
    paths.push(...page.changes.map((change) => change.path));
    offset = page.changePage.nextOffset;
  }
  assert.equal(new Set(paths).size, 503);
  assert.equal(paths.length, 503);
  const tail = projectArtifactDiff(before, after, 900, 25);
  assert.equal(tail.changed, true);
  assert.equal(tail.changes.length, 0);
  assert.equal(tail.changePage.total, 503);
  assert.equal(tail.changePage.nextOffset, null);
});

test('container kind changes are observable; canonical digests ignore object key order', async () => {
  const result = projectArtifactDiff([1], { 0: 1 }, 0, 25);
  assert.equal(result.changed, true);
  assert.equal(result.changes[0]?.beforeValue?.kind, 'array');
  assert.equal(result.changes[0]?.afterValue?.kind, 'object');
  assert.equal(
    await artifactDiffDigest({ b: 2, a: [false, null] }),
    await artifactDiffDigest({ a: [false, null], b: 2 }),
  );
  assert.notEqual(
    await artifactDiffDigest({ a: [false, null] }),
    await artifactDiffDigest({ a: [null, false] }),
  );
});

test('workflow diffs only attach unambiguous top-level element IDs', () => {
  const first = { id: 'first', properties: { label: 'one' } };
  const second = { id: 'second', properties: { label: 'two' } };
  const from = { nodes: [first, second], edges: [{ id: 'removed' }] };
  const to = { nodes: [second, first, { id: 'added' }], edges: [] };
  const { changes } = projectArtifactDiff(from, to, 0, 25, 'flow');
  assert.deepEqual(
    changes.filter((change) => change.elementId).map(({ path, elementId }) => [path, elementId]),
    [
      ['$.edges[0]', 'removed'],
      ['$.nodes[2]', 'added'],
    ],
  );
  assert.ok(changes.some(({ path }) => path === '$.nodes[0].properties.label'));
  assert.ok(projectArtifactDiff(from, to, 0, 25, 'api').changes.every((c) => !c.elementId));
});

function fixture() {
  let current: Record<string, unknown> = Object.fromEntries(
    Array.from({ length: 40 }, (_, i) => [`p${i}`, i]),
  );
  let reads = 0;
  let failure = false;
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    fetchImpl: async () => {
      throw new Error('No native write or network request expected.');
    },
  });
  service.readFile = async () => {
    reads++;
    if (failure)
      throw Object.assign(new Error('secret-business-body'), {
        name: 'LocodeBackendError',
        httpStatus: 503,
        businessCode: 701,
      });
    return { ref: { fileId: 'api1', docType: 'api', raw: {} }, content: current };
  };
  const artifacts = [
    {
      docType: 'api' as const,
      fileId: 'api1',
      content: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`p${i}`, i + 1])),
    },
  ];
  return {
    service,
    artifacts,
    reads: () => reads,
    change: () => {
      current = { ...current, extra: 'new' };
    },
    fail: () => {
      failure = true;
    },
  };
}

test('service and shared tool handler page a frozen base/proposal and reject either content changing', async () => {
  const f = fixture();
  const [first] = await f.service.diffArtifacts({ artifacts: f.artifacts });
  assert.ok(first?.snapshot.baseDigest);
  assert.equal(first.changePage.total, 40);
  assert.equal(first.changePage.returned, 25);
  const expectedSnapshots = [
    { baseDigest: first.snapshot.baseDigest, proposedDigest: first.snapshot.proposedDigest },
  ];
  const result = (await executeLocodeArtifactTool(f.service, LOCODE_ARTIFACT_DIFF_TOOL_NAME, {
    artifacts: f.artifacts,
    offset: 25,
    limit: 10,
    expectedSnapshots,
  })) as (typeof first)[];
  assert.equal(result[0]?.changePage.offset, 25);
  assert.equal(result[0]?.changePage.returned, 10);
  assert.equal(result[0]?.changePage.nextOffset, 35);
  await assert.rejects(
    f.service.diffArtifacts({
      artifacts: [{ ...f.artifacts[0]!, content: { different: true } }],
      offset: 25,
      expectedSnapshots,
    }),
    /snapshot changed/,
  );
  f.change();
  await assert.rejects(
    f.service.diffArtifacts({ artifacts: f.artifacts, offset: 25, expectedSnapshots }),
    /snapshot changed/,
  );
});

test('invalid paging and missing snapshot fail before baseline IO', async () => {
  const f = fixture();
  for (const input of [
    { offset: 1 },
    { offset: -1 },
    { limit: 0 },
    { limit: 101 },
    { offset: 0.5 },
    { offset: 1, expectedSnapshots: [] },
  ]) {
    await assert.rejects(f.service.diffArtifacts({ artifacts: f.artifacts, ...input }));
  }
  assert.equal(f.reads(), 0);
});

test('unavailable baseline never echoes a proposed root, infers new identity or reports no changes', async () => {
  const f = fixture();
  f.fail();
  const [result] = await f.service.diffArtifacts({ artifacts: f.artifacts });
  assert.equal(result?.baseReadback, 'unavailable');
  assert.equal(result?.operation, 'unknown');
  assert.equal(result?.changed, null);
  assert.equal(result?.snapshot.baseDigest, null);
  assert.equal(result?.changePage.total, null);
  assert.deepEqual(result?.changes, []);
  assert.deepEqual(result?.readError, {
    name: 'LocodeBackendError',
    httpStatus: 503,
    businessCode: 701,
  });
  assert.doesNotMatch(JSON.stringify(result), /secret-business-body/);
  await assert.rejects(
    f.service.diffArtifacts({
      artifacts: f.artifacts,
      offset: 25,
      expectedSnapshots: [{ baseDigest: 'a'.repeat(64), proposedDigest: 'b'.repeat(64) }],
    }),
    /base readback is unavailable/,
  );
});
