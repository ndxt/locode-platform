import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeBackendClient } from '../src/client.js';
import {
  publishSavedArtifact,
  type LocodeArtifactPublicationInput,
} from '../src/artifactPublication.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import {
  executeLocodeArtifactTool,
  executeLocodeArtifactToolWithActivity,
} from '../src/toolHandlers.js';
import {
  LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  LOCODE_INTERNAL_TOOLS,
} from '../src/toolDefinitions.js';
import { isMcpPersistentWriteToolCall } from '../src/activity.js';

const input: LocodeArtifactPublicationInput = { fileId: 'native/one', fileType: 'api' };
const confirmed = { ...input, confirmPublish: true, expectedDraftDigest: 'digest-1' };
const draft = {
  optApiId: input.fileId,
  status: 'unpublished',
  hasPublishedVersion: false,
  draftDigest: 'digest-1',
  publishedDigest: null,
  contentRevision: '8',
};
const published = {
  ...draft,
  status: 'published',
  hasPublishedVersion: true,
  publishedDigest: 'digest-1',
};
const workflowDraft = {
  flowCode: input.fileId,
  fileType: 'flow',
  applicationId: 'app-1',
  status: 'unpublished',
  hasPublishedVersion: false,
  draftDigest: 'digest-1',
  publishedDigest: null,
  contentRevision: 'digest-1',
};
const workflowPublished = {
  ...workflowDraft,
  status: 'published',
  hasPublishedVersion: true,
  publishedDigest: 'digest-1',
  flowVersion: 2,
};
function fixture(
  options: {
    statuses?: unknown[];
    postError?: boolean;
    postStatus?: number;
    receipt?: unknown;
    validationOk?: boolean;
  } = {},
) {
  let reads = 0;
  const calls: Array<{ url: URL; method: string; headers: Headers; body: unknown }> = [];
  const statuses = options.statuses ?? [[draft], [draft], [published]];
  const client = new LocodeBackendClient({
    baseUrl: 'http://locode.test',
    apiPrefix: '',
    fetchImpl: async (url, init) => {
      const call = {
        url: new URL(String(url)),
        method: init?.method ?? 'GET',
        headers: new Headers(init?.headers),
        body: init?.body ? JSON.parse(String(init.body)) : null,
      };
      calls.push(call);
      if (call.method === 'POST' && options.postError) throw new Error('response lost');
      if (call.method === 'POST' && options.postStatus)
        return new Response(JSON.stringify({ code: 611, message: 'draft digest conflict' }), {
          status: options.postStatus,
        });
      const value =
        call.method === 'POST'
          ? (options.receipt ?? { optApiId: input.fileId })
          : statuses[reads++];
      if (value instanceof Error) throw value;
      return new Response(JSON.stringify({ code: 0, data: value }), { status: 200 });
    },
  });
  return {
    calls,
    run: (requested: LocodeArtifactPublicationInput = confirmed) =>
      publishSavedArtifact(
        client,
        'app-1',
        requested,
        async () => ({
          ok: options.validationOk !== false,
          issues: [],
        }),
        '7',
      ),
  };
}

test('publication descriptors reject ontology type substitution in browser and external contracts', async () => {
  const external = LOCODE_INTERNAL_TOOLS.find(
    (tool) => tool.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  )!;
  const runtime = createLocodeArtifactRuntimeTools({} as LocodeArtifactService).find(
    (tool) => tool.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  )!;
  for (const tool of [external, runtime]) {
    assert.ok(tool.description.includes('does not publish ontology'));
    assert.equal(tool.description.includes('plan_read'), false);
    assert.doesNotMatch(tool.description, /\bprogress_read\b/);
    const properties = tool.inputSchema.properties as Record<string, { enum?: string[] }>;
    assert.deepEqual(properties.fileType!.enum, ['api', 'page', 'mobile', 'flow']);
  }
  const mismatch = fixture({ statuses: [[]] });
  await assert.rejects(
    mismatch.run({ ...confirmed, fileId: 'ontology-document' }),
    /identity is missing/,
  );
  assert.equal(
    mismatch.calls.some((call) => call.method === 'POST'),
    false,
  );
});

