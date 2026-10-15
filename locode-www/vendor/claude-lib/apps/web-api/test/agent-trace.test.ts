import assert from 'node:assert/strict';
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import {
  AgentTraceDetailBuffer,
  AgentTraceStore,
  isAllowedTraceOrigin,
  isSameOriginTraceRequest,
  redactAgentTraceValue,
  resolveAgentTraceConfig,
  resolveAgentTraceRequest,
  summarizeAgentTracePayload,
  toDetailedTraceError,
  toPublicTraceError,
  type AgentTraceContext,
} from '../src/agentTrace.ts';

test('trace config defaults to metadata in development and off in production', () => {
  const development = resolveAgentTraceConfig({}, '/project');
  assert.equal(development.level, 'metadata');
  assert.equal(development.maxLevel, 'detailed');
  assert.equal(development.apiEnabled, true);
  assert.equal(development.configReadEnabled, true);
  assert.equal(development.enforceLevel, false);
  assert.equal(development.enforceMaxLevel, false);
  assert.equal(development.detailMaxBytes, 20 * 1024 * 1024);

  const production = resolveAgentTraceConfig({ NODE_ENV: 'production' }, '/project');
  assert.equal(production.level, 'off');
  assert.equal(production.maxLevel, 'off');
  assert.equal(production.apiEnabled, false);
  assert.equal(production.configReadEnabled, true);
  assert.equal(production.enforceLevel, false);
  assert.equal(production.enforceMaxLevel, true);
  assert.equal(
    resolveAgentTraceRequest(new Headers({ 'x-locode-agent-trace-level': 'detailed' }), production)
      .captureLevel,
    'off',
  );

  const metadataProduction = resolveAgentTraceConfig(
    { NODE_ENV: 'production', AGENT_TRACE_LEVEL: 'metadata' },
    '/project',
  );
  assert.equal(metadataProduction.level, 'metadata');
  assert.equal(metadataProduction.maxLevel, 'metadata');
  assert.equal(metadataProduction.apiEnabled, false);
  assert.equal(metadataProduction.configReadEnabled, true);
  assert.equal(metadataProduction.enforceLevel, true);
  assert.equal(metadataProduction.enforceMaxLevel, true);
  const enforcedRequest = resolveAgentTraceRequest(
    new Headers({ 'x-locode-agent-trace-level': 'off' }),
    metadataProduction,
  );
  assert.equal(enforcedRequest.captureLevel, 'metadata');
  assert.equal(enforcedRequest.responseHeaders['x-locode-agent-trace-level'], 'metadata');

  const enabledProduction = resolveAgentTraceConfig(
    {
      NODE_ENV: 'production',
      AGENT_TRACE_LEVEL: 'detailed',
      AGENT_TRACE_API_ENABLED: '1',
      AGENT_TRACE_DIR: 'tmp/traces',
    },
    '/project',
  );
  assert.equal(enabledProduction.level, 'detailed');
  assert.equal(enabledProduction.apiEnabled, true);
  assert.equal(enabledProduction.rootDir, resolve('/project', 'tmp/traces'));

  const unsafeRoot = resolveAgentTraceConfig({ AGENT_TRACE_DIR: '.' }, '/project');
  assert.equal(unsafeRoot.rootDir, resolve('/project', '.agent-runtime', 'traces'));
});

