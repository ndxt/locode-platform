import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeBackendClient, LocodeBackendError } from '../src/client.js';
import { LocodeProjectVersionService } from '../src/projectVersionService.js';

const applicationId = 'app-one';
const apiPrefix = '/apis/locode';
const generation = '9007199254740993';
const revision = '9007199254740995';
const configRevision = '9007199254740997';
const operationId = 'o'.repeat(22);
const commitId = 'a'.repeat(40);

interface RequestCall {
  url: URL;
  method: string;
  headers: Headers;
  body: unknown;
}

function response(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ code: 0, data }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function object(value: unknown): Record<string, unknown> {
  assert.ok(value !== null && typeof value === 'object' && !Array.isArray(value));
  return value as Record<string, unknown>;
}

function fixture(
  responder: (call: RequestCall, index: number) => Response | Promise<Response>,
  appId = applicationId,
) {
  const calls: RequestCall[] = [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://locode.example',
    apiPrefix,
    auth: { kind: 'session', token: 'test-session-token' },
    fetchImpl: async (url, init) => {
      const call = {
        url: new URL(String(url)),
        method: init?.method ?? 'GET',
        headers: new Headers(init?.headers),
        body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
      };
      calls.push(call);
      return responder(call, calls.length - 1);
    },
  });
  return { calls, service: new LocodeProjectVersionService(client, appId) };
}

function command() {
  return {
    planId: 'p'.repeat(22),
    fingerprint: 'b'.repeat(64),
    idempotencyKey: 'original-save-key',
    expectedRevision: revision,
    expectedGeneration: generation,
    expectedHead: null,
    configRevision,
  };
}

function operation(overrides: Record<string, unknown> = {}) {
  return {
    operationId,
    operationType: 'SNAPSHOT',
    state: 'SUCCEEDED',
    phase: 'COMPLETED',
    expectedRevision: revision,
    expectedGeneration: generation,
    commitId,
    counts: { page: 3, api: 2 },
    syncStatus: 'LOCAL_ONLY',
    ...overrides,
  };
}

test('project version reads use the selected application and preserve native receipts', async () => {
  const receipt = operation({ state: 'NEEDS_REVIEW', phase: 'LOCAL_COMMITTED' });
  const pending = [receipt];
  const { service, calls } = fixture((call) => {
    if (call.url.pathname.endsWith('/operations'))
      return response(call.url.searchParams.has('pending') ? pending : receipt);
    if (call.url.pathname.endsWith(`/operations/${operationId}`)) return response(receipt);
    if (call.url.pathname.endsWith('/commits')) return response([{ commitId }]);
    if (call.url.pathname.endsWith('/releases')) return response([{ versionId: 'release-one' }]);
    return response({ generation, projectRevision: revision });
  });

  assert.deepEqual(await service.read({ view: 'status' }), {
    generation,
    projectRevision: revision,
  });
  assert.deepEqual(await service.read({ view: 'history', limit: 17 }), [{ commitId }]);
  assert.deepEqual(await service.read({ view: 'releases', limit: 9 }), [
    { versionId: 'release-one' },
  ]);
  assert.deepEqual(await service.read({ view: 'pending' }), pending);
  assert.deepEqual(await service.read({ view: 'operation', operationId }), receipt);
  assert.deepEqual(
    await service.read({ view: 'operation', idempotencyKey: 'key+with&punctuation' }),
    receipt,
  );
  assert.deepEqual(
    calls.map((call) => [call.url.pathname, call.url.search]),
    [
      [`${apiPrefix}/app/git/${applicationId}/status`, ''],
      [`${apiPrefix}/app/git/${applicationId}/commits`, '?limit=17'],
      [`${apiPrefix}/app/version/${applicationId}/releases`, '?limit=9'],
      [`${apiPrefix}/app/version/${applicationId}/operations`, '?pending=true'],
      [`${apiPrefix}/app/version/${applicationId}/operations/${operationId}`, ''],
      [
        `${apiPrefix}/app/version/${applicationId}/operations`,
        '?idempotencyKey=key%2Bwith%26punctuation',
      ],
    ],
  );
  for (const call of calls) {
    assert.equal(call.method, 'GET');
    assert.equal(call.headers.get('x-auth-token'), 'test-session-token');
    assert.equal(call.body, undefined);
  }
});

