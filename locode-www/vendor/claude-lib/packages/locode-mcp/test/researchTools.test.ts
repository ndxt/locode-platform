import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createNodeResearchSourceService } from '@local/claude-code-agent-runtime/node';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { createLocodeMcpServer } from '../src/server.js';
import { LocodeMultiApplicationRuntime } from '../src/multiApplicationRuntime.js';
import {
  LOCODE_RESEARCH_EXTRACT_TOOL_NAME,
  LOCODE_RESEARCH_READ_TOOL_NAME,
  LOCODE_RESEARCH_SEARCH_TOOL_NAME,
} from '../src/toolDefinitions.js';
import type { ResearchSourceScope } from '@local/claude-code-agent-core/browser';
import { artifactDiffDigest } from '../src/artifactDiff.js';

function fixture() {
  const scopes: ResearchSourceScope[] = [];
  const requests: string[] = [];
  let topUnit = 'tenant1';
  let applicationId = 'app1';
  let userCode = 'developer1';
  const factory = (scope: ResearchSourceScope) => {
    scopes.push(scope);
    return createNodeResearchSourceService({ scope, maxPageChars: 4 });
  };
  const fetchImpl: typeof fetch = async (url) => {
    const path = new URL(String(url)).pathname;
    requests.push(path);
    if (path.endsWith('/sys/auth/currentUser'))
      return Response.json({ code: 0, data: { userCode } });
    if (path.endsWith('/sys/auth/userTenants'))
      return Response.json({ code: 0, data: [{ topUnit }] });
    if (path.endsWith('/app/info'))
      return Response.json({ code: 0, data: [{ applicationId: 'app1', topUnit }] });
    return Response.json({ code: 0, data: { applicationId, topUnit, generation: '3' } });
  };
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://example.test',
    fetchImpl,
    researchSourceFactory: factory,
  });
  service.recordMcpHeartbeat = async () => undefined;
  return {
    service,
    scopes,
    requests,
    factory,
    fetchImpl,
    setTenant: (value: string) => {
      topUnit = value;
    },
    setApplication: (value: string) => {
      applicationId = value;
    },
    setUser: (value: string) => {
      userCode = value;
    },
  };
}

test('research tools freeze content, paginate and bind a source to trusted native tenant/session', async () => {
  const f = fixture();
  const host = { sessionId: 'host1' };
  const receipt = (await executeLocodeArtifactTool(
    f.service,
    LOCODE_RESEARCH_EXTRACT_TOOL_NAME,
    { applicationId: 'app1', document: { kind: 'text', text: 'abcdefghijkl', title: '原始需求' } },
    undefined,
    host,
  )) as { sourceId: string; contentHash: string };
  assert.deepEqual(f.scopes, [
    {
      applicationId: 'app1',
      topUnit: 'tenant1',
      sessionId: 'host1',
      ownerFingerprint: await artifactDiffDigest({ userCode: 'developer1' }),
    },
  ]);
  const page = (await executeLocodeArtifactTool(
    f.service,
    LOCODE_RESEARCH_READ_TOOL_NAME,
    { sourceId: receipt.sourceId, expectedHash: receipt.contentHash },
    undefined,
    host,
  )) as { content: string; nextCursor: string };
  assert.equal(page.content, 'abcd');
  const next = (await executeLocodeArtifactTool(
    f.service,
    LOCODE_RESEARCH_READ_TOOL_NAME,
    { sourceId: receipt.sourceId, cursor: page.nextCursor },
    undefined,
    host,
  )) as { content: string };
  assert.equal(next.content, 'efgh');
  f.setUser('developer2');
  await assert.rejects(
    executeLocodeArtifactTool(
      f.service,
      LOCODE_RESEARCH_READ_TOOL_NAME,
      { sourceId: receipt.sourceId },
      undefined,
      host,
    ),
    /not available in this scope/,
  );
  f.setUser('anonymous');
  await assert.rejects(
    executeLocodeArtifactTool(
      f.service,
      LOCODE_RESEARCH_READ_TOOL_NAME,
      { sourceId: receipt.sourceId },
      undefined,
      host,
    ),
    /authenticated native source owner/,
  );
  f.setUser('developer1');
  await assert.rejects(
    executeLocodeArtifactTool(
      f.service,
      LOCODE_RESEARCH_READ_TOOL_NAME,
      { sourceId: receipt.sourceId },
      undefined,
      { sessionId: 'host2' },
    ),
    /not available in this scope/,
  );
  f.setTenant('tenant2');
  await assert.rejects(
    executeLocodeArtifactTool(
      f.service,
      LOCODE_RESEARCH_READ_TOOL_NAME,
      { sourceId: receipt.sourceId },
      undefined,
      host,
    ),
    /not available in this scope/,
  );
});

