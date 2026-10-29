import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { createLocodeMcpServer } from '../src/server.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { RuntimeMessage } from '../../core/src/protocol/events.js';
import { projectResourceMessages } from '../../core/src/runtime/resourceProjection.js';
import {
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_FILE_READ_TOOL_NAME,
  LOCODE_FILE_SEARCH_TOOL_NAME,
  resolveLocodeToolWireName,
} from '../src/toolDefinitions.js';

function fixture() {
  const body = 'PRIVATE-DRAFT-BODY '.repeat(1000);
  const context = {
    application: {
      applicationId: 'app',
      appName: 'App',
      raw: { applicationDesc: 'Requirements', irrelevant: body },
    },
    modules: Array.from({ length: 103 }, (_, i) => ({
      moduleId: `m${String(i).padStart(3, '0')}`,
      applicationId: 'app',
      moduleName: `Module ${i}`,
      raw: { moduleDesc: `Requirement ${i}`, irrelevant: body },
    })),
    artifacts: Array.from({ length: 203 }, (_, i) => ({
      fileId: `f${String(i).padStart(3, '0')}`,
      docType: 'api' as const,
      name: `API ${i}`,
      path: `apis/${i}.api.json`,
      moduleId: 'm000',
      routeUrl: `/api/${i}`,
      raw: { body },
    })).reverse(),
    defaultModuleIds: { api: 'app_common' },
    skills: ['locode', 'locode-api'],
    skillBundle: { bundleVersion: 'v1', skills: [], nativeInstallation: { irrelevant: body } },
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    baseUrl: 'https://locode.invalid',
    applicationId: 'app',
    authToken: 'test',
    fetchImpl: async () => {
      throw new Error('Catalog projection must not make unrelated backend requests.');
    },
  });
  let reads = 0;
  service.getContext = async () => {
    reads++;
    return context;
  };
  // Keep the real per-request client scope while retaining this fixture's explicit native reads.
  const withRequestSignal = service.withRequestSignal.bind(service);
  service.withRequestSignal = (signal) => {
    const scoped = withRequestSignal(signal);
    scoped.getContext = service.getContext;
    if (Object.hasOwn(service, 'readFile')) scoped.readFile = service.readFile;
    return scoped;
  };
  return { service, context, reads: () => reads };
}

test('default context omits raw bodies without losing scope counts and discovery routes', async () => {
  const { service, context } = fixture();
  const result = (await executeLocodeArtifactTool(
    service,
    LOCODE_CONTEXT_GET_TOOL_NAME,
    {},
  )) as any;
  assert.equal(result.artifactCounts.total, 203);
  assert.equal(result.artifactCounts.byType.api, 203);
  assert.equal(result.modulePage.total, 103);
  assert.equal(result.modulePage.nextOffset, 50);
  assert.equal(result.application.hasDescription, true);
  assert.equal(result.defaultModuleIds.api, 'app_common');
  assert.match(result.discovery, /file_search.*file_read/);
  assert.ok(!JSON.stringify(result).includes('PRIVATE-DRAFT-BODY'));
  assert.ok(JSON.stringify(result).length < JSON.stringify(context).length * 0.1);
  assert.equal(context.artifacts[0]!.raw.body.length, 19000);
});

test('exact module and query/type filters intersect before sorting and pagination', async () => {
  const { service, context } = fixture();
  for (const artifact of context.artifacts)
    artifact.moduleId = Number(artifact.fileId.slice(1)) % 2 === 0 ? 'm000' : 'm001';
  const first = await service.searchFiles({
    moduleId: 'm000',
    query: 'API 20',
    docType: 'api',
    limit: 1,
  });
  assert.equal(first.moduleId, 'm000');
  assert.equal(first.total, 3);
  assert.deepEqual(
    first.results.map((r) => r.fileId),
    ['f020'],
  );
  assert.equal(first.nextOffset, 1);
  const next = (await executeLocodeArtifactTool(service, LOCODE_FILE_SEARCH_TOOL_NAME, {
    moduleId: 'm000',
    query: 'API 20',
    docType: 'api',
    limit: 1,
    offset: first.nextOffset,
  })) as typeof first;
  assert.deepEqual(
    next.results.map((r) => r.fileId),
    ['f200'],
  );
  assert.equal(next.total, 3);
  assert.equal(next.hasMore, true);
  assert.equal(next.nextOffset, 2);
  const last = await service.searchFiles({
    moduleId: 'm000',
    query: 'API 20',
    docType: 'api',
    limit: 1,
    offset: next.nextOffset!,
  });
  assert.deepEqual(
    last.results.map((r) => r.fileId),
    ['f202'],
  );
  assert.equal(last.total, 3);
  assert.equal(last.nextOffset, null);
  assert.equal((await service.searchFiles({ moduleId: 'm001', query: 'API 20' })).total, 1);
  assert.equal((await service.searchFiles({ moduleId: 'm000', docType: 'page' })).total, 0);
  assert.equal((await service.searchFiles({ moduleId: 'm00', query: 'API' })).total, 0);
  assert.equal((await service.searchFiles({ moduleId: ' m000 ', query: 'API' })).total, 0);
  assert.equal(
    (await service.searchFiles({ moduleId: 'other-app-module', query: 'API' })).total,
    0,
  );
  assert.equal((await service.searchFiles({ query: 'API 20' })).total, 4);
});