test('Git configuration exposes public fields without credential material', async () => {
  const { service, calls } = fixture(() =>
    response({
      enabled: true,
      repositoryUrl: 'https://git.example/project.git',
      hasCredential: true,
      configRevision,
      token: 'must-not-leave-service',
      encryptedToken: 'must-not-leave-service-either',
      credentials: { password: 'also-private' },
    }),
  );
  const result = object(await service.read({ view: 'config' }));
  assert.equal(result.enabled, true);
  assert.equal(result.hasCredential, true);
  assert.equal(result.configRevision, configRevision);
  assert.doesNotMatch(JSON.stringify(result), /must-not-leave-service|also-private/);
  assert.equal(calls[0]!.url.pathname, `${apiPrefix}/app/git/${applicationId}/config`);
});

test('operation lookup requires exactly one original identity before any backend request', async () => {
  const { service, calls } = fixture(() => response(null));
  for (const input of [
    { view: 'operation' as const },
    { view: 'operation' as const, operationId, idempotencyKey: 'key' },
  ]) {
    await assert.rejects(() => service.read(input));
  }
  assert.equal(calls.length, 0);
});

test('a direct operation-ID query cannot return a different original receipt', async () => {
  const { service, calls } = fixture(() => response(operation({ operationId: 'z'.repeat(22) })));
  await assert.rejects(() => service.read({ view: 'operation', operationId }));
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.method, 'GET');
});

test('project save preview freezes a native plan without creating a Git snapshot', async () => {
  const plan = { ...command(), canExecute: true, counts: { document: 4 } };
  const { service, calls } = fixture(() => response(plan));
  const result = object(await service.save({}));
  assert.equal(result.preview, true);
  assert.equal(result.applicationId, applicationId);
  assert.deepEqual(result.plan, plan);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.method, 'POST');
  assert.equal(calls[0]!.url.pathname, `${apiPrefix}/app/git/${applicationId}/snapshot-plans`);
});

test('release preview sends the version label and note only to the native plan endpoint', async () => {
  const plan = { ...command(), versionLabel: '2.4.0', note: 'Release notes\nSecond line' };
  const { service, calls } = fixture(() => response(plan));
  const result = object(await service.publish({ versionLabel: '2.4.0', note: plan.note }));
  assert.equal(result.preview, true);
  assert.deepEqual(result.plan, plan);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.method, 'POST');
  assert.equal(calls[0]!.url.pathname, `${apiPrefix}/app/version/${applicationId}/release-plans`);
  assert.deepEqual(calls[0]!.body, { versionLabel: '2.4.0', note: plan.note });
});

test('snapshot execution preserves original CAS strings and verifies the returned operation', async () => {
  const nativeCommand = { ...command(), note: '  Keep this exact note\n  ' };
  const accepted = operation({ state: 'RUNNING', phase: 'LOCAL_COMMITTED', counts: { page: 1 } });
  const verified = operation();
  const { service, calls } = fixture((call) => {
    if (call.url.pathname.endsWith('/operations')) return response(null);
    if (call.url.pathname.endsWith('/snapshots')) return response(accepted);
    if (call.url.pathname.endsWith(`/operations/${operationId}`)) return response(verified);
    throw new Error(`Unexpected request: ${call.method} ${call.url.pathname}`);
  });
  const result = object(await service.save({ confirmWrite: true, command: nativeCommand }));
  assert.deepEqual(result.operation, verified);
  assert.equal(result.state, 'SUCCEEDED');
  assert.equal(result.syncStatus, 'LOCAL_ONLY');
  assert.equal(calls.length, 3);
  const write = calls.find((call) => call.method === 'POST')!;
  assert.deepEqual(write.body, nativeCommand);
  assert.equal(write.headers.get('X-Project-Generation'), generation);
  assert.equal(calls[0]!.url.searchParams.get('idempotencyKey'), nativeCommand.idempotencyKey);
  assert.equal(calls[2]!.method, 'GET');
});

