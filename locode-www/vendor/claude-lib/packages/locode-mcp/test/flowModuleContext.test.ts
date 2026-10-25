import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeBackendClient, LocodeBackendError } from '../src/client.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { createLocodeMcpServer } from '../src/server.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { LocodeFlowModuleContextService } from '../src/flowModuleContextService.js';
import { LocodePartialWriteError } from '../src/partialWrite.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import {
  LOCODE_FLOW_READ_MODULE_CONTEXT_TOOL_NAME as READ,
  LOCODE_FLOW_READ_ASSIGNMENT_CONTEXT_TOOL_NAME as ASSIGNMENT,
  LOCODE_FLOW_UPDATE_MODULE_CONTEXT_TOOL_NAME as UPDATE,
  LOCODE_FLOW_UPDATE_ORGANIZATION_DICTIONARY_TOOL_NAME as DICTIONARY,
  LOCODE_INTERNAL_TOOLS,
  LOCODE_ARTIFACT_TOOLS,
  LOCODE_SKILL_READ_TOOL_NAME,
} from '../src/toolDefinitions.js';
import { validateLocodeToolInput } from '../src/toolInputValidation.js';
import { isMcpPersistentWriteToolCall } from '../src/activity.js';

const beforeFingerprint = 'a'.repeat(64);
const afterFingerprint = 'b'.repeat(64);
const mutation = {
  moduleId: 'module',
  kind: 'role' as const,
  entries: [{ roleCode: 'applicant', roleName: 'Applicant' }],
  expectedFingerprint: beforeFingerprint,
};

test('module target trimming is shared by reads, preview, confirmation and independent readback', async () => {
  const f = fixture();
  const context = await f.service.readModuleContext({ moduleId: ' module ' });
  assert.equal(context.moduleId, 'module');
  const assignment = await f.service.readAssignmentContext({ moduleId: '\tmodule\n' });
  assert.equal(assignment.moduleId, 'module');
  const supplied = {
    ...mutation,
    moduleId: ' module ',
    entries: [{ roleCode: 'applicant', roleName: '  keep label  ' }],
  };
  const original = structuredClone(supplied);
  await f.service.updateModuleContext(supplied);
  const saved = await f.service.updateModuleContext({ ...supplied, confirmWrite: true });
  assert.equal((saved as { moduleId: string }).moduleId, 'module');
  assert.ok(f.calls.every((call) => call.path.endsWith('/module')));
  for (const call of f.calls.filter((call) => call.method === 'POST')) {
    assert.deepEqual((call.body as { entries: unknown }).entries, supplied.entries);
  }
  assert.deepEqual(supplied, original);
});

test('large module and organization batches are admitted without an independent entry quota', () => {
  validateLocodeToolInput(UPDATE, {
    ...mutation,
    entries: Array.from({ length: 101 }, (_, index) => ({ roleCode: `role-${index}` })),
  });
  validateLocodeToolInput(DICTIONARY, {
    ...mutation,
    kind: 'rank',
    entries: Array.from({ length: 101 }, (_, index) => ({ dataCode: `rank-${index}` })),
  });
});

