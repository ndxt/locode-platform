import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeBackendClient } from '../src/client.js';
import { createBusinessModule } from '../src/moduleService.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { LOCODE_MODULE_CREATE_TOOL_NAME } from '../src/toolDefinitions.js';
import { isRecord } from '../src/utils.js';

const input = { moduleId: '0123456789abcdefghijAB', moduleName: 'Equipment' };
function fixture(mode: 'normal' | 'lost' | 'failed' | 'forbidden' | 'wrong-id' = 'normal') {
  let modules: Record<string, unknown>[] = [];
  const requests: Array<{ method: string; path: string }> = [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? 'GET';
      requests.push({ method, path });
      if (method === 'POST') {
        assert.ok(path.endsWith('/app/module'));
        if (mode === 'failed') throw new Error('connection failed');
        if (mode === 'forbidden')
          return Response.json({ message: 'Developer access required' }, { status: 403 });
        const body = JSON.parse(String(init?.body));
        assert.equal(body.moduleType, 'O');
        assert.equal(body.isInToolbar, 'F');
        const saved = mode === 'wrong-id' ? { ...body, moduleId: 'different' } : body;
        modules.push(saved);
        if (mode === 'lost') throw new Error('receipt lost');
        return Response.json({ code: 0, data: saved });
      }
      assert.ok(path.endsWith('/app/module/list/app1'));
      return Response.json({ code: 0, data: modules });
    },
  });
  return {
    client,
    requests,
    seed: (rows: Record<string, unknown>[]) => {
      modules = rows;
    },
    posts: () => requests.filter((r) => r.method === 'POST'),
  };
}

test('module creation previews without writes then independently reads and safely resumes the same ID', async () => {
  const f = fixture();
  const preview = await createBusinessModule(f.client, 'app1', input, '7');
  assert.equal(preview.outcome, 'preview');
  assert.equal(f.posts().length, 0);
  const saved = await createBusinessModule(f.client, 'app1', { ...input, confirmWrite: true }, '7');
  assert.equal(saved.outcome, 'created');
  assert.equal(saved.readback, true);
  assert.equal(f.requests.at(-1)?.method, 'GET');
  const replay = await createBusinessModule(
    f.client,
    'app1',
    { ...input, confirmWrite: true },
    '7',
  );
  assert.equal(replay.outcome, 'existing');
  assert.equal(replay.writeAttempted, false);
  assert.equal(f.posts().length, 1);
  await assert.rejects(
    createBusinessModule(
      f.client,
      'app1',
      { ...input, moduleName: 'Changed', confirmWrite: true },
      '7',
    ),
    /MODULE_ID_CONFLICT/,
  );
  assert.equal(f.posts().length, 1);
});

test('lost module receipt is recovered by stable ID without another POST', async () => {
  const f = fixture('lost');
  const result = await createBusinessModule(
    f.client,
    'app1',
    { ...input, confirmWrite: true },
    '7',
  );
  assert.equal(result.outcome, 'recovered');
  assert.equal(f.posts().length, 1);
});

for (const mode of ['failed', 'wrong-id', 'forbidden'] as const) {
  test(`module ${mode} does not invent success or replay creation`, async () => {
    const f = fixture(mode);
    await assert.rejects(
      createBusinessModule(f.client, 'app1', { ...input, confirmWrite: true }, '7'),
      mode === 'forbidden' ? /Developer access required/ : /MODULE_CREATE_UNCONFIRMED/,
    );
    assert.equal(f.posts().length, 1);
  });
}

test('foreign inventory and unknown parent prevent writes', async () => {
  const f = fixture();
  await assert.rejects(
    createBusinessModule(
      f.client,
      'app1',
      {
        ...input,
        preModuleId: 'missing',
        confirmWrite: true,
      },
      '7',
    ),
    /Parent/,
  );
  f.seed([{ moduleId: input.moduleId, applicationId: 'other' }]);
  await assert.rejects(
    createBusinessModule(f.client, 'app1', { ...input, confirmWrite: true }, '7'),
    /same-application/,
  );
  assert.equal(f.posts().length, 0);
});