test('release execution uses the frozen command without republishing individual resources', async () => {
  const nativeCommand = { ...command(), idempotencyKey: 'original-release-key' };
  const receipt = operation({ operationType: 'RELEASE', tagName: 'V2.4.0' });
  const { service, calls } = fixture((call) =>
    response(call.url.pathname.endsWith('/operations') ? null : receipt),
  );
  const result = object(await service.publish({ confirmWrite: true, command: nativeCommand }));
  assert.deepEqual(result.operation, receipt);
  assert.equal(calls.filter((call) => call.method === 'POST').length, 1);
  const write = calls.find((call) => call.method === 'POST')!;
  assert.equal(write.url.pathname, `${apiPrefix}/app/version/${applicationId}/releases`);
  assert.deepEqual(write.body, nativeCommand);
  assert.equal(write.headers.get('X-Project-Generation'), generation);
});

test('an existing original key is observed without claiming that new parameters were executed', async () => {
  const previous = operation({ state: 'NEEDS_REVIEW', phase: 'LOCAL_COMMITTED' });
  const { service, calls } = fixture(() => response(previous));
  const result = object(
    await service.save({
      confirmWrite: true,
      command: { ...command(), note: 'A potentially different request' },
    }),
  );
  assert.equal(result.existing, true);
  assert.equal(result.writeAttempted, false);
  assert.equal(result.commandVerified, false);
  assert.equal(result.state, 'NEEDS_REVIEW');
  assert.deepEqual(result.operation, previous);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.method, 'GET');
});

test('an explicit native success envelope without data means the original key was not found', async () => {
  const { service, calls } = fixture((call) => {
    if (call.url.pathname.endsWith('/operations')) {
      return new Response(JSON.stringify({ code: 0, message: 'OK' }), {
        headers: { 'content-type': 'application/json' },
      });
    }
    return response(operation());
  });
  const result = object(await service.save({ confirmWrite: true, command: command() }));
  assert.equal(result.state, 'SUCCEEDED');
  assert.equal(result.commandVerified, true);
  assert.equal(calls.filter((call) => call.method === 'POST').length, 1);
});

test('an empty HTTP response or 404 is not proof that the original key is unused', async () => {
  for (const status of [204, 404]) {
    const { service, calls } = fixture(() => new Response(null, { status }));
    await assert.rejects(() => service.save({ confirmWrite: true, command: command() }));
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.method, 'GET');
  }
});

test('an existing key belonging to a different operation type cannot count as this save', async () => {
  const { service, calls } = fixture(() => response(operation({ operationType: 'RELEASE' })));
  await assert.rejects(() => service.save({ confirmWrite: true, command: command() }));
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.method, 'GET');
});

test('a lost mutation response remains UNKNOWN and never triggers a replacement write', async () => {
  const nativeCommand = command();
  const { service, calls } = fixture((call) => {
    if (call.method === 'POST') throw new TypeError('Connection closed after submission');
    return response(null);
  });
  const result = object(await service.save({ confirmWrite: true, command: nativeCommand }));
  assert.equal(result.state, 'UNKNOWN');
  assert.equal(result.idempotencyKey, nativeCommand.idempotencyKey);
  assert.equal(result.operation, null);
  assert.deepEqual(object(result.originalRequest).command, nativeCommand);
  assert.equal(calls.filter((call) => call.method === 'POST').length, 1);
  assert.equal(
    calls.some((call) => call.url.pathname.endsWith('/snapshot-plans')),
    false,
  );
});