test('workflow publication uses native identity, reviewed digest and fresh runnable status', async () => {
  const flow = workflowDraft;
  const done = {
    ...flow,
    status: 'published',
    hasPublishedVersion: true,
    publishedDigest: 'digest-1',
    flowVersion: 1,
  };
  const f = fixture({
    statuses: [flow, flow, done],
    receipt: { flowCode: input.fileId, flowVersion: 1 },
  });
  const result = await f.run({ ...confirmed, fileType: 'flow' });
  assert.equal(result.ok, true);
  assert.equal(result.status?.flowVersion, 1);
  assert.equal(result.runtimeAcceptance, 'unverified');
  assert.equal(f.calls.filter((call) => call.method === 'POST').length, 1);
  assert.ok(f.calls[0]!.url.pathname.endsWith('/flow/define/publication-status/native%2Fone'));
  assert.ok(f.calls[2]!.url.pathname.endsWith('/flow/define/publish/native%2Fone'));
  assert.deepEqual(f.calls[2]!.body, { expectedDraftDigest: 'digest-1' });
  const lost = fixture({ statuses: [flow, flow, done], postError: true });
  const reconciled = await lost.run({ ...confirmed, fileType: 'flow' });
  assert.equal(reconciled.ok, true);
  assert.equal(reconciled.status?.flowVersion, 1);
  assert.equal(lost.calls.filter((call) => call.method === 'POST').length, 1);
  const unknown = fixture({ statuses: [flow, flow, new Error('read failed')], postError: true });
  const uncertain = await unknown.run({ ...confirmed, fileType: 'flow' });
  assert.equal(uncertain.ok, false);
  assert.equal(uncertain.readback, 'unknown');
  assert.equal(uncertain.nextAction, undefined);
  assert.equal(unknown.calls.filter((call) => call.method === 'POST').length, 1);
  const wrongApp = fixture({ statuses: [{ ...flow, applicationId: 'other-app' }] });
  await assert.rejects(wrongApp.run({ ...confirmed, fileType: 'flow' }), /identity\/version/);
  assert.equal(wrongApp.calls.filter((call) => call.method === 'POST').length, 0);
});

test('workflow previews preserve positive native versions and normalize only unpublished null or omitted versions', async () => {
  const current = fixture({ statuses: [workflowPublished, workflowPublished] });
  const preview = await current.run({ ...input, fileType: 'flow' });
  assert.equal(preview.ok, true);
  assert.equal(preview.status?.flowVersion, 2);
  assert.deepEqual(preview.nextAction, { kind: 'none' });
  assert.equal(
    current.calls.some((call) => call.method === 'POST'),
    false,
  );

  for (const flowVersion of [undefined, null]) {
    const native = { ...workflowDraft, flowVersion };
    const f = fixture({ statuses: [native, native] });
    const result = await f.run({ ...input, fileType: 'flow' });
    assert.equal(result.ok, true);
    assert.equal(result.status?.flowVersion, null);
    assert.equal(
      f.calls.some((call) => call.method === 'POST'),
      false,
    );
  }
});

test('workflow publication rejects missing, noninteger, unsafe and fictitious native versions before any write', async () => {
  for (const flowVersion of [undefined, null, 0, -1, 1.5, '2', Number.MAX_SAFE_INTEGER + 1]) {
    const f = fixture({ statuses: [{ ...workflowPublished, flowVersion }] });
    await assert.rejects(f.run({ ...confirmed, fileType: 'flow' }), /identity\/version/);
    assert.equal(
      f.calls.some((call) => call.method === 'POST'),
      false,
    );
  }
  for (const flowVersion of [0, '0', 1]) {
    const f = fixture({ statuses: [{ ...workflowDraft, flowVersion }] });
    await assert.rejects(f.run({ ...input, fileType: 'flow' }), /identity\/version/);
    assert.equal(
      f.calls.some((call) => call.method === 'POST'),
      false,
    );
  }
});