for (const moduleId of [
  'a',
  'R05_max_g2_1025_flw01',
  input.moduleId,
  'm'.repeat(32),
  ' padded',
  'padded ',
  '\tpadded\n',
  `  ${'m'.repeat(32)}  `,
  '业务 模块.1',
]) {
  test(`module handler normalizes ${moduleId.length} input characters to ${moduleId.trim().length} native characters`, async () => {
    const f = fixture();
    const result = await executeLocodeArtifactTool(
      {
        createBusinessModule: (value: Parameters<typeof createBusinessModule>[2]) =>
          createBusinessModule(f.client, 'app1', value, '7'),
      } as never,
      LOCODE_MODULE_CREATE_TOOL_NAME,
      { ...input, moduleId, confirmWrite: true },
    );
    assert.ok(isRecord(result));
    assert.ok(isRecord(result.module));
    assert.equal(result.outcome, 'created');
    assert.equal(result.module.moduleId, moduleId.trim());
    assert.equal(result.readback, true);
    assert.deepEqual(
      f.requests.map(({ method }) => method),
      ['GET', 'POST', 'GET'],
    );
    const existing = await createBusinessModule(
      f.client,
      'app1',
      { ...input, moduleId, confirmWrite: true },
      '7',
    );
    assert.equal(existing.outcome, 'existing');
    assert.equal(existing.module.moduleId, moduleId.trim());
    assert.equal(f.posts().length, 1);
  });
}

for (const moduleId of ['m'.repeat(33), '', ' ']) {
  test(`module handler and service reject invalid native identity ${JSON.stringify(moduleId)}`, async () => {
    const f = fixture();
    await assert.rejects(
      executeLocodeArtifactTool(
        {
          createBusinessModule: (value: Parameters<typeof createBusinessModule>[2]) =>
            createBusinessModule(f.client, 'app1', value, '7'),
        } as never,
        LOCODE_MODULE_CREATE_TOOL_NAME,
        { ...input, moduleId, confirmWrite: true },
      ),
    );
    assert.equal(f.requests.length, 0);
  });
}

test('module preview, parent lookup, confirmation and readback use one trimmed identity', async () => {
  const f = fixture();
  f.seed([{ applicationId: 'app1', moduleId: 'parent', moduleType: 'O' }]);
  const supplied = {
    ...input,
    moduleId: ' child ',
    preModuleId: '\tparent\n',
    moduleDesc: '  keep description  ',
  };
  const original = structuredClone(supplied);
  const preview = await createBusinessModule(f.client, 'app1', supplied, '7');
  assert.equal(preview.module.moduleId, 'child');
  assert.equal(preview.module.preModuleId, 'parent');
  assert.equal(preview.module.moduleDesc, supplied.moduleDesc);
  assert.equal(f.posts().length, 0);
  const confirmed = await createBusinessModule(
    f.client,
    'app1',
    { ...supplied, confirmWrite: true },
    '7',
  );
  assert.equal(confirmed.module.moduleId, 'child');
  assert.equal(confirmed.module.preModuleId, 'parent');
  assert.equal(confirmed.readback, true);
  assert.equal(f.posts().length, 1);
  const existing = await createBusinessModule(
    f.client,
    'app1',
    { ...supplied, confirmWrite: true },
    '7',
  );
  assert.equal(existing.outcome, 'existing');
  assert.equal(f.posts().length, 1);
  assert.deepEqual(supplied, original);
  await assert.rejects(
    createBusinessModule(
      f.client,
      'app1',
      { ...input, moduleId: ' self ', preModuleId: 'self' },
      '7',
    ),
    /own parent/,
  );
});

test('module tool rejects extra security fields before backend access', async () => {
  let called = false;
  await assert.rejects(
    executeLocodeArtifactTool(
      {
        createBusinessModule: async () => {
          called = true;
        },
      } as never,
      LOCODE_MODULE_CREATE_TOOL_NAME,
      { ...input, roles: ['admin'] },
    ),
    /LOCODE_TOOL_INPUT_INVALID/,
  );
  assert.equal(called, false);
});

test('module creation runtime permission denial never reaches the service', async () => {
  let called = false;
  const tool = createLocodeArtifactRuntimeTools({
    createBusinessModule: async () => {
      called = true;
    },
  } as never).find((t) => t.name === LOCODE_MODULE_CREATE_TOOL_NAME)!;
  assert.equal(tool.effects?.external, 'write');
  const it = tool.execute({ ...input, confirmWrite: true }, {
    toolUseId: 'module',
    services: {
      sessionId: 'session',
      permissionChannel: {
        // eslint-disable-next-line require-yield -- Immediate denial deliberately emits no prompt event.
        async *request() {
          return { behavior: 'deny', message: 'denied' };
        },
      },
    },
  } as never);
  let step = await it.next();
  while (!step.done) step = await it.next();
  assert.equal(step.value.isError, true);
  assert.equal(called, false);
});