test('a successful POST with unavailable independent receipt does not invent success', async () => {
  const { service, calls } = fixture((call) => {
    if (call.url.pathname.endsWith('/operations')) return response(null);
    if (call.method === 'POST') return response(operation());
    throw new TypeError('Receipt endpoint unavailable');
  });
  const result = object(await service.save({ confirmWrite: true, command: command() }));
  assert.equal(result.state, 'UNKNOWN');
  assert.equal(calls.filter((call) => call.method === 'POST').length, 1);
});

test('native precondition rejection is preserved without obtaining a new plan or retrying', async () => {
  const { service, calls } = fixture((call) => {
    if (call.method === 'GET') return response(null);
    return new Response(
      JSON.stringify({ code: 701, message: 'stale_plan', data: { expectedGeneration: '10' } }),
      { headers: { 'content-type': 'application/json' } },
    );
  });
  await assert.rejects(
    () => service.save({ confirmWrite: true, command: command() }),
    (error: unknown) => {
      assert.ok(error instanceof LocodeBackendError);
      assert.equal(error.businessCode, 701);
      assert.match(error.message, /stale_plan/);
      return true;
    },
  );
  assert.equal(calls.filter((call) => call.method === 'POST').length, 1);
  assert.equal(
    calls.some((call) => call.url.pathname.endsWith('/snapshot-plans')),
    false,
  );
});

test('invalid numeric CAS input is rejected before network IO rather than rounded', async () => {
  const { service, calls } = fixture(() => response(null));
  for (const field of ['expectedGeneration', 'expectedRevision', 'configRevision']) {
    await assert.rejects(() =>
      service.save({
        confirmWrite: true,
        command: { ...command(), [field]: Number.MAX_SAFE_INTEGER + 2 },
      }),
    );
  }
  assert.equal(calls.length, 0);
});

test('single-file reads encode native source IDs as query values inside the selected application', async () => {
  const sourceId = 'document+id&name/part';
  const current = {
    kind: 'document',
    sourceId,
    state: 'CURRENT',
    body: { applicationId, docId: sourceId, docType: 'requirement', docContent: '# Draft' },
  };
  const { service, calls } = fixture(() => response(current));
  assert.deepEqual(
    await service.fileRead({ view: 'current', kind: 'document', sourceId }),
    current,
  );
  assert.equal(calls[0]!.url.pathname, `${apiPrefix}/app/git/${applicationId}/object-current`);
  assert.equal(calls[0]!.url.searchParams.get('kind'), 'document');
  assert.equal(calls[0]!.url.searchParams.get('sourceId'), sourceId);
  assert.equal(calls[0]!.url.searchParams.has('name'), false);
  assert.equal(calls[0]!.method, 'GET');
});

test('single-file creation previews saved native content and project state without creating a commit', async () => {
  const current = {
    kind: 'page',
    sourceId: 'page-one',
    state: 'DRAFT',
    body: { applicationId, pageId: 'page-one' },
  };
  const status = { generation, projectRevision: revision, head: commitId };
  const { service, calls } = fixture((call) =>
    response(call.url.pathname.endsWith('/object-current') ? current : status),
  );
  const result = object(await service.fileCreate({ kind: 'page', sourceId: 'page-one' }));
  assert.equal(result.preview, true);
  assert.equal(result.savedContentOnly, true);
  assert.deepEqual(result.current, current);
  assert.deepEqual(result.status, status);
  assert.equal(calls.length, 2);
  assert.equal(
    calls.every((call) => call.method === 'GET'),
    true,
  );
});