test('workflow publication version changes during validation cannot become stable preview evidence', async () => {
  const f = fixture({
    statuses: [workflowPublished, { ...workflowPublished, flowVersion: 3 }],
  });
  const result = await f.run({ ...input, fileType: 'flow' });
  assert.equal(result.ok, false);
  assert.equal(result.nextAction, undefined);
  assert.equal(result.requiresConfirmation, false);
  assert.equal(result.status?.flowVersion, 3);
  assert.match(result.error ?? '', /changed during validation/);
  assert.equal(
    f.calls.some((call) => call.method === 'POST'),
    false,
  );
});

test('workflow publish readback must match an observed receipt version and never replays malformed or uncertain outcomes', async () => {
  const changed = fixture({
    statuses: [workflowDraft, workflowDraft, { ...workflowPublished, flowVersion: 3 }],
    receipt: { flowCode: input.fileId, flowVersion: 2 },
  });
  const mismatch = await changed.run({ ...confirmed, fileType: 'flow' });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.acknowledgment, 'observed');
  assert.equal(mismatch.status?.flowVersion, 3);
  assert.equal(mismatch.nextAction, undefined);
  assert.equal(changed.calls.filter((call) => call.method === 'POST').length, 1);

  for (const flowVersion of [undefined, 0, '2']) {
    const f = fixture({
      statuses: [workflowDraft, workflowDraft, workflowPublished],
      receipt: { flowCode: input.fileId, flowVersion },
    });
    const result = await f.run({ ...confirmed, fileType: 'flow' });
    assert.equal(result.ok, false);
    assert.equal(result.acknowledgment, 'invalid');
    assert.equal(result.nextAction, undefined);
    assert.equal(f.calls.filter((call) => call.method === 'POST').length, 1);
  }

  const invalidReadback = fixture({
    statuses: [workflowDraft, workflowDraft, { ...workflowPublished, flowVersion: undefined }],
    postError: true,
  });
  const failed = await invalidReadback.run({ ...confirmed, fileType: 'flow' });
  assert.equal(failed.ok, false);
  assert.equal(failed.readback, 'unknown');
  assert.equal(failed.status, undefined);
  assert.equal(failed.nextAction, undefined);
  assert.equal(invalidReadback.calls.filter((call) => call.method === 'POST').length, 1);
});

test('API and page publication statuses do not expose a fictitious workflow version', async () => {
  for (const fileType of ['api', 'page', 'mobile'] as const) {
    const row = {
      ...published,
      ...(fileType === 'api' ? {} : { pageId: input.fileId, fileType }),
      flowVersion: 2,
    };
    const f = fixture({ statuses: [[row], [row]] });
    const result = await f.run({ ...input, fileType });
    assert.equal(result.ok, true);
    assert.equal(Object.hasOwn(result.status!, 'flowVersion'), false);
  }
});

test('publication preview validates saved native version without POST; confirmation uses scoped atomic digest and independent readback', async () => {
  const preview = fixture();
  const result = await preview.run(input);
  assert.equal(result.ok, true);
  assert.equal(result.requiresConfirmation, true);
  assert.equal(result.writeAttempted, false);
  assert.equal(result.status?.draftDigest, 'digest-1');
  assert.equal(result.runtimeAcceptance, 'unverified');
  assert.deepEqual(result.nextAction, { kind: 'confirm_publish', input: confirmed });
  assert.equal(preview.calls.filter((c) => c.method === 'POST').length, 0);
  const live = fixture();
  const saved = await live.run();
  assert.equal(saved.ok, true);
  assert.equal(saved.acknowledgment, 'observed');
  assert.equal(saved.readback, 'observed');
  assert.deepEqual(saved.nextAction, { kind: 'none' });
  assert.equal(saved.status?.publishedDigest, 'digest-1');
  assert.deepEqual(
    live.calls.map((c) => c.method),
    ['GET', 'GET', 'POST', 'GET'],
  );
  const post = live.calls[2]!;
  assert.equal(post.url.pathname, '/locode2/api/dde/info/publish/native%2Fone');
  assert.equal(post.headers.get('X-Locode-Application-Id'), 'app-1');
  assert.equal(post.headers.get('X-Locode-Reference-Kind'), 'resource');
  assert.deepEqual(post.body, { expectedDraftDigest: 'digest-1' });
  assert.equal(live.calls[0]!.url.searchParams.get('applicationId'), 'app-1');
});