test('blank or malformed module selectors fail before catalog reads', async () => {
  const { service, reads } = fixture();
  for (const moduleId of ['', '  ', 7, null]) {
    await assert.rejects(
      executeLocodeArtifactTool(service, LOCODE_FILE_SEARCH_TOOL_NAME, { moduleId }),
      /moduleId|type|string|pattern/,
    );
    await assert.rejects(service.searchFiles({ moduleId } as never), /moduleId/);
  }
  assert.equal(reads(), 0);
});

test('embedded RuntimeTool and public MCP SDK transport preserve the same exact module search contract', async () => {
  const { service, context, reads } = fixture();
  context.artifacts[0]!.moduleId = 'm001';
  service.recordMcpHeartbeat = async () => {};
  service.recordMcpActivity = async () => undefined;
  const runtimeTool = createLocodeArtifactRuntimeTools(service).find(
    (tool) => tool.name === LOCODE_FILE_SEARCH_TOOL_NAME,
  )!;
  const input = { applicationId: 'app', moduleId: 'm001', query: 'API 202', docType: 'api' };
  const iterator = runtimeTool.execute(input, {
    toolUseId: 'search',
    agentId: 'test',
    services: { abortSignal: new AbortController().signal, sessionId: 'test' },
  } as never);
  let step = await iterator.next();
  while (!step.done) step = await iterator.next();
  assert.equal(step.value.isError, undefined);
  const server = createLocodeMcpServer(service);
  const client = new Client({ name: 'module-search', version: '1' }, { capabilities: {} });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  try {
    const wireName = resolveLocodeToolWireName(LOCODE_FILE_SEARCH_TOOL_NAME);
    const advertised = (await client.listTools()).tools.find((tool) => tool.name === wireName)!;
    assert.deepEqual(advertised.inputSchema, runtimeTool.inputSchema);
    assert.equal(advertised.inputSchema.properties?.moduleId.minLength, 1);
    const publicResult = await client.callTool({ name: wireName, arguments: input });
    assert.equal(publicResult.isError, undefined);
    const result = (publicResult.structuredContent as { result: unknown }).result;
    assert.deepEqual(result, step.value.data);
    assert.deepEqual(
      (result as any).results.map((r: any) => r.fileId),
      ['f202'],
    );
    const before = reads();
    const wrongApp = await client.callTool({
      name: wireName,
      arguments: { ...input, applicationId: 'foreign-app' },
    });
    assert.equal(wrongApp.isError, true);
    assert.equal(reads(), before);
  } finally {
    await client.close();
    await server.close();
  }
});

test('module pages enumerate the full stable denominator and opt-in preserves exact requirements', async () => {
  const { service } = fixture();
  const ids: string[] = [];
  for (const offset of [0, 50, 100]) {
    const result = (await executeLocodeArtifactTool(service, LOCODE_CONTEXT_GET_TOOL_NAME, {
      offset,
    })) as any;
    ids.push(...result.modules.map((m: any) => m.moduleId));
    assert.equal(result.modulePage.hasMore, offset < 100);
  }
  assert.equal(new Set(ids).size, 103);
  const target = (await executeLocodeArtifactTool(service, LOCODE_CONTEXT_GET_TOOL_NAME, {
    moduleId: 'm099',
    includeDescriptions: true,
  })) as any;
  assert.equal(target.modules.length, 1);
  assert.equal(target.modules[0].moduleDesc, 'Requirement 99');
  assert.equal(target.application.applicationDesc, 'Requirements');
  assert.equal(target.modulePage.nextOffset, null);
});