test('confirmed single-file creation sends one native object commit and retains its receipt', async () => {
  const input = {
    confirmWrite: true,
    kind: 'document' as const,
    sourceId: 'ontology-draft-one',
    expectedGeneration: generation,
    idempotencyKey: 'original-file-key',
    note: 'Saved ontology draft',
  };
  const receipt = operation({ counts: { document: 1 }, syncStatus: 'REMOTE_VERIFIED' });
  const { service, calls } = fixture((call) =>
    response(call.url.pathname.endsWith('/operations') ? null : receipt),
  );
  const result = object(await service.fileCreate(input));
  assert.deepEqual(result.operation, receipt);
  assert.equal(result.syncStatus, 'REMOTE_VERIFIED');
  const writes = calls.filter((call) => call.method === 'POST');
  assert.equal(writes.length, 1);
  assert.equal(writes[0]!.url.pathname, `${apiPrefix}/app/git/${applicationId}/object-commits`);
  const { confirmWrite: _, ...nativeCommand } = input;
  assert.deepEqual(writes[0]!.body, nativeCommand);
  assert.equal(writes[0]!.headers.get('X-Project-Generation'), generation);
});

test('the independent operation readback cannot substitute another operation or operation type', async () => {
  for (const conflicting of [
    operation({ operationId: 'z'.repeat(22) }),
    operation({ operationType: 'RELEASE' }),
  ]) {
    const { service, calls } = fixture((call) => {
      if (call.url.pathname.endsWith('/operations')) return response(null);
      return response(call.method === 'POST' ? operation() : conflicting);
    });
    const result = object(await service.save({ confirmWrite: true, command: command() }));
    assert.equal(result.state, 'UNKNOWN');
    assert.equal(result.operation, null);
    assert.equal(result.operationId, operationId);
    assert.equal(calls.filter((call) => call.method === 'POST').length, 1);
  }
});

test('a native incomplete execution stays incomplete with its exact counts and sync status', async () => {
  const native = operation({
    state: 'NEEDS_REVIEW',
    phase: 'BRANCH_PUSHED',
    syncStatus: 'REMOTE_UNKNOWN',
    counts: { document: 7, page: 0 },
    error: { code: 'remote_result_unknown', detail: 'Inspect the original operation.' },
  });
  const { service, calls } = fixture((call) =>
    response(call.url.pathname.endsWith('/operations') ? null : native),
  );
  const result = object(await service.save({ confirmWrite: true, command: command() }));
  assert.equal(result.state, 'NEEDS_REVIEW');
  assert.equal(result.syncStatus, 'REMOTE_UNKNOWN');
  assert.deepEqual(result.operation, native);
  assert.equal(calls.filter((call) => call.method === 'POST').length, 1);
});

test('release execution rejects label or note overrides before network IO', async () => {
  const { service, calls } = fixture(() => response(null));
  for (const override of [
    { versionLabel: 'new-label' },
    { note: 'Changed after review' },
    { command: { ...command(), note: 'Not a release command field' } },
  ]) {
    await assert.rejects(() =>
      service.publish({ confirmWrite: true, command: command(), ...override }),
    );
  }
  assert.equal(calls.length, 0);
});

test('file content reads the exact matching draft BODY without changing embedded source text', async () => {
  const sourceId = 'react-page-one';
  const path = '.locode/pages/react-page-one/draft.json';
  const source = 'export default function Page() {\r\n  return <div>Test</div>;\r\n}\r\n';
  const body = { applicationId, pageId: sourceId, pageType: 'react-page', pageContent: source };
  const manifest = {
    sourceApplicationId: applicationId,
    snapshotType: 'DRAFT',
    objects: [
      {
        objectKey: { kind: 'page', portableKey: 'another-page' },
        sourceKey: { pageId: 'another-page' },
        definitions: [
          { state: 'DRAFT', version: '0', locations: [{ role: 'BODY', path: 'wrong.json' }] },
        ],
      },
      {
        objectKey: { kind: 'page', portableKey: sourceId },
        sourceKey: { pageId: sourceId },
        definitions: [
          { state: 'PUBLISHED', version: '1', locations: [{ role: 'BODY', path: 'formal.json' }] },
          { state: 'DRAFT', version: '0', locations: [{ role: 'BODY', path }] },
        ],
      },
    ],
  };
  const { service, calls } = fixture((call) =>
    response(
      call.url.pathname.endsWith('/files')
        ? { path, text: JSON.stringify(body) }
        : { commitId, manifest },
    ),
  );
  const result = object(
    await service.fileRead({ view: 'content', kind: 'page', sourceId, commitId }),
  );
  assert.deepEqual(result, {
    kind: 'page',
    sourceId,
    commitId,
    path,
    state: 'DRAFT',
    version: '0',
    body,
  });
  assert.equal(object(result.body).pageContent, source);
  assert.equal(calls.length, 2);
  assert.equal(calls[1]!.url.searchParams.get('path'), path);
  assert.equal(
    calls.every((call) => call.method === 'GET'),
    true,
  );
});