test('stale preview, changes during validation, invalid saved draft, and already-published version never POST', async () => {
  const stale = fixture();
  assert.equal((await stale.run({ ...confirmed, expectedDraftDigest: 'old' })).ok, false);
  const changed = fixture({ statuses: [[draft], [{ ...draft, contentRevision: '9' }]] });
  assert.equal((await changed.run()).ok, false);
  const invalid = fixture({ validationOk: false });
  assert.equal((await invalid.run()).ok, false);
  const current = fixture({ statuses: [[published], [published]] });
  assert.equal((await current.run()).writeAttempted, false);
  for (const f of [stale, changed, invalid, current])
    assert.equal(
      f.calls.some((c) => c.method === 'POST'),
      false,
    );
});

test('a fresh already-published preview needs neither confirmation nor another save', async () => {
  const f = fixture({ statuses: [[published], [published]] });
  const result = await f.run(input);
  assert.equal(result.requiresConfirmation, false);
  assert.deepEqual(result.nextAction, { kind: 'none' });
  assert.equal(result.writeAttempted, false);
  assert.equal(
    f.calls.some((c) => c.method === 'POST'),
    false,
  );
});

test('stale, invalid and uncertain publication outcomes never suggest a confirmation replay', async () => {
  for (const [f, request] of [
    [fixture(), { ...confirmed, expectedDraftDigest: 'old' }],
    [fixture({ statuses: [[draft], [{ ...draft, contentRevision: '9' }]] }), input],
    [fixture({ validationOk: false }), input],
    [
      fixture({ postError: true, statuses: [[draft], [draft], new Error('unavailable')] }),
      confirmed,
    ],
    [fixture({ postStatus: 409, statuses: [[draft], [draft], [draft]] }), confirmed],
  ] as const) {
    const result = await f.run(request);
    assert.equal(result.ok, false);
    assert.equal(result.nextAction, undefined);
    assert.equal(result.requiresConfirmation, false);
    assert(f.calls.filter((c) => c.method === 'POST').length <= 1);
  }
});

test('uncertain POST reconciles fresh matching publication without replay; mismatch and unreadable status remain failed', async () => {
  const reconciled = fixture({ postError: true });
  const result = await reconciled.run();
  assert.equal(result.ok, true);
  assert.equal(result.acknowledgment, 'unknown');
  const mismatch = fixture({ postError: true, statuses: [[draft], [draft], [draft]] });
  assert.equal((await mismatch.run()).ok, false);
  const missing = fixture({ statuses: [[draft], [draft], new Error('readback unavailable')] });
  const failed = await missing.run();
  assert.equal(failed.ok, false);
  assert.equal(failed.readback, 'unknown');
  assert.equal(
    'status' in failed,
    false,
    'never expose stale pre-write status as current evidence',
  );
  for (const f of [reconciled, mismatch, missing])
    assert.equal(f.calls.filter((c) => c.method === 'POST').length, 1);
});

test('wrong acknowledgment and post-write draft mutation cannot be accepted as publication of reviewed version', async () => {
  const wrong = fixture({ receipt: { optApiId: 'another' } });
  assert.equal((await wrong.run()).acknowledgment, 'invalid');
  assert.equal((await fixture({ receipt: { optApiId: 'another' } }).run()).ok, false);
  const changed = fixture({
    statuses: [
      [draft],
      [draft],
      [{ ...published, status: 'modified', draftDigest: 'digest-2', contentRevision: '9' }],
    ],
  });
  assert.equal((await changed.run()).ok, false);
});

