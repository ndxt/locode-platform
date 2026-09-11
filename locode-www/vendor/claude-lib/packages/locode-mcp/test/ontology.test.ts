import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import {
  LOCODE_ARTIFACT_TOOLS,
  resolveLocodeToolWireName,
  LOCODE_ONTOLOGY_SCHEMA_TOOL_NAME as SCHEMA,
  LOCODE_ONTOLOGY_SCOPE_TOOL_NAME as SCOPE,
  LOCODE_ONTOLOGY_CANDIDATES_TOOL_NAME as CANDIDATES,
  LOCODE_ONTOLOGY_SUMMARY_TOOL_NAME as SUMMARY,
  LOCODE_ONTOLOGY_NEIGHBORHOOD_TOOL_NAME as NEIGHBORHOOD,
  LOCODE_ONTOLOGY_ACTION_PREVIEW_TOOL_NAME as ACTION_PREVIEW,
} from '../src/toolDefinitions.js';

function fixture() {
  const requests: URL[] = [];
  const payload = { ontologyId: 'scope/id', version: 3, objects: [], truncated: false };
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    moduleId: 'module1',
    baseUrl: 'https://locode.example',
    apiPrefix: '/apis',
    fetchImpl: async (url, init) => {
      requests.push(new URL(String(url)));
      assert.equal(init?.method ?? 'GET', 'GET');
      return new Response(JSON.stringify({ code: 0, data: payload }), {
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  return { service, requests, payload };
}

test('candidate discovery shares internal and external pagination and cannot change application scope', async () => {
  const { service, requests } = fixture();
  for (const name of [CANDIDATES, resolveLocodeToolWireName(CANDIDATES)]) {
    await executeLocodeArtifactTool(service, name, { moduleId: 'm/1', offset: 2, limit: 3 });
  }
  assert.equal(requests.length, 2);
  for (const url of requests) {
    assert.equal(url.pathname, '/apis/app/ontology/candidates/app1/m%2F1');
    assert.equal(url.searchParams.get('offset'), '2');
    assert.equal(url.searchParams.get('limit'), '3');
  }
  await assert.rejects(executeLocodeArtifactTool(service, CANDIDATES, { offset: -1 }));
  await assert.rejects(executeLocodeArtifactTool(service, CANDIDATES, { limit: 201 }));
  assert.equal(requests.length, 2);
});

test('action preview forwards literal input and preserves blocked execution for internal and wire names', async () => {
  const requests: string[] = [];
  const payload = { executable: false, checks: { parameters: 'passed', preconditions: 'not-evaluated' } };
  const service = new LocodeArtifactService({ applicationId: 'app', baseUrl: 'https://locode.example',
    fetchImpl: async (url, init) => {
      requests.push(String(url));
      assert.equal(init?.method, 'POST');
      assert.deepEqual(JSON.parse(String(init?.body)), { text: '${notEvaluated}' });
      assert.equal(new URL(String(url)).searchParams.get('expectedVersion'), '2');
      return new Response(JSON.stringify({ code: 0, data: payload }), { headers: { 'Content-Type': 'application/json' } });
    },
  });
  const args = { ontologyId: 'scope/id', actionId: 'review', expectedVersion: 2, parameters: { text: '${notEvaluated}' } };
  for (const name of [ACTION_PREVIEW, resolveLocodeToolWireName(ACTION_PREVIEW)]) {
    assert.deepEqual(await executeLocodeArtifactTool(service, name, args), payload);
  }
  const runtime = createLocodeArtifactRuntimeTools(service).find(tool => tool.name === ACTION_PREVIEW)!;
  assert.deepEqual(runtime.effects, { workspace: 'none', external: 'read' });
  const iterator = runtime.execute(args, { toolUseId: 'preview', services: { sessionId: 'preview',
    permissionChannel: { async *request() { throw new Error('Preview must not request write permission'); } },
  } } as never);
  let step = await iterator.next();
  while (!step.done) step = await iterator.next();
  assert.deepEqual(step.value.data, payload);
  assert.ok(requests[0]?.includes('/runtime/scope%2Fid/actions/review/preview'));
  for (const invalid of [{ ...args, expectedVersion: 0 }, { ...args, parameters: [] }, { ...args, expectedVersion: '2' }]) {
    await assert.rejects(executeLocodeArtifactTool(service, ACTION_PREVIEW, invalid));
  }
  assert.equal(requests.length, 3);
});

test('ontology schema reads the canonical backend contract without application input', async () => {
  const { service, requests, payload } = fixture();
  const result = await executeLocodeArtifactTool(service, SCHEMA, {});
  assert.deepEqual(result, payload);
  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.pathname, '/apis/app/ontology/meta/schema');
});

test('reviewed generation context uses a separate developer endpoint within configured application', async () => {
  const { service, requests, payload } = fixture();
  assert.deepEqual(await service.getOntologyGenerationContext('module/one'), payload);
  assert.equal(requests[0]?.pathname, '/apis/app/ontology/draft/generation-context/app1/module%2Fone');
});

test('ontology scope defaults to the embedded module and remains inside the configured application', async () => {
  const { service, requests, payload } = fixture();
  const result = await executeLocodeArtifactTool(service, SCOPE, {});
  assert.deepEqual(result, payload);
  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.pathname, '/apis/app/ontology/context/scope/app1/module1');

  await executeLocodeArtifactTool(service, SCOPE, { moduleId: 'module/other' });
  assert.equal(requests[1]?.pathname, '/apis/app/ontology/context/scope/app1/module%2Fother');
});

test('ontology scope fails closed when neither input nor host provides a module', async () => {
  let requests = 0;
  const unscoped = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    fetchImpl: async () => {
      requests++;
      return new Response('{}');
    },
  });
  await assert.rejects(executeLocodeArtifactTool(unscoped, SCOPE, {}), /moduleId is required/);
  assert.equal(requests, 0);
});