test('fixed file content rejects foreign projects, ambiguous objects and pointer locations', async () => {
  const sourceId = 'document-one';
  const entry = {
    objectKey: { kind: 'document', portableKey: sourceId },
    sourceKey: { docId: sourceId },
    definitions: [
      {
        state: 'CURRENT',
        version: '0',
        locations: [{ role: 'BODY', path: '.locode/documents/document-one.json' }],
      },
    ],
  };
  const manifest = { sourceApplicationId: applicationId, snapshotType: 'DRAFT', objects: [entry] };
  for (const invalidManifest of [
    { ...manifest, sourceApplicationId: 'other-application' },
    { ...manifest, objects: [entry, entry] },
    {
      ...manifest,
      objects: [
        {
          ...entry,
          definitions: [
            {
              ...entry.definitions[0],
              locations: [{ role: 'BODY', path: 'shared.json', pointer: '/0' }],
            },
          ],
        },
      ],
    },
  ]) {
    const { service, calls } = fixture(() => response({ commitId, manifest: invalidManifest }));
    await assert.rejects(() =>
      service.fileRead({ view: 'content', kind: 'document', sourceId, commitId }),
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.method, 'GET');
  }
});

test('native file bodies cannot leak another application, another object or internal workspace state', async () => {
  const sourceId = 'document-one';
  const body = { applicationId, docId: sourceId, docType: 'ontology', docContent: { objects: [] } };
  for (const invalidBody of [
    { ...body, applicationId: 'other-application' },
    { ...body, docId: 'another-document' },
    { ...body, optApiId: 'not-a-document' },
    { ...body, docType: 'workspace' },
    { ...body, deleted: 'T' },
  ]) {
    const { service, calls } = fixture(() =>
      response({ kind: 'document', sourceId, state: 'CURRENT', body: invalidBody }),
    );
    await assert.rejects(() => service.fileRead({ view: 'current', kind: 'document', sourceId }));
    assert.equal(calls.length, 1);
  }
});

test('published workflow selection compares native version strings without losing precision', async () => {
  const sourceId = 'workflow-one';
  const olderVersion = '9007199254740992';
  const latestVersion = '9007199254740993';
  const path = `.locode/flows/${sourceId}/${latestVersion}.json`;
  const body = { applicationId, flowCode: sourceId, version: latestVersion };
  const manifest = {
    sourceApplicationId: applicationId,
    snapshotType: 'DRAFT',
    objects: [
      {
        objectKey: { kind: 'flow', portableKey: sourceId },
        sourceKey: { flowCode: sourceId },
        definitions: [olderVersion, latestVersion].map((version) => ({
          state: 'PUBLISHED',
          version,
          locations: [{ role: 'BODY', path: `.locode/flows/${sourceId}/${version}.json` }],
        })),
      },
    ],
  };
  const { service, calls } = fixture((call) =>
    response(
      call.url.pathname.endsWith('/files')
        ? { path, text: JSON.stringify(body) }
        : { commitId, manifest },
    ),
  );
  const result = object(
    await service.fileRead({ view: 'content', kind: 'flow', sourceId, commitId }),
  );
  assert.equal(result.version, latestVersion);
  assert.equal(calls[1]!.url.searchParams.get('path'), path);
});