function fixture(
  mode:
    | 'normal'
    | 'foreign'
    | 'readback-failed'
    | 'readback-mismatch'
    | 'lost'
    | 'http500'
    | 'http502'
    | 'http503'
    | 'protocol'
    | 'native-rejected' = 'normal',
) {
  let fingerprint = beforeFingerprint;
  let confirmed = false;
  const calls: Array<{ method: string; path: string; generation: string | null; body: unknown }> =
    [];
  const dictionary = (kind: string) => ({
    catalogCode: `tenant-${kind}`,
    topUnit: 'tenant',
    catalogStyle: 'F',
    catalogType: 'L',
    entries: [],
    fingerprint,
  });
  const client = new LocodeBackendClient({
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const target = new URL(String(url));
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({
        method,
        path: target.pathname,
        generation: new Headers(init?.headers).get('X-Project-Generation'),
        body,
      });
      assert.equal(target.searchParams.get('applicationId'), 'app');
      if (method === 'POST') {
        if (mode === 'foreign')
          return Response.json({ code: 611, message: 'Native module application mismatch' });
        assert.equal(body.applicationId, undefined);
        if (mode === 'native-rejected')
          return Response.json({
            code: 611,
            message: 'Generation changed',
            data: {
              object: { status: 'rejected', code: 'PROJECT_GENERATION_CHANGED', retryable: false },
            },
          });
        if (body.confirmWrite) {
          confirmed = true;
          fingerprint = mode === 'readback-mismatch' ? beforeFingerprint : afterFingerprint;
          if (mode === 'lost') throw new Error('lost receipt');
          if (mode.startsWith('http'))
            return Response.json(
              { message: 'Upstream failed after commit' },
              { status: Number(mode.slice(4)) },
            );
          if (mode === 'protocol') return Response.json({ code: 'unexpected', data: null });
        }
        return Response.json({
          code: 0,
          data: {
            before: { fingerprint: beforeFingerprint },
            expectedFingerprint: beforeFingerprint,
            proposedFingerprint: afterFingerprint,
            diff: [{ before: null, after: mutation.entries[0] }],
            confirmed: body.confirmWrite === true,
            requiresConfirmation: body.confirmWrite !== true,
            updated: body.confirmWrite === true,
            after: { fingerprint: afterFingerprint },
          },
        });
      }
      if (confirmed && mode === 'readback-failed') throw new Error('independent read failed');
      const scope = { applicationId: mode === 'foreign' ? 'foreign' : 'app', moduleId: 'module' };
      if (target.pathname.includes('assignment-context'))
        return Response.json({
          code: 0,
          data: {
            ...scope,
            topUnit: 'tenant',
            roleTypes: { XZ: 'Rank', GW: 'Station', BJ: 'Business' },
            ranks: dictionary('RT'),
            stations: dictionary('ST'),
            units: [],
            candidates: [],
            requiresUnitSelection: !target.searchParams.has('unitCode'),
          },
        });
      return Response.json({
        code: 0,
        data: {
          ...scope,
          moduleName: 'Module',
          commonModuleId: 'common',
          variables: [],
          stages: [],
          roles: [],
          organizes: [],
          fingerprint,
        },
      });
    },
  });
  const artifactService = new LocodeArtifactService({
    client,
    applicationId: 'app',
    moduleId: 'module',
    projectGeneration: '7',
  });
  Object.assign(artifactService, {
    recordMcpHeartbeat: async () => undefined,
    recordMcpActivity: async (event: unknown) => event,
  });
  return {
    service: new LocodeFlowModuleContextService({
      client,
      applicationId: 'app',
      expectedGeneration: () => '7',
    }),
    calls,
    artifactService,
    committed: () => confirmed,
  };
}

test('four native context tools share canonical schemas and register both embedded and stdio names', () => {
  for (const name of [READ, ASSIGNMENT, UPDATE, DICTIONARY]) {
    assert.ok(LOCODE_INTERNAL_TOOLS.some((tool) => tool.name === name));
    assert.ok(
      LOCODE_ARTIFACT_TOOLS.some(
        (tool) => tool.name === name.replace('mcp__locode_', '').replace('__', '_'),
      ),
    );
  }
  for (const input of [
    { ...mutation, entries: [{ roleCode: 'r', moduleId: 'common' }] },
    { ...mutation, entries: [{ roleCode: 'r', roleOrder: 'first' }] },
    { ...mutation, kind: 'unknown' },
  ])
    assert.throws(() => validateLocodeToolInput(UPDATE, input), /LOCODE_TOOL_INPUT_INVALID/);
  assert.throws(
    () => validateLocodeToolInput(ASSIGNMENT, { moduleId: 'module', roleCode: 'r' }),
    /LOCODE_TOOL_INPUT_INVALID/,
  );
  assert.throws(
    () =>
      validateLocodeToolInput(DICTIONARY, {
        ...mutation,
        kind: 'rank',
        entries: [{ dataCode: 'r', dataValue: 'Rank', dataStyle: 'S' }],
      }),
    /LOCODE_TOOL_INPUT_INVALID/,
  );
  assert.equal(isMcpPersistentWriteToolCall(UPDATE, mutation), false);
  assert.equal(isMcpPersistentWriteToolCall(UPDATE, { ...mutation, confirmWrite: true }), true);
});

test('native module mutation previews then sends generation and independently rereads its fingerprint', async () => {
  const f = fixture();
  const preview = (await f.service.updateModuleContext(mutation)) as { updated: boolean };
  assert.equal(preview.updated, false);
  assert.equal(f.calls.at(-1)?.generation, null);
  const saved = await f.service.updateModuleContext({ ...mutation, confirmWrite: true });
  assert.equal(saved.readback, true);
  assert.equal(f.calls.filter((call) => call.method === 'POST').at(-1)?.generation, '7');
  assert.equal(f.calls.at(-1)?.method, 'GET');
  assert.equal(saved.after.fingerprint, afterFingerprint);
});