test('ontology scope forwards pagination for internal and external names and rejects invalid bounds', async () => {
  const { service, requests } = fixture();
  for (const name of [SCOPE, resolveLocodeToolWireName(SCOPE)]) {
    await executeLocodeArtifactTool(service, name, { offset: 50, limit: 25 });
    assert.equal(requests.at(-1)?.searchParams.get('offset'), '50');
    assert.equal(requests.at(-1)?.searchParams.get('limit'), '25');
    const count = requests.length;
    for (const input of [
      { offset: -1 },
      { offset: 1.5 },
      { offset: '2' },
      { offset: 2147483648 },
      { limit: 0 },
      { limit: 201 },
      { limit: null },
    ]) {
      await assert.rejects(executeLocodeArtifactTool(service, name, input), /offset|limit/);
    }
    assert.equal(requests.length, count);
  }
});

test('ontology scope rejects malformed explicit modules instead of using the host module', async () => {
  const { service, requests } = fixture();
  for (const moduleId of ['', '  ', null, 7, false, [], {}]) {
    for (const name of [SCOPE, resolveLocodeToolWireName(SCOPE)]) {
      await assert.rejects(executeLocodeArtifactTool(service, name, { moduleId }), /moduleId/);
    }
  }
  assert.equal(requests.length, 0);
});

test('ontology summary forwards encoded search and budget, preserving backend metadata', async () => {
  const { service, requests, payload } = fixture();
  const result = await executeLocodeArtifactTool(service, SUMMARY, {
    ontologyId: 'scope/id',
    keyword: '  travel & approval  ',
    limit: 12,
    offset: 8,
  });
  assert.deepEqual(result, payload);
  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.pathname, '/apis/app/ontology/context/summary/scope%2Fid');
  assert.equal(requests[0]?.searchParams.get('keyword'), 'travel & approval');
  assert.equal(requests[0]?.searchParams.get('limit'), '12');
  assert.equal(requests[0]?.searchParams.get('offset'), '8');
});