test('trace request validates IDs, clamps level, and echoes the resolved context', () => {
  const config = resolveAgentTraceConfig(
    { AGENT_TRACE_LEVEL: 'metadata', AGENT_TRACE_MAX_LEVEL: 'metadata' },
    '/project',
  );
  const resolved = resolveAgentTraceRequest(
    new Headers({
      'x-locode-agent-trace-id': '../escape',
      'x-locode-agent-run-id': 'run_123',
      'x-locode-model-request-id': 'model_123',
      'x-locode-agent-trace-level': 'detailed',
      'x-locode-client-build-id': 'abc123-2026-08-20T00:00:00.000Z',
      'x-locode-host-instance-id': 'host_runtime_1',
      'x-locode-page-workflow-protocol-version': 'v2',
      'x-locode-tool-registry-fingerprint': 'fnv1a-12345678',
    }),
    config,
  );

  assert.match(resolved.context.traceId, /^trace_[A-Za-z0-9]+$/);
  assert.equal(resolved.context.runId, 'run_123');
  assert.equal(resolved.context.modelRequestId, 'model_123');
  assert.equal(resolved.context.clientBuildId, 'abc123-2026-08-20T00:00:00.000Z');
  assert.equal(resolved.context.hostInstanceId, 'host_runtime_1');
  assert.equal(resolved.context.pageWorkflowProtocolVersion, 'v2');
  assert.equal(resolved.context.toolRegistryFingerprint, 'fnv1a-12345678');
  assert.equal(resolved.captureLevel, 'metadata');
  assert.equal(resolved.responseHeaders['x-locode-agent-trace-id'], resolved.context.traceId);
  assert.equal(resolved.responseHeaders['x-locode-agent-trace-level'], 'metadata');
});

test('trace redaction removes secrets, URL credentials, base64, and binary values', () => {
  const redacted = redactAgentTraceValue({
    authorization: 'Bearer top-secret',
    'x-auth-token': 'custom-header-secret',
    nested: {
      apiKey: 'sk-abcdefghijklmnop',
      url: 'https://private-user:private-password@example.test/path?customer=private-business-value&ok=1#account',
      endpoint: '/api/orders?tenant=private-tenant#row-1',
      note: 'See https://docs.example.test/page?customer=private-note#section for details.',
      image: `data:image/png;base64,${'A'.repeat(600)}`,
      base64url: `${'a_b-'.repeat(150)}`,
      bytes: Buffer.from('private bytes'),
    },
  }) as {
    authorization: string;
    'x-auth-token': string;
    nested: {
      apiKey: string;
      url: string;
      endpoint: string;
      note: string;
      image: string;
      base64url: string;
      bytes: string;
    };
  };

  assert.equal(redacted.authorization, '<redacted>');
  assert.equal(redacted['x-auth-token'], '<redacted>');
  assert.equal(redacted.nested.apiKey, '<redacted>');
  assert.equal(redacted.nested.url, 'https://example.test/path');
  assert.equal(redacted.nested.endpoint, '/api/orders');
  assert.equal(redacted.nested.note, 'See https://docs.example.test/page for details.');
  assert.doesNotMatch(
    JSON.stringify(redacted),
    /top-secret|private bytes|private-user|private-password|private-business-value|private-tenant|private-note|A{100}|a_b-(?:a_b-){20}/,
  );
  assert.equal(redacted.nested.base64url, '<redacted-base64>');
});

test('trace redaction removes inline assignments and common provider token formats', () => {
  const fixtures = [
    ['api_key=plain-api-secret', 'plain-api-secret'],
    ['"token": "json-token-secret"', 'json-token-secret'],
    ["password: 'yaml-password-secret'", 'yaml-password-secret'],
    ['secret=environment-secret', 'environment-secret'],
    ['authToken=inline-auth-secret', 'inline-auth-secret'],
    ['access_token: inline-access-secret', 'inline-access-secret'],
    ['clientSecret=inline-client-secret', 'inline-client-secret'],
    [`GitHub token ghp_${'a'.repeat(30)}`, `ghp_${'a'.repeat(30)}`],
    [`Fine-grained github_pat_${'A1_'.repeat(10)}`, `github_pat_${'A1_'.repeat(10)}`],
    [`Provider key rk_${'z'.repeat(24)}`, `rk_${'z'.repeat(24)}`],
    [`Slack key xoxb-${'1234567890'.repeat(3)}`, `xoxb-${'1234567890'.repeat(3)}`],
  ] as const;

  for (const [input, secret] of fixtures) {
    const redacted = redactAgentTraceValue({ message: input }) as { message: string };
    assert.doesNotMatch(redacted.message, new RegExp(escapeRegExp(secret)), input);
    assert.match(redacted.message, /<redacted(?:-token)?>/, input);
  }
});