test('backend digest conflict is returned as failure with one POST and fresh unchanged readback', async () => {
  const f = fixture({ postStatus: 409, statuses: [[draft], [draft], [draft]] });
  const result = await f.run();
  assert.equal(result.ok, false);
  assert.equal(result.readback, 'observed');
  assert.equal(result.status?.status, 'unpublished');
  assert.match(result.error ?? '', /digest conflict/);
  assert.equal(f.calls.filter((c) => c.method === 'POST').length, 1);
});

test('missing, ambiguous, incomplete and unknown native status evidence fail before POST', async () => {
  for (const rows of [
    [],
    [draft, draft],
    [{ ...draft, status: 'unknown' }],
    [{ ...published, publishedDigest: undefined }],
    { data: [draft] },
  ]) {
    const f = fixture({ statuses: [rows] });
    await assert.rejects(f.run());
    assert.equal(
      f.calls.some((c) => c.method === 'POST'),
      false,
    );
  }
});

test('unsupported types and malformed confirmation fail before IO', async () => {
  for (const bad of [
    { ...input, fileId: 7 },
    { ...input, fileType: 'ontology' },
    { ...input, confirmPublish: 'true' },
    { ...input, confirmPublish: true },
    { ...confirmed, expectedDraftDigest: 8 },
  ]) {
    const f = fixture();
    await assert.rejects(f.run(bad as never));
    assert.equal(f.calls.length, 0);
  }
});

test('current native serialization omits null unpublished digest; published digest evidence remains mandatory', async () => {
  const { publishedDigest: _digest, contentRevision: _revision, ...native } = draft;
  const f = fixture({ statuses: [[native], [native]] });
  const result = await f.run(input);
  assert.equal(result.ok, true);
  assert.equal(result.status?.publishedDigest, null);
  assert.equal(result.status?.contentRevision, null);
  assert.equal(
    f.calls.some((c) => c.method === 'POST'),
    false,
  );
  const inconsistent = fixture({ statuses: [[{ ...published, hasPublishedVersion: false }]] });
  await assert.rejects(inconsistent.run());
});

for (const fileType of ['page', 'mobile'] as const)
  test(`${fileType} publishes through native page endpoint and rejects another type with the same ID`, async () => {
    const row = { ...draft, pageId: input.fileId, fileType };
    const f = fixture({
      statuses: [[row], [row], [{ ...row, ...published }]],
      receipt: { pageId: input.fileId },
    });
    assert.equal((await f.run({ ...confirmed, fileType })).ok, true);
    assert.equal(f.calls[2]!.url.pathname, '/locode2/api/page/info/publish/native%2Fone');
    const wrong = fixture({ statuses: [[{ ...row, fileType: 'react-page' }]] });
    await assert.rejects(wrong.run({ ...confirmed, fileType }));
    assert.equal(
      wrong.calls.some((c) => c.method === 'POST'),
      false,
    );
  });

test('service reads exact saved identity and validates content; refuses mismatched identity', async () => {
  // Use the real service with a native fetch fixture, rather than authoring business content.
  let reads = 0;
  const validating = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app-1',
    fetchImpl: async () => new Response(JSON.stringify({ code: 0, data: [draft] })),
  });
  validating.readFile = async () =>
    ({
      ref: { fileId: input.fileId, fileType: 'api', name: 'API', moduleId: 'module' },
      content: { marker: 'saved' },
    }) as never;
  validating.validateArtifactsWithContext = async (artifacts) => {
    reads++;
    assert.equal(artifacts[0]?.fileId, input.fileId);
    assert.deepEqual(artifacts[0]?.content, { marker: 'saved' });
    return { ok: true, issues: [] };
  };
  assert.equal((await validating.publishArtifact(input)).ok, true);
  assert.equal(reads, 1);
  validating.readFile = async () =>
    ({ ref: { fileId: 'wrong', fileType: 'api' }, content: {} }) as never;
  await assert.rejects(validating.publishArtifact(input), /identity/);
});