test('ontology neighborhood forwards depth and limit; omitted options retain defaults', async () => {
  const { service, requests } = fixture();
  await executeLocodeArtifactTool(service, NEIGHBORHOOD, {
    ontologyId: 'scope/id',
    objectId: 'order/id',
    depth: 2,
    limit: 7,
  });
  assert.equal(
    requests[0]?.pathname,
    '/apis/app/ontology/context/neighborhood/scope%2Fid/order%2Fid',
  );
  assert.equal(requests[0]?.searchParams.get('depth'), '2');
  assert.equal(requests[0]?.searchParams.get('limit'), '7');
  await executeLocodeArtifactTool(service, SUMMARY, { ontologyId: 'scope/id' });
  assert.equal(requests[1]?.search, '');
});

test('invalid ontology options are rejected before network access', async () => {
  const { service, requests } = fixture();
  for (const offset of [-1, 0.5, '2', null, 2147483648]) {
    await assert.rejects(
      executeLocodeArtifactTool(service, SUMMARY, { ontologyId: 'id', offset }),
      /offset/,
    );
  }
  for (const limit of [0, -1, 201, 1.5, '10', null]) {
    await assert.rejects(
      executeLocodeArtifactTool(service, SUMMARY, { ontologyId: 'id', limit }),
      /limit/,
    );
  }
  await assert.rejects(
    executeLocodeArtifactTool(service, SUMMARY, { ontologyId: 'id', keyword: 7 }),
    /keyword/,
  );
  for (const depth of [0, 3, 1.5, '2', null]) {
    await assert.rejects(
      executeLocodeArtifactTool(service, NEIGHBORHOOD, {
        ontologyId: 'id',
        objectId: 'object',
        depth,
      }),
      /depth/,
    );
  }
  assert.equal(requests.length, 0);
});

test('ontology discovery schemas advertise the supported options', () => {
  const summary = LOCODE_ARTIFACT_TOOLS.find(
    (tool) => tool.name === resolveLocodeToolWireName(SUMMARY),
  )!;
  const neighborhood = LOCODE_ARTIFACT_TOOLS.find(
    (tool) => tool.name === resolveLocodeToolWireName(NEIGHBORHOOD),
  )!;
  const summarySchema = summary.inputSchema as { properties: Record<string, unknown> };
  const neighborhoodSchema = neighborhood.inputSchema as { properties: Record<string, unknown> };
  assert.ok(summarySchema.properties.keyword);
  assert.ok(summarySchema.properties.limit);
  assert.ok(summarySchema.properties.offset);
  assert.ok(neighborhoodSchema.properties.depth);
  assert.ok(neighborhoodSchema.properties.limit);
});

test('browser runtime and external MCP share ontology results without write effects', async () => {
  const { service } = fixture();
  let refreshes = 0;
  const tools = createLocodeArtifactRuntimeTools(service, {
    refreshWorkspace: () => {
      refreshes++;
    },
  });
  for (const [name, input] of [
    [SCHEMA, {}],
    [SCOPE, {}],
    [SUMMARY, { ontologyId: 'scope/id', keyword: 'travel', limit: 4 }],
    [NEIGHBORHOOD, { ontologyId: 'scope/id', objectId: 'order', depth: 2, limit: 4 }],
  ] as const) {
    const tool = tools.find((candidate) => candidate.name === name)!;
    assert.deepEqual(tool.effects, { workspace: 'none', external: 'read' });
    const expected = await executeLocodeArtifactTool(
      service,
      resolveLocodeToolWireName(name),
      input,
    );
    const iterator = tool.execute(input, {
      toolUseId: 'ontology-test',
      services: {
        sessionId: 'ontology-test',
        currentDirectory: '',
        permissionChannel: {
          async *request() {
            throw new Error('Read-only discovery must not request write approval');
          },
        },
      },
    } as never);
    let step = await iterator.next();
    while (!step.done) step = await iterator.next();
    assert.equal(step.value.isError, undefined);
    assert.deepEqual(step.value.data, expected);
  }
  assert.equal(refreshes, 0);
});