test('public and detailed trace errors omit paths, payloads, stacks, and secrets', () => {
  const error = new Error(
    'Request failed at C:\\Users\\private-user\\account.page.json and /workspace/private/account.page.json: token=browser-secret content={"body":{"title":"PRIVATE_PAGE_BODY"}} https://provider.test/error?tenant=private-tenant',
  );
  const publicError = toPublicTraceError(error, 'model-adapter') as Record<string, unknown>;
  const detailedError = toDetailedTraceError(error);
  assert.equal(publicError.source, 'model-adapter');
  assert.match(String(publicError.message), /token=<redacted>/);
  assert.match(String(publicError.message), /https:\/\/provider\.test\/error/);
  assert.match(String(publicError.message), /<path>/);
  assert.match(String(publicError.message), /<payload>/);
  for (const serialized of [JSON.stringify(publicError), JSON.stringify(detailedError)]) {
    assert.doesNotMatch(
      serialized,
      /browser-secret|private-tenant|private-user|workspace|account\.page|PRIVATE_PAGE_BODY|stack/,
    );
  }
});

test('detailed errors preserve nested Error transport diagnostics without arbitrary cause fields', () => {
  const socket = Object.assign(new Error('socket closed'), {
    code: 'ECONNRESET',
    errno: -4077,
    syscall: 'read',
    headers: { authorization: 'Bearer cause-header-secret' },
    privateField: 'cause-private-value',
  });
  const transport = Object.assign(new Error('transport failed', { cause: socket }), {
    code: 'UND_ERR_SOCKET',
  });
  const error = new TypeError('fetch failed', { cause: transport });
  assert.deepEqual(toDetailedTraceError(error), {
    name: 'TypeError',
    message: 'fetch failed',
    cause: {
      name: 'Error',
      message: 'transport failed',
      code: 'UND_ERR_SOCKET',
      cause: {
        name: 'Error',
        message: 'socket closed',
        code: 'ECONNRESET',
        errno: -4077,
        syscall: 'read',
      },
    },
  });
  assert.doesNotMatch(
    JSON.stringify(redactAgentTraceValue(error)),
    /cause-header-secret|cause-private-value/,
  );
  assert.equal('cause' in toPublicTraceError(error), false);
});

test('plain-object causes use the same whitelist and existing error redaction', () => {
  const error = {
    message: 'fetch failed',
    cause: {
      name: 'TransportError',
      message:
        'connect token=cause-token https://private-user:private-password@provider.test/path?api_key=url-secret',
      code: 'ETIMEDOUT',
      errno: 'ETIMEDOUT',
      syscall: 'connect',
      headers: { authorization: 'Bearer cause-header-secret' },
      request: { body: 'cause-request-body' },
      endpoint: 'cause-private-endpoint',
      arbitrary: 'cause-private-value',
    },
  };
  const detailed = toDetailedTraceError(error);
  assert.deepEqual(detailed.cause, {
    name: 'TransportError',
    message: 'connect token=<redacted> https://provider.test/path<redacted>',
    code: 'ETIMEDOUT',
    errno: 'ETIMEDOUT',
    syscall: 'connect',
  });
  assert.doesNotMatch(
    JSON.stringify(detailed),
    /cause-token|private-user|private-password|url-secret|cause-header-secret|cause-request-body|cause-private/,
  );
});

test('cause diagnostics stop at three levels and terminate circular chains', () => {
  const fourth = new Error('fourth level must be omitted');
  const third = new Error('third', { cause: fourth });
  const second = new Error('second', { cause: third });
  const first = new Error('first', { cause: second });
  const detailed = toDetailedTraceError(new Error('root', { cause: first }));
  assert.deepEqual(detailed.cause, {
    name: 'Error',
    message: 'first',
    cause: {
      name: 'Error',
      message: 'second',
      cause: {
        name: 'Error',
        message: 'third',
        cause: '<cause-depth-limit>',
      },
    },
  });
  const cyclic = new Error('root');
  cyclic.cause = new Error('nested', { cause: cyclic });
  assert.deepEqual(toDetailedTraceError(cyclic).cause, {
    name: 'Error',
    message: 'nested',
    cause: '<circular>',
  });
});