async function executeRuntime(
  tool: ReturnType<typeof createLocodeArtifactRuntimeTools>[number],
  request: unknown,
  behavior: 'allow' | 'deny',
  count: () => void,
) {
  const iterator = tool.execute(request, {
    toolUseId: 'publication',
    agentId: 'test',
    services: {
      abortSignal: new AbortController().signal,
      sessionId: 'test',
      currentDirectory: '',
      permissionChannel: {
        async *request() {
          count();
          yield* [];
          return { behavior };
        },
      },
    },
  } as never);
  let step = await iterator.next();
  while (!step.done) step = await iterator.next();
  return step.value;
}

test('Browser runtime and MCP return the same observed workflow publication version', async () => {
  const calls: string[] = [];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app-1',
    fetchImpl: async (_url, init) => {
      calls.push(init?.method ?? 'GET');
      return Response.json({ code: 0, data: workflowPublished });
    },
  });
  service.readFile = async () =>
    ({
      ref: { fileId: input.fileId, fileType: 'flow', name: 'Workflow', moduleId: 'module' },
      content: {},
    }) as never;
  service.validateArtifactsWithContext = async () => ({ ok: true, issues: [] });
  // This isolated publication test stubs validation; transport cancellation has its own real-client tests.
  service.withRequestSignal = (signal) => {
    signal.throwIfAborted();
    return service;
  };
  const request = { ...input, fileType: 'flow' as const };
  const tool = createLocodeArtifactRuntimeTools(service).find(
    (entry) => entry.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  )!;
  let permissionRequests = 0;
  const browser = await executeRuntime(tool, request, 'allow', () => permissionRequests++);
  const mcp = await executeLocodeArtifactTool(service, LOCODE_ARTIFACT_PUBLISH_TOOL_NAME, request);
  assert.deepEqual(browser.data, mcp);
  assert.equal(browser.isError, undefined);
  assert.equal((mcp as { status: { flowVersion: number } }).status.flowVersion, 2);
  assert.equal(permissionRequests, 0);
  assert.deepEqual(calls, ['GET', 'GET', 'GET', 'GET']);
});

test('embedded publication gates confirmed writes and refreshes only actual observed success; diagnostic failure isError', async () => {
  let calls = 0,
    permissions = 0,
    refreshes = 0,
    fail = false;
  const tools = createLocodeArtifactRuntimeTools(
    {
      withRequestSignal(signal: AbortSignal) {
        signal.throwIfAborted();
        return this;
      },
      applicationId: 'app-1',
      publishArtifact: async (value: LocodeArtifactPublicationInput) => {
        calls++;
        return {
          ...value,
          ok: !fail,
          writeAttempted: value.confirmPublish === true,
          readback: fail ? 'unknown' : 'observed',
          status: published,
        };
      },
    } as never,
    {
      refreshWorkspace: () => {
        refreshes++;
      },
    },
  );
  const tool = tools.find((t) => t.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME)!;
  assert.equal(tool.effects?.external, 'write');
  assert.equal(tool.effects?.observationOnly?.(input), true);
  assert.equal(tool.effects?.observationOnly?.({ ...input, confirmPublish: false }), true);
  for (const request of [
    confirmed,
    { ...input, confirmPublish: 'true' },
    { ...input, fileType: 'react-page' },
    null,
  ])
    assert.equal(tool.effects?.observationOnly?.(request), false);
  const counter = () => {
    permissions++;
  };
  assert.equal((await executeRuntime(tool, input, 'allow', counter)).isError, undefined);
  assert.equal(permissions, 0);
  assert.equal(refreshes, 0);
  assert.equal((await executeRuntime(tool, confirmed, 'deny', counter)).isError, true);
  assert.equal(calls, 1);
  assert.equal((await executeRuntime(tool, confirmed, 'allow', counter)).isError, undefined);
  assert.equal(refreshes, 1);
  fail = true;
  assert.equal((await executeRuntime(tool, confirmed, 'allow', counter)).isError, true);
  assert.equal(refreshes, 1);
  assert.equal(permissions, 3);
  assert.equal(tool.taskEffect, undefined, 'publication alone never satisfies a frozen task check');
});