test('RT/ST native writes use only the bounded route and verify the selected catalog separately', async () => {
  const f = fixture();
  const result = await f.service.updateOrganizationDictionary({
    moduleId: 'module',
    kind: 'rank',
    entries: [{ dataCode: 'reviewer', dataValue: 'Reviewer' }],
    expectedFingerprint: beforeFingerprint,
    confirmWrite: true,
  });
  assert.equal(result.readback, true);
  assert.ok(f.calls[0]?.path.endsWith('/flow/module/organization-dictionary/module'));
  assert.equal((result.after as Record<string, unknown>).catalogCode, 'tenant-RT');
  assert.ok(f.calls.at(-1)?.path.endsWith('/flow/module/assignment-context/module'));
});

for (const mode of ['foreign', 'readback-failed', 'readback-mismatch', 'lost'] as const) {
  test(`${mode} never claims verified success or automatically replays a context write`, async () => {
    const f = fixture(mode);
    await assert.rejects(
      f.service.updateModuleContext({ ...mutation, confirmWrite: true }),
      (error) => {
        if (mode !== 'foreign') {
          assert.ok(error instanceof LocodePartialWriteError);
          const result = error.details.result as Record<string, unknown>;
          assert.equal(result.writeAttempted, true);
          assert.equal(result.readback, false);
          if (mode.startsWith('readback-')) {
            assert.equal(result.expectedFingerprint, beforeFingerprint);
            assert.equal(result.proposedFingerprint, afterFingerprint);
            assert.equal(result.updated, true);
            assert.deepEqual(result.diff, [{ before: null, after: mutation.entries[0] }]);
            assert.deepEqual(result.after, { fingerprint: afterFingerprint });
            assert.equal(error.details.completedCount, 1);
          }
        }
        return true;
      },
    );
    assert.equal(f.calls.filter((call) => call.method === 'POST').length, 1);
  });
}

for (const mode of ['http500', 'http502', 'http503', 'protocol'] as const) {
  test(`committed POST followed by ${mode} preserves an unverified write and never replays`, async () => {
    const f = fixture(mode);
    await assert.rejects(
      f.service.updateModuleContext({ ...mutation, confirmWrite: true }),
      (error) => {
        assert.ok(error instanceof LocodePartialWriteError);
        const result = error.details.result as Record<string, unknown>;
        assert.equal(result.writeAttempted, true);
        assert.equal(result.readback, false);
        assert.equal(error.details.completedCount, 0);
        return true;
      },
    );
    assert.equal(f.committed(), true);
    assert.equal(f.calls.filter((call) => call.method === 'POST').length, 1);
  });
}

test('structured native project gate rejection proves the mutation callback was not entered', async () => {
  const f = fixture('native-rejected');
  await assert.rejects(
    f.service.updateModuleContext({ ...mutation, confirmWrite: true }),
    (error) => {
      assert.ok(error instanceof LocodeBackendError);
      assert.ok(!(error instanceof LocodePartialWriteError));
      return true;
    },
  );
  assert.equal(f.committed(), false);
  assert.equal(f.calls.filter((call) => call.method === 'POST').length, 1);
});

test('handlers preserve transport scope and do not require Skill-read bookkeeping', async () => {
  let calls = 0;
  const service = {
    applicationId: 'app',
    updateFlowModuleContext: async (input: unknown) => {
      calls++;
      return input;
    },
    readFlowAssignmentContext: async (input: unknown) => input,
  };
  const result = (await executeLocodeArtifactTool(
    service as never,
    UPDATE,
    { ...mutation, applicationId: 'app', confirmWrite: true },
    { list: () => [], read: () => '' },
  )) as Record<string, unknown>;
  assert.equal(result.applicationId, undefined);
  assert.equal(calls, 1);
  assert.deepEqual(
    await executeLocodeArtifactTool(service as never, ASSIGNMENT, {
      moduleId: 'module',
      applicationId: 'app',
    }),
    { moduleId: 'module' },
  );
});