test('cause diagnostics are bounded, redact all retained strings, and ignore throwing fields', () => {
  const cause = {
    name: 'N '.repeat(10_000),
    message: 'word '.repeat(10_000),
    code: 'ECONNRESET token=retained-field-secret',
    errno: Number.POSITIVE_INFINITY,
    get syscall() {
      throw new Error('private getter message');
    },
    get cause() {
      throw new Error('private nested getter');
    },
  };
  const detailed = toDetailedTraceError(new Error('root', { cause }));
  const fields = detailed.cause as Record<string, unknown>;
  assert.ok(String(fields.name).length <= 128);
  assert.ok(String(fields.message).length <= 512);
  assert.equal(fields.code, 'ECONNRESET token=<redacted>');
  assert.equal('errno' in fields, false);
  assert.equal('syscall' in fields, false);
  assert.equal('cause' in fields, false);
  assert.ok(JSON.stringify(detailed).length < 1000);
  assert.doesNotMatch(
    JSON.stringify(detailed),
    /retained-field-secret|private getter|private nested/,
  );
});

test('root Error and plain-object getters cannot replace the original failure during diagnostics', () => {
  for (const kind of ['Error', 'plain']) {
    for (const key of [
      'name',
      'message',
      'code',
      'source',
      'retryable',
      'diagnostics',
      'details',
      'cause',
      'traceId',
      'modelRequestId',
    ]) {
      const error = kind === 'Error' ? new Error('fetch failed') : { message: 'fetch failed' };
      Object.defineProperty(error, key, {
        configurable: true,
        enumerable: true,
        get() {
          throw new Error('private root getter value');
        },
      });
      Object.defineProperty(error, Symbol.toPrimitive, {
        get() {
          throw new Error('private coercion getter');
        },
      });
      let publicError: unknown;
      let detailedError: unknown;
      assert.doesNotThrow(() => {
        publicError = toPublicTraceError(error);
      }, `${kind}.${key} public`);
      assert.doesNotThrow(() => {
        detailedError = toDetailedTraceError(error);
      }, `${kind}.${key} detailed`);
      assert.doesNotMatch(
        JSON.stringify([publicError, detailedError]),
        /private root getter|private coercion/,
      );
    }
  }
  let extraReads = 0;
  const plain = Object.defineProperty({ message: 'fetch failed' }, 'providerPrivateData', {
    enumerable: true,
    get() {
      extraReads++;
      throw new Error('unlisted private field');
    },
  });
  assert.deepEqual(toDetailedTraceError(plain), { message: 'fetch failed' });
  assert.equal(extraReads, 0);
  assert.equal(toPublicTraceError(Object.create(null)).message, 'Error details unavailable.');
});