test('file search pages cover every ID, retain routing identity and exclude draft bodies', async () => {
  const { service } = fixture();
  const ids: string[] = [];
  for (const offset of [0, 100, 200]) {
    const result = await service.searchFiles({ offset, limit: 100 });
    assert.equal(result.total, 203);
    assert.equal(result.hasMore, offset < 200);
    ids.push(...result.results.map((r) => r.fileId));
    assert.ok(!JSON.stringify(result).includes('PRIVATE-DRAFT-BODY'));
    assert.equal(result.results[0]!.moduleId, 'm000');
  }
  assert.equal(new Set(ids).size, 203);
  assert.equal(ids[0], 'f000');
  assert.equal(ids.at(-1), 'f202');
  const filtered = await service.searchFiles({ query: '/api/202' });
  assert.equal(filtered.total, 1);
  assert.equal(filtered.results[0]!.fileId, 'f202');
  assert.equal(filtered.results[0]!.path, 'apis/202.api.json');
  assert.equal((await service.searchFiles({ offset: 500 })).nextOffset, null);
});

test('invalid paging is rejected before backend reads for both public tools', async () => {
  const { service, reads } = fixture();
  for (const name of [LOCODE_CONTEXT_GET_TOOL_NAME, LOCODE_FILE_SEARCH_TOOL_NAME]) {
    for (const input of [{ limit: 101 }, { limit: '10' }, { offset: -1 }, { offset: 0.5 }]) {
      await assert.rejects(executeLocodeArtifactTool(service, name, input), /offset|limit/);
    }
  }
  await assert.rejects(
    executeLocodeArtifactTool(service, LOCODE_CONTEXT_GET_TOOL_NAME, {
      includeDescriptions: 'yes',
    }),
    /boolean/,
  );
  assert.equal(reads(), 0);
});

test('actual embedded file reads reuse identical outbound bodies without changing retained evidence', async () => {
  const { service } = fixture();
  const source = 'COMPLETE_SAVED_SOURCE '.repeat(1000);
  const nativeRead = {
    ref: {
      fileId: 'original',
      docType: 'requirement' as const,
      name: 'Plan',
      raw: { contentRevision: '1', docContent: source },
    },
    source,
  };
  let reads = 0;
  service.readFile = async () => {
    reads++;
    return nativeRead;
  };
  const tool = createLocodeArtifactRuntimeTools(service).find(
    (tool) => tool.name === LOCODE_FILE_READ_TOOL_NAME,
  )!;
  const input = { fileId: 'original', docType: 'requirement' };
  const read = async (id: string): Promise<RuntimeMessage[]> => {
    const iterator = tool.execute(input, {
      toolUseId: id,
      services: { abortSignal: new AbortController().signal, sessionId: 'file-read-projection' },
    } as never);
    let step = await iterator.next();
    while (!step.done) step = await iterator.next();
    assert.equal(step.value.isError, undefined);
    return [
      {
        id: `a-${id}`,
        role: 'assistant',
        content: '',
        toolCalls: [{ id, name: tool.name, input }],
      },
      {
        id: `t-${id}`,
        role: 'tool',
        toolCallId: id,
        name: tool.name,
        content: step.value.content,
        metadata: { data: step.value.data },
      },
    ];
  };
  const messages = [...(await read('first')), ...(await read('second'))];
  const retained = structuredClone(messages);
  const projected = projectResourceMessages(messages);
  const duplicate = JSON.parse(projected[3]!.content);
  assert.equal(duplicate.duplicateBodyOf, 'first');
  assert.equal(duplicate.read.ref.raw.contentRevision, '1');
  assert.equal(duplicate.read.sourceChars, source.length);
  assert.ok(!projected[3]!.content.includes('COMPLETE_SAVED_SOURCE'));
  assert.deepEqual(JSON.parse(projected[1]!.content).source, source);
  assert.equal(projected[3]!.metadata, messages[3]!.metadata);
  assert.deepEqual(messages, retained);
  const recent = messages.slice(2);
  assert.equal(projectResourceMessages(recent), recent);
  assert.equal(nativeRead.ref.raw.docContent, source);

  nativeRead.ref.raw.contentRevision = '2';
  const changed = [...messages, ...(await read('changed'))];
  assert.equal(projectResourceMessages(changed)[5]!.content, changed[5]!.content);
  assert.equal(reads, 3);
});