test('public arguments cannot forge a tenant/session, and application mismatch precedes backend access', async () => {
  const f = fixture();
  for (const extra of [
    { topUnit: 'other' },
    { sessionId: 'other' },
    { ownerFingerprint: 'forged' },
    { scope: { applicationId: 'app1' } },
  ])
    await assert.rejects(
      executeLocodeArtifactTool(f.service, LOCODE_RESEARCH_EXTRACT_TOOL_NAME, {
        document: { kind: 'text', text: 'input' },
        ...extra,
      }),
      /LOCODE_TOOL_INPUT_INVALID/,
    );
  await assert.rejects(
    executeLocodeArtifactTool(f.service, LOCODE_RESEARCH_EXTRACT_TOOL_NAME, {
      applicationId: 'app2',
      document: { kind: 'text', text: 'input' },
    }),
    /does not match/,
  );
  assert.equal(f.requests.length, 0);
});

test('configured scope is not constructed when native application identity disagrees', async () => {
  const f = fixture();
  f.setApplication('app2');
  await assert.rejects(
    executeLocodeArtifactTool(f.service, LOCODE_RESEARCH_EXTRACT_TOOL_NAME, {
      document: { kind: 'text', text: 'input' },
    }),
    /native application/,
  );
  assert.equal(f.scopes.length, 0);
});

test('missing host providers and search configuration are explicit outcomes', async () => {
  const f = fixture();
  const search = (await executeLocodeArtifactTool(
    f.service,
    LOCODE_RESEARCH_SEARCH_TOOL_NAME,
    { query: '领域规范' },
    undefined,
    { sessionId: 'host1' },
  )) as { status: string; sources: unknown[] };
  assert.equal(search.status, 'not_configured');
  assert.deepEqual(search.sources, []);
  const noProvider = new LocodeArtifactService({ applicationId: 'app1' });
  await assert.rejects(
    noProvider.extractResearchSource({ kind: 'text', text: 'input' }),
    /not configured/,
  );
});

test('embedded research execution supplies its own runtime session identity', async () => {
  const f = fixture();
  const tool = createLocodeArtifactRuntimeTools(f.service).find(
    (entry) => entry.name === LOCODE_RESEARCH_EXTRACT_TOOL_NAME,
  )!;
  const run = tool.execute({ document: { kind: 'text', text: 'input' } }, {
    services: { sessionId: 'browser-session', abortSignal: new AbortController().signal },
  } as never);
  let result = await run.next();
  while (!result.done) result = await run.next();
  assert.equal(result.value!.isError, undefined);
  assert.equal(f.scopes[0]!.sessionId, 'browser-session');
  assert.equal(tool.effects!.external, 'read');
});

test('two actual MCP connections cannot read each other scoped source even with the same service/auth', async () => {
  const f = fixture();
  const pairs = await Promise.all(
    [1, 2].map(async (number) => {
      const server = createLocodeMcpServer(f.service);
      const client = new Client({ name: `research-${number}`, version: '1.0.0' });
      const [ct, st] = InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(st), client.connect(ct)]);
      return { server, client };
    }),
  );
  try {
    const extract = await pairs[0]!.client.callTool({
      name: LOCODE_RESEARCH_EXTRACT_TOOL_NAME,
      arguments: { document: { kind: 'text', text: 'connection1 source' } },
    });
    const receipt = (extract.structuredContent as { result: { sourceId: string } }).result;
    const read = await pairs[1]!.client.callTool({
      name: LOCODE_RESEARCH_READ_TOOL_NAME,
      arguments: { sourceId: receipt.sourceId },
    });
    assert.equal(read.isError, true);
    assert.match(JSON.stringify(read.content), /not available in this scope/);
    assert.notEqual(f.scopes[0]!.sessionId, f.scopes[1]!.sessionId);
  } finally {
    await Promise.all(pairs.flatMap((pair) => [pair.client.close(), pair.server.close()]));
  }
});

test('multi-application runtime passes the trusted transport scope to the shared service', async () => {
  const f = fixture();
  const runtime = new LocodeMultiApplicationRuntime({
    defaultApplicationId: 'app1',
    baseUrl: 'https://example.test',
    fetchImpl: f.fetchImpl,
    researchSourceFactory: f.factory,
  });
  const receipt = (await runtime.executeTool(
    LOCODE_RESEARCH_EXTRACT_TOOL_NAME,
    { applicationId: 'app1', document: { kind: 'text', text: 'material' } },
    undefined,
    { sessionId: 'multi1' },
  )) as { sourceId: string };
  const read = (await runtime.executeTool(
    LOCODE_RESEARCH_READ_TOOL_NAME,
    { applicationId: 'app1', sourceId: receipt.sourceId },
    undefined,
    { sessionId: 'multi1' },
  )) as { content: string };
  assert.equal(read.content, 'mate');
  assert.equal(f.scopes[0]!.sessionId, 'multi1');
});
