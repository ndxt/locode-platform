import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { isLocodeExecutionFailure } from '../src/executionFeedback.js';
import {
  LOCODE_FILE_VERSION_CREATE_TOOL_NAME as fileCreate,
  LOCODE_FILE_VERSION_READ_TOOL_NAME as fileRead,
  LOCODE_FILE_VERSION_RESTORE_TOOL_NAME as fileRestore,
  LOCODE_PROJECT_VERSION_PUBLISH_TOOL_NAME as publish,
  LOCODE_PROJECT_VERSION_READ_TOOL_NAME as projectRead,
  LOCODE_PROJECT_VERSION_SAVE_TOOL_NAME as save,
} from '../src/projectVersionTools.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';

const app = 'version-app';
const apiPrefix = '/locode2/api';
const operationId = 'o'.repeat(22);
const target = { kind: 'document', sourceId: 'requirements-id' };
const command = {
  planId: 'p'.repeat(22),
  fingerprint: 'a'.repeat(64),
  expectedRevision: '9',
  expectedGeneration: '2',
  expectedHead: null,
  configRevision: '3',
  idempotencyKey: 'one-save',
};
const receipt = { operationId, operationType: 'SNAPSHOT', state: 'SUCCEEDED', phase: 'COMPLETED' };

function runtime(respond: (url: URL, method: string, body: unknown) => unknown) {
  const calls: string[] = [];
  const service = new LocodeArtifactService({
    applicationId: app,
    baseUrl: 'https://locode.test',
    apiPrefix,
    fetchImpl: async (input, init) => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url.pathname}${url.search}`);
      const data = respond(url, method, init?.body ? JSON.parse(String(init.body)) : undefined);
      return Response.json({ code: 0, data });
    },
  });
  return { calls, service, tools: createLocodeArtifactRuntimeTools(service) };
}

async function run(
  tools: ReturnType<typeof createLocodeArtifactRuntimeTools>,
  name: string,
  input: unknown,
  decision: 'allow' | 'deny' = 'deny',
) {
  const tool = tools.find((item) => item.name === name);
  assert.ok(tool, `Missing browser tool ${name}`);
  let permissions = 0;
  const iterator = tool.execute(input, {
    toolUseId: 'version-test',
    services: {
      sessionId: 'version-session',
      abortSignal: new AbortController().signal,
      permissionChannel: {
        async *request() {
          permissions++;
          yield* [];
          return { behavior: decision };
        },
      },
    },
  } as never);
  let step = await iterator.next();
  while (!step.done) step = await iterator.next();
  return { result: step.value, permissions };
}

test('browser lists all version tools and previews only the selected application', async () => {
  const { tools, calls } = runtime((url) => {
    if (url.pathname.endsWith('/object-current'))
      return {
        ...target,
        body: { applicationId: app, docId: target.sourceId, docType: 'plan', docContent: 'draft' },
      };
    if (url.pathname.endsWith('/status')) return { generation: '2' };
    assert.match(url.pathname, /\/(snapshot|release)-plans$/);
    return { planId: command.planId };
  });
  assert.deepEqual(
    tools
      .map(({ name }) => name)
      .filter((name) => /__locode_(project|file)_version__/.test(name))
      .sort(),
    [projectRead, save, publish, fileRead, fileCreate, fileRestore].sort(),
  );
  const wrongApp = await run(tools, projectRead, { view: 'status', applicationId: 'other-app' });
  assert.equal(wrongApp.result.isError, true);
  assert.match(wrongApp.result.content, /does not match service application/);
  assert.equal(calls.length, 0);

  for (const [name, input] of [
    [save, {}],
    [publish, {}],
    [fileCreate, target],
  ] as const) {
    const { result, permissions } = await run(tools, name, input);
    assert.equal(permissions, 0);
    assert.equal(result.isError, undefined);
    assert.equal(JSON.parse(result.content).preview, true);
  }
  assert.deepEqual(
    calls.map((call) => call.split('?')[0]).sort(),
    [
      `POST ${apiPrefix}/app/git/${app}/snapshot-plans`,
      `POST ${apiPrefix}/app/version/${app}/release-plans`,
      `GET ${apiPrefix}/app/git/${app}/object-current`,
      `GET ${apiPrefix}/app/git/${app}/status`,
    ].sort(),
  );
});

test('Git writes require browser permission and the current scope before the native POST', async () => {
  const { service, calls } = runtime((url, method, body) => {
    if (url.pathname.endsWith('/operations')) return null;
    if (url.pathname.endsWith('/snapshots')) {
      assert.equal(method, 'POST');
      assert.deepEqual(body, command);
    } else assert.ok(url.pathname.endsWith(`/operations/${operationId}`));
    return receipt;
  });
  let scopeCurrent = false;
  const tools = createLocodeArtifactRuntimeTools(service, {
    beforeConfirmedWrite: async () => {
      if (!scopeCurrent) throw new Error('Project changed');
    },
  });
  const execute = { confirmWrite: true, command };
  for (const [name, input] of [
    [save, execute],
    [publish, { confirmWrite: true, command: { ...command, versionLabel: '1.0' } }],
    [
      fileCreate,
      {
        ...target,
        confirmWrite: true,
        expectedGeneration: '2',
        idempotencyKey: 'one-file',
      },
    ],
  ] as const) {
    const denied = await run(tools, name, input);
    assert.equal(denied.permissions, 1);
    assert.equal(denied.result.isError, true);
  }
  const stale = await run(tools, save, execute, 'allow');
  assert.equal(stale.result.isError, true);
  assert.match(stale.result.content, /Project changed/);
  assert.equal(calls.length, 0);
  scopeCurrent = true;
  const allowed = await run(tools, save, execute, 'allow');
  assert.equal(allowed.permissions, 1);
  assert.equal(allowed.result.isError, undefined);
  assert.deepEqual(JSON.parse(allowed.result.content).operation, receipt);
  assert.deepEqual(calls, [
    `GET ${apiPrefix}/app/version/${app}/operations?idempotencyKey=one-save`,
    `POST ${apiPrefix}/app/git/${app}/snapshots`,
    `GET ${apiPrefix}/app/version/${app}/operations/${operationId}`,
  ]);
});

test('file restoration through the browser returns its stage for a later draft commit', async () => {
  const selection = { ...target, commitId: 'b'.repeat(40) };
  const effects: string[] = [];
  const tools = createLocodeArtifactRuntimeTools({
    applicationId: app,
    withRequestSignal() {
      return this;
    },
    async stageFileVersionRestore(input: unknown) {
      assert.deepEqual(input, selection);
      effects.push('stage');
      return { ok: true, stageId: 'review-this-stage', saved: false, published: false };
    },
    async commitStage() {
      effects.push('commit');
    },
  } as never);
  const { result, permissions } = await run(tools, fileRestore, selection);
  assert.equal(permissions, 0);
  assert.equal(result.isError, undefined);
  assert.equal(JSON.parse(result.content).stageId, 'review-this-stage');
  assert.deepEqual(effects, ['stage']);
});

test('browser marks unknown or failed writes as errors while returning a failed receipt on read', async () => {
  const failed = { ...receipt, state: 'FAILED', phase: 'PREPARED' };
  const { tools, calls } = runtime((url, _method, body) => {
    if (url.pathname.endsWith('/operations')) return null;
    if (url.pathname.endsWith('/snapshots')) {
      if ((body as typeof command).idempotencyKey === command.idempotencyKey)
        throw new Error('connection lost after dispatch');
      return failed;
    }
    assert.ok(url.pathname.endsWith(`/operations/${operationId}`));
    return failed;
  });
  const unknown = await run(tools, save, { confirmWrite: true, command }, 'allow');
  assert.equal(unknown.result.isError, true);
  assert.equal(JSON.parse(unknown.result.content).state, 'UNKNOWN');
  assert.equal(calls.filter((call) => call.startsWith('POST ')).length, 1);

  const failedCommand = {
    ...command,
    planId: 'q'.repeat(22),
    idempotencyKey: 'separate-failed-save',
  };
  const rejected = await run(tools, save, { confirmWrite: true, command: failedCommand }, 'allow');
  assert.equal(rejected.result.isError, true);
  assert.equal(JSON.parse(rejected.result.content).state, 'FAILED');

  const checked = await run(tools, projectRead, { view: 'operation', operationId });
  assert.equal(checked.permissions, 0);
  assert.equal(checked.result.isError, undefined);
  assert.deepEqual(JSON.parse(checked.result.content), failed);
  assert.equal(isLocodeExecutionFailure(save, { ...failed, commandVerified: true }), true);
  assert.equal(isLocodeExecutionFailure(projectRead, failed), false);
});