test('activity distinguishes read-only preview, observed publication, and unknown failure', async () => {
  assert.equal(isMcpPersistentWriteToolCall(LOCODE_ARTIFACT_PUBLISH_TOOL_NAME, input), false);
  assert.equal(isMcpPersistentWriteToolCall(LOCODE_ARTIFACT_PUBLISH_TOOL_NAME, confirmed), true);
  const events: Array<{ phase: string; targets: unknown[] }> = [];
  let fail = false;
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'app-1',
    recordMcpActivity: async (event: never) => {
      events.push(event);
      return event;
    },
    publishArtifact: async () => ({
      ...input,
      ok: !fail,
      writeAttempted: true,
      readback: fail ? 'unknown' : 'observed',
      status: published,
      error: fail ? 'unknown publication' : undefined,
    }),
  };
  await executeLocodeArtifactToolWithActivity(
    service as never,
    LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
    confirmed,
  );
  assert.deepEqual(
    events.map((e) => e.phase),
    ['started', 'succeeded'],
  );
  assert.deepEqual(events[1]!.targets, [
    {
      targetId: `file:${input.fileId}`,
      kind: 'file',
      fileId: input.fileId,
      surface: 'api',
      action: 'published',
    },
  ]);
  fail = true;
  await executeLocodeArtifactToolWithActivity(
    service as never,
    LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
    confirmed,
  );
  assert.deepEqual(
    events.slice(2).map((e) => e.phase),
    ['started', 'failed'],
  );
  assert.deepEqual(events[3]!.targets, []);
});

test('publication checks session skills before asking permission and rechecks after permission', async () => {
  const readSkills = new Set<string>();
  let calls = 0;
  let permissions = 0;
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'app-1',
    publishArtifact: async () => {
      calls++;
      return { ok: true, writeAttempted: false };
    },
  };
  const tool = createLocodeArtifactRuntimeTools(service as never, {
    skillProvider: { readSkills, nativeSkillsReady: () => false },
  }).find((item) => item.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME)!;
  const count = () => {
    permissions++;
  };
  assert.equal((await executeRuntime(tool, input, 'allow', count)).isError, undefined);
  assert.equal(calls, 1, 'preview remains available without publication skills');
  const missing = await executeRuntime(tool, confirmed, 'allow', count);
  assert.equal(missing.isError, true);
  assert.deepEqual(
    (missing.data as { issues: Array<{ requiredSkills: string[] }> }).issues[0]!.requiredSkills,
    ['locode', 'locode-api'],
  );
  assert.equal(permissions, 0);
  assert.equal(calls, 1);
  const missingFlow = await executeRuntime(
    tool,
    { ...confirmed, fileType: 'flow' },
    'allow',
    count,
  );
  assert.equal(missingFlow.isError, true);
  assert.deepEqual(
    (missingFlow.data as { issues: Array<{ requiredSkills: string[] }> }).issues[0]!.requiredSkills,
    ['locode', 'locode-flow'],
  );
  assert.equal(permissions, 0, 'missing workflow skills need no permission');
  readSkills.add('locode');
  readSkills.add('locode-api');
  assert.equal((await executeRuntime(tool, confirmed, 'deny', count)).isError, true);
  assert.equal(calls, 1);
  assert.equal(
    (
      await executeRuntime(tool, confirmed, 'allow', () => {
        permissions++;
        readSkills.delete('locode-api');
      })
    ).isError,
    true,
  );
  assert.equal(calls, 1, 'a skill change while permission is pending still blocks publication');
  readSkills.add('locode-api');
  assert.equal((await executeRuntime(tool, confirmed, 'allow', count)).isError, undefined);
  assert.equal(calls, 2);
  assert.equal(permissions, 3);
  readSkills.add('locode-flow');
  assert.equal(
    (await executeRuntime(tool, { ...confirmed, fileType: 'flow' }, 'allow', count)).isError,
    undefined,
  );
  assert.equal(calls, 3);
  assert.equal(permissions, 4);
});