test('trace detail persistence and export retain safe transport cause fields', async () => {
  const root = await mkdtemp(join(tmpdir(), 'agent-trace-cause-'));
  try {
    const store = new AgentTraceStore(
      resolveAgentTraceConfig({ AGENT_TRACE_LEVEL: 'detailed', AGENT_TRACE_DIR: root }, root),
    );
    const error = new TypeError('fetch failed', {
      cause: Object.assign(new Error('connect failed'), {
        code: 'ECONNRESET',
        errno: -4077,
        syscall: 'read',
        apiKey: 'cause-export-secret',
      }),
    });
    const event = store.createEvent({
      context: {
        traceId: 'trace_cause',
        runId: 'run_cause',
        rootRunId: 'run_cause',
        modelRequestId: 'model_cause',
        level: 'detailed',
      },
      category: 'model',
      name: 'model.stream.error',
      level: 'error',
      data: { error: toDetailedTraceError(error) },
    });
    store.append(event);
    store.appendDetail([event]);
    const exported = await store.exportTrace('trace_cause');
    assert.ok(exported);
    assert.match(exported.detailNdjson, /"code":"ECONNRESET"/);
    assert.match(exported.detailNdjson, /"errno":-4077/);
    assert.match(exported.detailNdjson, /"syscall":"read"/);
    assert.doesNotMatch(exported.detailNdjson, /cause-export-secret|stack/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('metadata summarization keeps routing diagnostics but hashes payload content', () => {
  const summarized = summarizeAgentTracePayload({
    model: 'local-small-model',
    argumentHash: 'fnv1a-argument',
    toolCallIdHash: 'fnv1a-call',
    conflictType: 'snapshot_conflict',
    primaryErrorCode: 'MODEL_MALFORMED_TOOL_CALL',
    schemaVersion: 'tool-input-v2',
    inputHash: 'sha256-input',
    body: { prompt: 'private prompt', messages: ['one', 'two'] },
  }) as {
    model: string;
    argumentHash: string;
    toolCallIdHash: string;
    conflictType: string;
    primaryErrorCode: string;
    schemaVersion: string;
    inputHash: string;
    body: { kind: string; chars: number; sha256: string };
  };
  assert.equal(summarized.model, 'local-small-model');
  assert.equal(summarized.argumentHash, 'fnv1a-argument');
  assert.equal(summarized.toolCallIdHash, 'fnv1a-call');
  assert.equal(summarized.conflictType, 'snapshot_conflict');
  assert.equal(summarized.primaryErrorCode, 'MODEL_MALFORMED_TOOL_CALL');
  assert.equal(summarized.schemaVersion, 'tool-input-v2');
  assert.equal(summarized.inputHash, 'sha256-input');
  assert.equal(summarized.body.kind, 'object');
  assert.ok(summarized.body.chars > 14);
  assert.match(summarized.body.sha256, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(summarized), /private prompt|one|two/);
});

test('metadata retains bounded tool context ranks without exposing input or result payloads', () => {
  const diagnostic = {
    resultCount: 18,
    omittedResultCount: 6,
    omittedTokensEstimate: 200,
    unattributedTokensEstimate: 1,
    projectedChars: 1600,
    projectedBytes: 1800,
    largestResults: {
      rank_1: {
        toolName: 'Read',
        inputHash: '0123456789abcdef',
        toolCallIdHash: 'fedcba9876543210',
        inputChars: 80,
        inputBytes: 92,
        projectedChars: 1000,
        projectedBytes: 1200,
        tokensEstimate: 400,
        inputHashBudgetExceeded: false,
        input: { path: '/private/business.json' },
        resultBody: 'PRIVATE_BUSINESS_BODY',
      },
    },
  };
  const value = summarizeAgentTracePayload({ toolResultBreakdown: diagnostic }) as {
    toolResultBreakdown: typeof diagnostic;
  };
  assert.equal(value.toolResultBreakdown.resultCount, 18);
  assert.equal(value.toolResultBreakdown.largestResults.rank_1.toolName, 'Read');
  assert.equal(value.toolResultBreakdown.largestResults.rank_1.inputHash, '0123456789abcdef');
  assert.equal(value.toolResultBreakdown.largestResults.rank_1.tokensEstimate, 400);
  assert.doesNotMatch(JSON.stringify(value), /PRIVATE_BUSINESS_BODY|private\/business/);
});

test('trace store serializes appends and exports metadata and detail JSONL', async () => {
  const root = await mkdtemp(join(tmpdir(), 'agent-trace-store-'));
  try {
    const config = resolveAgentTraceConfig(
      { AGENT_TRACE_LEVEL: 'detailed', AGENT_TRACE_DIR: root },
      root,
    );
    const store = new AgentTraceStore(config);
    const context: AgentTraceContext = {
      traceId: 'trace_test',
      runId: 'run_test',
      rootRunId: 'run_test',
      modelRequestId: 'model_test',
      level: 'detailed',
    };
    const start = store.createEvent({
      context,
      category: 'model',
      name: 'model.request.started',
      data: { authorization: 'Bearer hidden', model: 'test-model' },
    });
    const end = store.createEvent({
      context,
      category: 'model',
      name: 'model.request.completed',
    });
    store.append(start);
    store.append(end);
    store.appendDetail([start]);

    const exported = await store.exportTrace('trace_test');
    assert.ok(exported);
    assert.deepEqual(
      exported.events.map((event) => event.name),
      ['model.request.started', 'model.request.completed'],
    );
    assert.equal(exported.detailEvents.length, 1);
    assert.doesNotMatch(exported.ndjson + exported.detailNdjson, /Bearer hidden/);
    assert.match(exported.ndjson, /<redacted>/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('metadata-only ingestion re-summarizes client events and refuses detail events', async () => {
  const root = await mkdtemp(join(tmpdir(), 'agent-trace-metadata-ingest-'));
  try {
    const store = new AgentTraceStore(
      resolveAgentTraceConfig(
        {
          AGENT_TRACE_LEVEL: 'metadata',
          AGENT_TRACE_MAX_LEVEL: 'metadata',
          AGENT_TRACE_DIR: root,
        },
        root,
      ),
    );
    const context: AgentTraceContext = {
      traceId: 'trace_metadata_ingest',
      runId: 'run_metadata_ingest',
      rootRunId: 'run_metadata_ingest',
      level: 'detailed',
    };
    const event = store.createEvent({
      context,
      category: 'model',
      name: 'model.client.detail',
      data: { model: 'safe-model', prompt: 'private browser prompt' },
      error: {
        message:
          'Validation failed at C:\\Users\\private-user\\account.page.json and /workspace/private/account.page.json: content={"body":{"title":"PRIVATE_PAGE_BODY"}} token=private-token',
      },
    });

    assert.equal(store.appendMany([event]), 1);
    assert.equal(store.appendManyDetailed([event]), 0);
    const exported = await store.exportTrace(context.traceId);
    assert.ok(exported);
    assert.equal(exported.detailEvents.length, 0);
    assert.equal(exported.events[0]?.context.level, 'metadata');
    assert.equal(exported.events[0]?.data?.model, 'safe-model');
    const prompt = exported.events[0]?.data?.prompt as
      | { kind?: unknown; chars?: unknown; sha256?: unknown }
      | undefined;
    assert.equal(prompt?.kind, 'string');
    assert.equal(prompt?.chars, 22);
    assert.match(String(prompt?.sha256), /^[a-f0-9]{64}$/);
    assert.doesNotMatch(exported.ndjson, /private browser prompt/);
    assert.doesNotMatch(
      exported.ndjson,
      /private-user|workspace|account\.page|PRIVATE_PAGE_BODY|private-token/,
    );
    assert.match(exported.ndjson, /<path>/);
    assert.match(exported.ndjson, /<payload>/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('trace maintenance removes expired files without following arbitrary paths', async () => {
  const root = await mkdtemp(join(tmpdir(), 'agent-trace-retention-'));
  try {
    const config = resolveAgentTraceConfig(
      {
        AGENT_TRACE_LEVEL: 'metadata',
        AGENT_TRACE_DIR: root,
        AGENT_TRACE_RETENTION_DAYS: '1',
      },
      root,
    );
    const store = new AgentTraceStore(config);
    const context: AgentTraceContext = {
      traceId: 'trace_expired',
      runId: 'run_expired',
      rootRunId: 'run_expired',
      level: 'metadata',
    };
    store.append(store.createEvent({ context, category: 'run', name: 'run.started' }));
    await store.flush();
    const exported = await store.exportTrace('trace_expired');
    assert.ok(exported);
    const date = new Date().toISOString().slice(0, 10);
    const file = join(config.rootDir, date, 'trace_expired.jsonl');
    const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await utimes(file, old, old);

    await store.runMaintenance();
    assert.equal(await store.exportTrace('trace_expired'), undefined);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('trace storage failures never reject the agent-facing flush path', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'agent-trace-failure-'));
  const invalidRoot = join(temp, 'not-a-directory');
  await writeFile(invalidRoot, 'file blocks directory creation', 'utf8');
  const originalWarn = console.warn;
  console.warn = () => undefined;
  try {
    const store = new AgentTraceStore(
      resolveAgentTraceConfig(
        { AGENT_TRACE_LEVEL: 'metadata', AGENT_TRACE_DIR: invalidRoot },
        temp,
      ),
    );
    const context: AgentTraceContext = {
      traceId: 'trace_failure',
      runId: 'run_failure',
      rootRunId: 'run_failure',
      level: 'metadata',
    };
    store.append(store.createEvent({ context, category: 'run', name: 'run.started' }));
    await assert.doesNotReject(store.flush());
  } finally {
    console.warn = originalWarn;
    await rm(temp, { recursive: true, force: true });
  }
});

test('trace writer bounds queued work and drops detail/debug events first', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'agent-trace-queue-'));
  const invalidRoot = join(temp, 'not-a-directory');
  await writeFile(invalidRoot, 'file blocks directory creation', 'utf8');
  const warnings: string[] = [];
  const originalWarn = console.warn;
  console.warn = (message?: unknown) => warnings.push(String(message));
  try {
    const store = new AgentTraceStore(
      resolveAgentTraceConfig(
        {
          AGENT_TRACE_LEVEL: 'detailed',
          AGENT_TRACE_DIR: invalidRoot,
          AGENT_TRACE_QUEUE_MAX_EVENTS: '4',
          AGENT_TRACE_QUEUE_MAX_BYTES: '1048576',
          AGENT_TRACE_WRITER_FAILURE_THRESHOLD: '100',
        },
        temp,
      ),
    );
    const context: AgentTraceContext = {
      traceId: 'trace_queue',
      runId: 'run_queue',
      rootRunId: 'run_queue',
      level: 'detailed',
    };
    const createEvent = (name: string, level: 'debug' | 'info' = 'info') =>
      store.createEvent({ context, level, category: 'run', name });

    store.append(createEvent('run.one'));
    store.append(createEvent('run.two'));
    store.append(createEvent('run.three'));
    store.append(createEvent('run.detail', 'debug'), { detail: true });
    store.append(createEvent('run.four'));
    store.append(createEvent('run.five'));

    const queued = store.getWriterStatus();
    assert.equal(queued.queuedEvents, 4);
    assert.equal(queued.droppedEvents, 2);
    assert.match(warnings.join('\n'), /dropped detail\/debug event first/);
    await assert.doesNotReject(store.flush());
    assert.equal(store.getWriterStatus().queuedEvents, 0);
  } finally {
    console.warn = originalWarn;
    await rm(temp, { recursive: true, force: true });
  }
});

test('trace writer enters backoff after repeated disk failures without affecting the agent', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'agent-trace-backoff-'));
  const invalidRoot = join(temp, 'not-a-directory');
  await writeFile(invalidRoot, 'file blocks directory creation', 'utf8');
  const warnings: string[] = [];
  const originalWarn = console.warn;
  console.warn = (message?: unknown) => warnings.push(String(message));
  try {
    const store = new AgentTraceStore(
      resolveAgentTraceConfig(
        {
          AGENT_TRACE_LEVEL: 'metadata',
          AGENT_TRACE_DIR: invalidRoot,
          AGENT_TRACE_WRITER_FAILURE_THRESHOLD: '1',
          AGENT_TRACE_WRITER_BACKOFF_MS: '60000',
        },
        temp,
      ),
    );
    const context: AgentTraceContext = {
      traceId: 'trace_backoff',
      runId: 'run_backoff',
      rootRunId: 'run_backoff',
      level: 'metadata',
    };
    store.append(store.createEvent({ context, category: 'run', name: 'run.started' }));
    await assert.doesNotReject(store.flush());
    const failed = store.getWriterStatus();
    assert.equal(failed.consecutiveFailures, 1);
    assert.ok(failed.backoffUntil);

    store.append(store.createEvent({ context, category: 'run', name: 'run.retry' }));
    const backedOff = store.getWriterStatus();
    assert.equal(backedOff.queuedEvents, 0);
    assert.equal(backedOff.droppedEvents, 1);
    assert.match(warnings.join('\n'), /writer backing off/);
  } finally {
    console.warn = originalWarn;
    await rm(temp, { recursive: true, force: true });
  }
});

test('detail buffer preserves bounded head and tail and emits truncation evidence', () => {
  const config = resolveAgentTraceConfig({}, '/project');
  const store = new AgentTraceStore(config);
  const context: AgentTraceContext = {
    traceId: 'trace_buffer',
    runId: 'run_buffer',
    rootRunId: 'run_buffer',
    level: 'metadata',
  };
  const buffer = new AgentTraceDetailBuffer(500, 500);
  for (let index = 0; index < 20; index += 1) {
    buffer.add(
      store.createEvent({
        context,
        category: 'model',
        name: `model.chunk.${index}`,
        data: { value: 'x'.repeat(120) },
      }),
    );
  }
  const events = buffer.drain((omittedBytes) =>
    store.createEvent({
      context,
      level: 'warn',
      category: 'model',
      name: 'model.detail.truncated',
      data: { omittedBytes },
    }),
  );
  assert.ok(events.length < 20);
  assert.equal(events.at(-1)?.name, 'model.detail.truncated');
  assert.ok(Number(events.at(-1)?.data?.omittedBytes) > 0);
});

test('detail buffer retains head and tail previews for one oversized provider payload', () => {
  const store = new AgentTraceStore(resolveAgentTraceConfig({}, '/project'));
  const context: AgentTraceContext = {
    traceId: 'trace_large_payload',
    runId: 'run_large_payload',
    rootRunId: 'run_large_payload',
    level: 'metadata',
  };
  const buffer = new AgentTraceDetailBuffer(2_000, 6_000);
  buffer.add(
    store.createEvent({
      context,
      category: 'model',
      name: 'model.provider.input',
      data: { value: `HEAD-${'x '.repeat(10_000)}-TAIL` },
    }),
  );
  const events = buffer.drain((omittedBytes) =>
    store.createEvent({
      context,
      level: 'warn',
      category: 'model',
      name: 'model.detail.truncated',
      data: { omittedBytes },
    }),
  );

  const head = events.find((event) => event.name.endsWith('.payload_head'));
  const tail = events.find((event) => event.name.endsWith('.payload_tail'));
  assert.ok(head);
  assert.ok(tail);
  assert.match(String(head.data?.preview), /HEAD-/);
  assert.match(String(tail.data?.preview), /-TAIL/);
  assert.equal(events.at(-1)?.name, 'model.detail.truncated');
});

test('trace origin policy accepts local and same-origin callers only by default', () => {
  const config = resolveAgentTraceConfig({}, '/project');
  assert.equal(
    isAllowedTraceOrigin(new Headers({ origin: 'http://localhost:5173' }), config),
    true,
  );
  assert.equal(
    isAllowedTraceOrigin(
      new Headers({ origin: 'https://agent.example', host: 'agent.example' }),
      config,
    ),
    true,
  );
  assert.equal(
    isAllowedTraceOrigin(new Headers({ origin: 'https://evil.example' }), config),
    false,
  );
  assert.equal(
    isSameOriginTraceRequest(
      new Headers({ origin: 'https://agent.example', host: 'agent.example' }),
    ),
    true,
  );
  assert.equal(
    isSameOriginTraceRequest(
      new Headers({
        origin: 'https://agent.example',
        host: 'agent.example',
        'x-forwarded-proto': 'http',
      }),
    ),
    false,
  );
});

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