test('embedded context writes request permission and refresh only confirmed verified receipts', async () => {
  let calls = 0,
    permissions = 0,
    refreshes = 0;
  const tools = createLocodeArtifactRuntimeTools(
    {
      withRequestSignal() {
        return this;
      },
      applicationId: 'app',
      updateFlowModuleContext: async (input: { confirmWrite?: boolean }) => {
        calls++;
        return {
          confirmed: input.confirmWrite === true,
          requiresConfirmation: input.confirmWrite !== true,
          readback: input.confirmWrite === true,
        };
      },
    } as never,
    {
      skillProvider: {
        list: () => [],
        read: () => '',
      },
      refreshWorkspace: () => {
        refreshes++;
      },
    },
  );
  const tool = tools.find((entry) => entry.name === UPDATE)!;
  const run = async (input: unknown, behavior: 'allow' | 'deny') => {
    const iterator = tool.execute(input, {
      toolUseId: 'context',
      services: {
        sessionId: 'session',
        abortSignal: new AbortController().signal,
        permissionChannel: {
          // eslint-disable-next-line require-yield -- Permission resolves without a stream event.
          async *request() {
            permissions++;
            return { behavior };
          },
        },
      },
    } as never);
    let step = await iterator.next();
    while (!step.done) step = await iterator.next();
    return step.value;
  };
  assert.equal((await run(mutation, 'allow')).isError, undefined);
  assert.equal(permissions, 0);
  assert.equal(refreshes, 0);
  assert.equal((await run({ ...mutation, confirmWrite: true }, 'deny')).isError, true);
  assert.equal(calls, 1);
  assert.equal((await run({ ...mutation, confirmWrite: true }, 'allow')).isError, undefined);
  assert.equal(calls, 2);
  assert.equal(permissions, 2);
  assert.equal(refreshes, 1);
});

for (const toolName of [UPDATE, DICTIONARY]) {
  for (const mode of ['readback-failed', 'http502'] as const) {
    test(`${toolName} ${mode} preserves the same structured receipt through embedded execution and external MCP`, async () => {
      const input =
        toolName === UPDATE
          ? { ...mutation, confirmWrite: true }
          : {
              moduleId: 'module',
              kind: 'rank',
              entries: [{ dataCode: 'reviewer', dataValue: 'Reviewer' }],
              expectedFingerprint: beforeFingerprint,
              confirmWrite: true,
            };
      const embedded = fixture(mode);
      const tool = createLocodeArtifactRuntimeTools(embedded.artifactService, {
        skillProvider: {
          list: () => [],
          read: () => '',
        },
      }).find((entry) => entry.name === toolName)!;
      const iterator = tool.execute(input, {
        toolUseId: 'receipt',
        services: {
          sessionId: 'session',
          abortSignal: new AbortController().signal,
          permissionChannel: {
            // eslint-disable-next-line require-yield -- Permission resolves without a stream event.
            async *request() {
              return { behavior: 'allow' };
            },
          },
        },
      } as never);
      let step = await iterator.next();
      while (!step.done) step = await iterator.next();
      assert.equal(step.value.isError, true);
      const embeddedDiagnostic = (step.value.data as { error: Record<string, unknown> }).error;
      assert.deepEqual(JSON.parse(step.value.content), embeddedDiagnostic);

      const external = fixture(mode);
      const server = createLocodeMcpServer(external.artifactService);
      const client = new Client(
        { name: 'context-receipt', version: '1.0.0' },
        { capabilities: {} },
      );
      const [ct, st] = InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(st), client.connect(ct)]);
      try {
        for (const name of ['locode', 'locode-flow'])
          await client.callTool({ name: LOCODE_SKILL_READ_TOOL_NAME, arguments: { name } });
        const response = await client.callTool({ name: toolName, arguments: input });
        assert.equal(response.isError, true);
        const diagnostic = (response.structuredContent as { error: Record<string, unknown> }).error;
        assert.deepEqual(diagnostic, embeddedDiagnostic);
        assert.deepEqual(
          JSON.parse((response.content as Array<{ text: string }>)[0]!.text),
          diagnostic,
        );
        assert.equal(diagnostic.code, 'FLOW_CONTEXT_WRITE_UNVERIFIED');
        assert.equal(diagnostic.recovery, 'read-native-context-without-replay');
        const retained = diagnostic.result as Record<string, unknown>;
        assert.equal(retained.writeAttempted, true);
        assert.equal(retained.readback, false);
        if (mode === 'readback-failed') {
          assert.equal(retained.confirmed, true);
          assert.equal(retained.updated, true);
          assert.equal(retained.expectedFingerprint, beforeFingerprint);
          assert.equal(retained.proposedFingerprint, afterFingerprint);
          assert.deepEqual(retained.after, { fingerprint: afterFingerprint });
          assert.deepEqual(retained.diff, [{ before: null, after: mutation.entries[0] }]);
        }
        for (const f of [embedded, external]) {
          assert.equal(f.committed(), true);
          assert.equal(f.calls.filter((call) => call.method === 'POST').length, 1);
        }
      } finally {
        await client.close();
        await server.close();
      }
    });
  }
}
