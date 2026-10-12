import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
} from '../src/toolDefinitions.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import {
  LOCODE_ARTIFACTS_REQUIRED_CODE,
  LocodeArtifactsRequiredError,
} from '../src/artifactInputError.js';
import {
  createStageAuthContextHash,
  createStageRecord,
  MemoryStageRepository,
} from '../src/stageRepository.js';

const artifactBatchTools = [
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
];

const invalidArtifactBatches: Array<{ name: string; input: unknown }> = [
  { name: 'non-object input', input: null },
  { name: 'missing artifacts', input: { _raw: '{"artifacts":[]}' } },
  {
    name: '_raw alongside an otherwise valid artifact batch',
    input: {
      _raw: '{"truncated":true}',
      artifacts: [{ fileType: 'page', content: validPageContent('raw-with-valid-artifact') }],
    },
  },
  { name: 'non-array artifacts', input: { artifacts: '{}' } },
  { name: 'empty artifacts', input: { artifacts: [] } },
  {
    name: 'Markdown requires text source',
    input: { artifacts: [{ fileType: 'md', content: {} }] },
  },
  {
    name: 'Markdown cannot save a system document',
    input: { artifacts: [{ fileType: 'md', source: '# x', docType: 'workspace' }] },
  },
  {
    name: 'database documents require the tableDesign docType',
    input: {
      artifacts: [
        {
          fileType: 'db',
          name: 'tableDesign',
          path: 'tableDesign.db.json',
          fileId: 'table-design-doc',
          content: { type: 'database-er-module-table-design', version: 2 },
        },
      ],
    },
  },
  {
    name: 'tableDesign updates require the stable existing fileId',
    input: {
      artifacts: [
        {
          fileType: 'db',
          name: 'tableDesign',
          path: 'tableDesign.db.json',
          docType: 'tableDesign',
          content: { type: 'database-er-module-table-design', version: 2 },
        },
      ],
    },
  },
  { name: 'items that would previously all be filtered', input: { artifacts: [null, 'bad'] } },
  {
    name: 'a mixed batch containing a discarded item',
    input: {
      artifacts: [{ fileType: 'page', content: validPageContent('valid-page') }, null],
    },
  },
  {
    name: 'an invalid fileType',
    input: {
      artifacts: [{ fileType: 'not-a-locode-artifact', content: validPageContent('invalid-type') }],
    },
  },
  {
    name: 'a page artifact without content',
    input: { artifacts: [{ fileType: 'page', name: '缺少内容' }] },
  },
  {
    name: 'a page artifact with string content',
    input: { artifacts: [{ fileType: 'page', content: '{"body":{}}' }] },
  },
  {
    name: 'a react page artifact without source',
    input: { artifacts: [{ fileType: 'react-page', name: '缺少源码' }] },
  },
];

test('artifact diff/validate/stage reject malformed or empty artifact batches', async () => {
  let serviceCalls = 0;
  const service = {
    diffArtifacts: async () => {
      serviceCalls += 1;
      return { ok: true, artifacts: [] };
    },
    validateArtifactsWithContext: async () => {
      serviceCalls += 1;
      return { ok: true, issues: [] };
    },
    stageArtifacts: async () => {
      serviceCalls += 1;
      return { ok: true, issues: [], artifacts: [], stageId: 'must-not-exist' };
    },
  };

  for (const toolName of artifactBatchTools) {
    for (const fixture of invalidArtifactBatches) {
      await assert.rejects(
        () => executeLocodeArtifactTool(service as never, toolName, fixture.input),
        (error: unknown) => {
          assert.equal(error instanceof LocodeArtifactsRequiredError, true, fixture.name);
          assert.equal(
            (error as LocodeArtifactsRequiredError).code,
            LOCODE_ARTIFACTS_REQUIRED_CODE,
          );
          assert.match((error as Error).message, /LOCODE_ARTIFACTS_REQUIRED/);
          return true;
        },
        `${toolName}: ${fixture.name}`,
      );
    }
  }

  assert.equal(serviceCalls, 0);
});

test('artifact diff/validate/stage accept only explicitly typed tableDesign documents', async () => {
  const calls: Array<{ method: string; artifacts: unknown }> = [];
  const service = {
    diffArtifacts: async ({ artifacts }: { artifacts: unknown }) => {
      calls.push({ method: 'diff', artifacts });
      return [];
    },
    validateArtifactsWithContext: async (artifacts: unknown) => {
      calls.push({ method: 'validate', artifacts });
      return { ok: true, issues: [] };
    },
    stageArtifacts: async (artifacts: unknown) => {
      calls.push({ method: 'stage', artifacts });
      return { ok: true, issues: [], artifacts: [], stageId: 'table-design-stage' };
    },
  };
  const artifact = {
    fileType: 'db',
    fileId: 'table-design-doc',
    name: 'tableDesign',
    path: 'tableDesign.db.json',
    docType: 'tableDesign',
    content: {
      type: 'database-er-module-table-design',
      version: 2,
      resourceId: 'app1:H2',
      graph: { tableIds: [], tables: [] },
      tables: [],
    },
  };

  for (const toolName of artifactBatchTools) {
    await executeLocodeArtifactTool(service as never, toolName, { artifacts: [artifact] });
  }

  assert.deepEqual(
    calls.map((call) => call.method),
    ['diff', 'validate', 'stage'],
  );
  for (const call of calls) assert.deepEqual(call.artifacts, [artifact]);
});

test('tableDesign validation and staging require the locode-db Skill', async () => {
  let serviceCalls = 0;
  const service = {
    validateArtifactsWithContext: async () => {
      serviceCalls++;
      return { ok: true, issues: [] };
    },
    stageArtifacts: async () => {
      serviceCalls++;
      return { ok: true, issues: [], artifacts: [], stageId: 'must-not-exist' };
    },
  };
  const skillProvider = {
    list: () => [],
    read: () => '',
    readSkills: new Set(['locode']),
  };
  const input = {
    artifacts: [
      {
        fileType: 'db',
        fileId: 'table-design-doc',
        name: 'tableDesign',
        path: 'tableDesign.db.json',
        docType: 'tableDesign',
        content: { type: 'database-er-module-table-design', version: 2 },
      },
    ],
  };

  for (const toolName of [LOCODE_ARTIFACT_VALIDATE_TOOL_NAME, LOCODE_ARTIFACT_STAGE_TOOL_NAME]) {
    const result = await executeLocodeArtifactTool(
      service as never,
      toolName,
      input,
      skillProvider,
    );
    assert.equal((result as { ok: boolean }).ok, false);
    assert.deepEqual(
      (result as { issues: Array<{ requiredSkills: string[] }> }).issues[0]?.requiredSkills,
      ['locode-db'],
    );
  }
  assert.equal(serviceCalls, 0);
});

test('artifact runtime reports malformed batches as an error instead of a successful empty stage', async () => {
  let stageCalls = 0;
  const tools = createLocodeArtifactRuntimeTools({
    stageArtifacts: async () => {
      stageCalls += 1;
      return { ok: true, issues: [], artifacts: [], stageId: 'must-not-exist' };
    },
  } as never);
  const stageTool = tools.find((tool) => tool.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME);
  assert.ok(stageTool);

  const result = await finishRuntimeTool(stageTool, {
    _raw: JSON.stringify({ applicationId: 'app1', artifacts: [] }),
  });

  assert.equal(result.isError, true);
  assert.match(result.content, /workspace paths only/);
  assert.equal(stageCalls, 0);
});

test('embedded artifact runtime rejects structured artifacts and exposes paths only', async () => {
  const largeText = '页面大字段'.repeat(20_000);
  const input = {
    applicationId: 'app1',
    artifacts: [
      {
        fileType: 'page',
        fileId: 'large-page',
        name: '大页面',
        content: {
          ...validPageContent('large-page'),
          state: { largeText },
        },
      },
    ],
  };
  assert.ok(Buffer.byteLength(JSON.stringify(input), 'utf8') > 64 * 1024);

  let stageCalls = 0;
  const tools = createLocodeArtifactRuntimeTools({
    applicationId: 'app1',
    stageArtifacts: async () => {
      stageCalls += 1;
      return { ok: true, issues: [], stageId: 'must-not-stage', artifacts: [] };
    },
  } as never);
  const stageTool = tools.find((tool) => tool.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME);
  assert.ok(stageTool);
  assert.equal(stageTool.inputSchema.properties?.artifacts, undefined);
  assert.equal(stageTool.inputSchema.properties?.localFiles, undefined);
  assert.equal(stageTool.inputSchema.oneOf, undefined);
  assert.ok(stageTool.inputSchema.properties?.paths);
  assert.deepEqual(stageTool.inputSchema.required, ['paths']);

  const result = await finishRuntimeTool(stageTool, input);

  assert.equal(result.isError, true);
  assert.match(result.content, /workspace paths only/);
  assert.equal(stageCalls, 0);
});

test('runtime validate, diff, and stage hydrate a complete page artifact from a workspace path', async () => {
  const page = {
    ...validPageContent('page-from-path'),
    state: { largeText: '完整页面内容'.repeat(20_000) },
  };
  const pageSource = JSON.stringify(page);
  assert.ok(Buffer.byteLength(pageSource, 'utf8') > 64 * 1024);
  const received: Array<{ tool: string; artifacts: unknown[] }> = [];
  const tools = createLocodeArtifactRuntimeTools({
    applicationId: 'app1',
    validateArtifactsWithContext: async (artifacts: unknown[]) => {
      received.push({ tool: 'validate', artifacts });
      return { ok: true, issues: [] };
    },
    diffArtifacts: async (input: { artifacts: unknown[] }) => {
      received.push({ tool: 'diff', artifacts: input.artifacts });
      return { ok: true, artifacts: [] };
    },
    stageArtifacts: async (artifacts: unknown[]) => {
      received.push({ tool: 'stage', artifacts });
      return { ok: true, issues: [], stageId: 'stage-from-path', artifacts: [] };
    },
  } as never);
  const workspace = {
    cwd: () => '/workspace',
    resolvePath: async (path: string) => path,
    readTextWithMetadata: async (path: string) => ({
      exists: path === '/workspace/pages/dashboard.page.json',
      content: pageSource,
    }),
  };

  for (const name of [
    LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
    LOCODE_ARTIFACT_DIFF_TOOL_NAME,
    LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  ]) {
    const tool = tools.find((candidate) => candidate.name === name);
    assert.ok(tool);
    assert.ok(tool.inputSchema.properties?.paths);
    assert.equal(tool.effects?.workspace, 'read');
    assert.equal(
      tool.effects?.external,
      name === LOCODE_ARTIFACT_STAGE_TOOL_NAME ? 'write' : 'read',
    );
    const result = await finishRuntimeTool(
      tool,
      { applicationId: 'app1', paths: ['/workspace/pages/dashboard.page.json'] },
      workspace,
    );
    assert.equal(result.isError, undefined, result.content);
    assert.equal(tool.inputSchema.properties?.artifacts, undefined);
    assert.equal(tool.inputSchema.properties?.localFiles, undefined);
    assert.equal(tool.inputSchema.oneOf, undefined);
    assert.deepEqual(tool.inputSchema.required, ['paths']);
    assert.match(tool.description, /pass only short workspace paths/);
  }

  assert.equal(received.length, 3);
  for (const call of received) {
    assert.deepEqual(call.artifacts, [
      {
        fileType: 'page',
        path: 'pages/dashboard.page.json',
        content: page,
        fileId: 'page-from-path',
        name: '测试页面',
      },
    ]);
  }
});

test('embedded runtime accepts exact .page.tsx entries with an explicit code page use case', async () => {
  const received: unknown[][] = [];
  const tools = createLocodeArtifactRuntimeTools(
    {
      applicationId: 'app1',
      validateArtifactsWithContext: async (artifacts: unknown[]) => {
        received.push(artifacts);
        return { ok: true, issues: [] };
      },
    } as never,
    { allowReactPageFiles: true },
  );
  const validate = tools.find((tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME);
  assert.ok(validate);
  const pathsSchema = validate.inputSchema.properties?.paths as
    | { items?: { oneOf?: unknown[] } }
    | undefined;
  assert.equal(pathsSchema?.items?.oneOf?.length, 2);
  const source = 'export default function ReportPage() { return <main>报表</main>; }';
  const workspace = {
    cwd: () => '/workspace',
    resolvePath: async (path: string) => path,
    readTextWithMetadata: async (path: string) => ({
      exists: path === '/workspace/pages/report.page.tsx',
      content: source,
    }),
  };

  const result = await finishRuntimeTool(
    validate,
    {
      applicationId: 'app1',
      paths: [
        {
          path: '/workspace/pages/report.page.tsx',
          codePageUseCase: 'explicit-user-confirmed',
        },
      ],
    },
    workspace,
  );

  assert.equal(result.isError, undefined, result.content);
  assert.deepEqual(received, [
    [
      {
        fileType: 'react-page',
        path: 'pages/report.page.tsx',
        source,
        codePageUseCase: 'explicit-user-confirmed',
      },
    ],
  ]);
});

test('embedded diff preserves short-path paging options without allowing them on stage', async () => {
  const expectedSnapshots = [{ baseDigest: 'a'.repeat(64), proposedDigest: 'b'.repeat(64) }];
  let received: Record<string, unknown> | undefined;
  let stages = 0;
  const tools = createLocodeArtifactRuntimeTools({
    applicationId: 'app1',
    diffArtifacts: async (input: Record<string, unknown>) => {
      received = input;
      return [];
    },
    stageArtifacts: async () => {
      stages++;
      return {};
    },
  } as never);
  const workspace = {
    cwd: () => '/workspace',
    resolvePath: async (path: string) => path,
    readTextWithMetadata: async () => ({
      exists: true,
      content: JSON.stringify(validPageContent('page1')),
    }),
  };
  const diff = tools.find((tool) => tool.name === LOCODE_ARTIFACT_DIFF_TOOL_NAME)!;
  const result = await finishRuntimeTool(
    diff,
    { paths: ['/workspace/a.page.json'], offset: 25, limit: 10, expectedSnapshots },
    workspace,
  );
  assert.equal(result.isError, undefined, result.content);
  assert.equal(received?.offset, 25);
  assert.equal(received?.limit, 10);
  assert.deepEqual(received?.expectedSnapshots, expectedSnapshots);
  assert.equal('paths' in received!, false);
  assert.ok(Array.isArray(received?.artifacts));
  const stage = tools.find((tool) => tool.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME)!;
  const rejected = await finishRuntimeTool(
    stage,
    { paths: ['/workspace/a.page.json'], offset: 25 },
    workspace,
  );
  assert.equal(rejected.isError, true);
  assert.equal(stages, 0);
});

test('trusted runtime React opt-in supports short TSX paths without affecting JSON paths', async () => {
  const received: unknown[][] = [];
  const tools = createLocodeArtifactRuntimeTools(
    {
      applicationId: 'app1',
      validateArtifactsWithContext: async (artifacts: unknown[]) => {
        received.push(artifacts);
        return { ok: true, issues: [] };
      },
    } as never,
    { allowReactPageFiles: true, trustedReactPageCodeUseCase: 'json-impractical' },
  );
  const validate = tools.find((tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME);
  assert.ok(validate);
  const reactSource = 'export default function ComplexPage() { return <main>复杂页面</main>; }';
  const jsonPage = validPageContent('ordinary-json-page');
  const workspace = {
    cwd: () => '/workspace',
    resolvePath: async (path: string) => path,
    readTextWithMetadata: async (path: string) => ({
      exists: true,
      content: path.endsWith('.page.tsx') ? reactSource : JSON.stringify(jsonPage),
    }),
  };

  const reactResult = await finishRuntimeTool(
    validate,
    { applicationId: 'app1', paths: ['/workspace/pages/complex.page.tsx'] },
    workspace,
  );
  const jsonResult = await finishRuntimeTool(
    validate,
    { applicationId: 'app1', paths: ['/workspace/pages/ordinary.page.json'] },
    workspace,
  );

  assert.equal(reactResult.isError, undefined, reactResult.content);
  assert.equal(jsonResult.isError, undefined, jsonResult.content);
  assert.deepEqual(received[0], [
    {
      fileType: 'react-page',
      path: 'pages/complex.page.tsx',
      source: reactSource,
      codePageUseCase: 'json-impractical',
    },
  ]);
  assert.deepEqual(received[1], [
    {
      fileType: 'page',
      path: 'pages/ordinary.page.json',
      content: jsonPage,
      fileId: 'ordinary-json-page',
      name: '测试页面',
    },
  ]);
});

test('embedded runtime rejects ambiguous TSX paths and missing or misplaced React opt-in', async () => {
  let serviceCalls = 0;
  const tools = createLocodeArtifactRuntimeTools(
    {
      applicationId: 'app1',
      validateArtifactsWithContext: async () => {
        serviceCalls += 1;
        return { ok: true, issues: [] };
      },
    } as never,
    { allowReactPageFiles: true },
  );
  const validate = tools.find((tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME);
  assert.ok(validate);
  const workspace = {
    cwd: () => '/workspace',
    resolvePath: async (path: string) => path,
    readTextWithMetadata: async (path: string) => ({
      exists: true,
      content: path.endsWith('.json')
        ? JSON.stringify(validPageContent('json-page'))
        : 'export default function Page() { return <main />; }',
    }),
  };

  const ambiguous = await finishRuntimeTool(
    validate,
    {
      paths: [
        {
          path: '/workspace/pages/ambiguous.tsx',
          codePageUseCase: 'explicit-user-confirmed',
        },
      ],
    },
    workspace,
  );
  const missingUseCase = await finishRuntimeTool(
    validate,
    { paths: ['/workspace/pages/missing.page.tsx'] },
    workspace,
  );
  const misplacedUseCase = await finishRuntimeTool(
    validate,
    {
      paths: [
        {
          path: '/workspace/pages/ordinary.page.json',
          codePageUseCase: 'json-impractical',
        },
      ],
    },
    workspace,
  );

  assert.equal(ambiguous.isError, true);
  assert.match(ambiguous.content, /end exactly with \.page\.tsx/);
  assert.equal(missingUseCase.isError, true);
  assert.match(missingUseCase.content, /requires codePageUseCase/);
  assert.equal(misplacedUseCase.isError, true);
  assert.match(misplacedUseCase.content, /only valid for exact \.page\.tsx/);
  assert.equal(serviceCalls, 0);
});

test('page runtime exposes read-only validation but keeps stage and commit as external writes', () => {
  const tools = createLocodeArtifactRuntimeTools({} as never);
  const validate = tools.find((tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME);
  const diff = tools.find((tool) => tool.name === LOCODE_ARTIFACT_DIFF_TOOL_NAME);
  const stage = tools.find((tool) => tool.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME);
  assert.equal(validate?.effects?.external, 'read');
  assert.equal(diff?.effects?.external, 'read');
  assert.equal(stage?.effects?.external, 'write');
});

test('embedded Markdown checkpoints preserve remote identity and exact source across artifact tools', async () => {
  const received: unknown[][] = [];
  const capture = async (artifacts: unknown[]) => {
    received.push(artifacts);
    return { ok: true, issues: [], stageId: 'plan-stage' };
  };
  const tools = createLocodeArtifactRuntimeTools({
    validateArtifactsWithContext: capture,
    diffArtifacts: async (input: { artifacts: unknown[] }) => capture(input.artifacts),
    stageArtifacts: capture,
  } as never);
  const source = '# Plan\n\n- [x] saved\n- [ ] read back\n';
  const workspace = {
    cwd: () => '/workspace',
    resolvePath: async (path: string) => path,
    readTextWithMetadata: async () => ({ exists: true, content: source }),
  };
  for (const name of [
    LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
    LOCODE_ARTIFACT_DIFF_TOOL_NAME,
    LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  ]) {
    const tool = tools.find((candidate) => candidate.name === name)!;
    const result = await finishRuntimeTool(
      tool,
      {
        paths: [{ path: '/workspace/plan.md', fileId: 'existing-plan', docType: 'plan' }],
      },
      workspace,
    );
    assert.equal(result.isError, undefined, result.content);
  }
  assert.equal(received.length, 3);
  for (const artifacts of received) {
    assert.deepEqual(artifacts, [
      { fileType: 'md', path: 'plan.md', fileId: 'existing-plan', docType: 'plan', source },
    ]);
  }
  const stage = tools.find((candidate) => candidate.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME)!;
  const existing = await finishRuntimeTool(
    stage,
    { paths: [{ path: '/workspace/plan.md', fileId: 'existing-plan' }] },
    workspace,
  );
  assert.equal(existing.isError, undefined, existing.content);
  assert.equal(
    (received.at(-1)![0] as Record<string, unknown>).docType,
    undefined,
    'Let the service preserve the stored document type',
  );
  for (const entry of [
    '/workspace/plan.md',
    { path: '/workspace/plan.md', fileId: 'existing-plan', docType: 'workspace' },
    { path: '/workspace/api.api.json', fileId: 'override' },
    { path: '/workspace/plan.md', fileId: 'existing-plan', content: 'injected' },
  ]) {
    const before = received.length;
    const rejected = await finishRuntimeTool(stage, { paths: [entry] }, workspace);
    assert.equal(rejected.isError, true, JSON.stringify(entry));
    assert.equal(received.length, before, 'Invalid checkpoints must not reach the backend');
  }
});

test('stageArtifacts rejects an empty batch before repository or backend access', async () => {
  const stageRepository = new MemoryStageRepository();
  let putCalls = 0;
  let backendCalls = 0;
  const originalPut = stageRepository.put.bind(stageRepository);
  stageRepository.put = async (record) => {
    putCalls += 1;
    await originalPut(record);
  };
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    stageRepository,
    fetchImpl: async () => {
      backendCalls += 1;
      return jsonResponse({ code: 0, data: [] });
    },
  });

  await assertLocodeArtifactsRequired(() => service.stageArtifacts([]));
  assert.equal(putCalls, 0);
  assert.equal(backendCalls, 0);
});

test('commitStage rejects a legacy empty artifact stage, including completed stages', async () => {
  const stageRepository = new MemoryStageRepository();
  const stage = createStageRecord<unknown[]>({
    id: 'legacy-empty-stage',
    kind: 'artifact',
    applicationId: 'app1',
    authContextHash: createStageAuthContextHash('app1'),
    payload: [],
  });
  stage.state = 'completed';
  stage.result = {
    stageId: stage.id,
    status: 'completed',
    replayed: false,
    committed: [],
  };
  await stageRepository.put(stage);
  let backendCalls = 0;
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    stageRepository,
    fetchImpl: async () => {
      backendCalls += 1;
      return jsonResponse({ code: 0, data: [] });
    },
  });

  await assertLocodeArtifactsRequired(() => service.commitStage(stage.id));
  assert.equal(backendCalls, 0);
});

function validPageContent(id: string): Record<string, unknown> {
  return {
    id,
    name: '测试页面',
    body: { id: 'root', component: 'Container', children: [] },
  };
}

test('embedded API test readers resolve nested workspace files by document identity', async () => {
  for (const [name, method] of [
    ['mcp__locode_test__read_api_test_context', 'readApiTestContext'],
    ['mcp__locode_test__validate_api_static', 'validateApiStatic'],
  ]) {
    let received: unknown;
    const tools = createLocodeArtifactRuntimeTools({
      applicationId: 'app1',
      [method]: async (input: unknown) => {
        received = input;
        return { ok: true };
      },
    } as never);
    const tool = tools.find((candidate) => candidate.name === name)!;
    const result = await finishRuntimeTool(tool, { path: '/custom-root/folder/save.api.json' }, {
      cwd: () => '/custom-root',
      resolvePath: async (path: string) => path,
      readTextWithMetadata: async () => ({
        exists: true,
        content: JSON.stringify({ id: 'saved-api', type: 'api-gateway' }),
      }),
    } as never);
    assert.equal(result.isError, undefined, result.content);
    assert.equal((received as { fileId?: string }).fileId, 'saved-api');
    assert.equal(tool.effects?.workspace, 'read');
  }
});

test('embedded API test readers reject a document without identity before backend access', async () => {
  let called = false;
  const tools = createLocodeArtifactRuntimeTools({
    applicationId: 'app1',
    validateApiStatic: async () => {
      called = true;
      return { ok: true };
    },
  } as never);
  const tool = tools.find(
    (candidate) => candidate.name === 'mcp__locode_test__validate_api_static',
  )!;
  const result = await finishRuntimeTool(tool, { path: '/workspace/folder/save.api.json' }, {
    cwd: () => '/workspace',
    resolvePath: async (path: string) => path,
    readTextWithMetadata: async () => ({ exists: true, content: '{"type":"api-gateway"}' }),
  } as never);
  assert.equal(result.isError, true);
  assert.equal(called, false);
});

async function finishRuntimeTool(
  tool: ReturnType<typeof createLocodeArtifactRuntimeTools>[number],
  input: unknown,
  workspace?: {
    resolvePath(path: string, cwd?: string): Promise<string>;
    readTextWithMetadata(path: string): Promise<{ exists: boolean; content: string }>;
  },
) {
  const iterator = tool.execute(
    input,
    (workspace
      ? {
          services: {
            workspace,
            currentDirectory: '/workspace',
            permissionChannel: { request: async () => ({ behavior: 'allow' }) },
          },
        }
      : {}) as never,
  );
  let step = await iterator.next();
  while (!step.done) step = await iterator.next();
  return step.value;
}

async function assertLocodeArtifactsRequired(work: () => Promise<unknown>): Promise<void> {
  await assert.rejects(work, (error: unknown) => {
    assert.equal(error instanceof LocodeArtifactsRequiredError, true);
    assert.equal((error as LocodeArtifactsRequiredError).code, LOCODE_ARTIFACTS_REQUIRED_CODE);
    assert.match((error as Error).message, /LOCODE_ARTIFACTS_REQUIRED/);
    return true;
  });
}

function jsonResponse(payload: unknown): Response {
  const fixtureEnvelope = payload as { data?: Record<string, unknown> };
  const fixtureData = fixtureEnvelope?.data ?? (payload as Record<string, unknown>);
  if (fixtureData && typeof fixtureData === 'object' && !Array.isArray(fixtureData)) {
    const data = fixtureData;
    if (
      data.mode === 'v2' ||
      (data.applicationId &&
        !data.moduleId &&
        !data.pageId &&
        !data.optApiId &&
        !data.flowCode &&
        !data.docId)
    )
      data.generation = '7';
  }
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

test('embedded stage waits for saved drafts and preserves the authoritative identity and read versions', async () => {
  const calls: string[] = [];
  let ready = false;
  let release!: () => void;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tools = createLocodeArtifactRuntimeTools(
    {
      applicationId: 'app1',
      stageArtifacts: async (artifacts: unknown[]) => {
        calls.push('stage');
        assert.deepEqual(artifacts, [
          {
            fileType: 'page',
            fileId: 'remote-page',
            name: '测试页面',
            path: 'page.page.json',
            content: { ...validPageContent('stale-body-id'), id: 'remote-page' },
            expectedNodeRevision: '7',
            expectedContentRevision: '5',
          },
        ]);
        return { ok: true, issues: [], artifacts: [], stageId: 'stage' };
      },
    } as never,
    {
      prepareArtifactStage: async () => {
        calls.push('flush');
        await barrier;
        ready = true;
      },
      resolveArtifactReference: async (path, source, requireSynced) => {
        assert.equal(path, '/workspace/page.page.json');
        assert.equal(source.version, 'node:revision:4');
        assert.equal(JSON.parse(source.content).id, 'stale-body-id');
        assert.equal(requireSynced, true);
        calls.push('identity');
        return { fileId: 'remote-page', expectedNodeRevision: '7', expectedContentRevision: '5' };
      },
    },
  );
  const workspace = {
    cwd: () => '/workspace',
    resolvePath: async (path: string) => path,
    readTextWithMetadata: async () => {
      assert.equal(ready, true);
      calls.push('read');
      return {
        exists: true,
        content: JSON.stringify(validPageContent('stale-body-id')),
        version: 'node:revision:4',
      };
    },
  };
  const tool = tools.find((item) => item.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME)!;
  const pending = finishRuntimeTool(tool, { paths: ['/workspace/page.page.json'] }, workspace);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(calls, ['flush']);
  release();
  const result = await pending;
  assert.equal(result.isError, undefined, result.content);
  assert.deepEqual(calls, ['flush', 'read', 'identity', 'stage']);
});

test('blocked draft synchronization prevents staging without discarding workspace content', async () => {
  let calls = 0;
  const tools = createLocodeArtifactRuntimeTools(
    {
      stageArtifacts: async () => {
        calls++;
      },
    } as never,
    {
      prepareArtifactStage: async () => {
        throw new Error('A saved draft has an unresolved conflict');
      },
    },
  );
  const result = await finishRuntimeTool(
    tools.find((item) => item.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME)!,
    { paths: ['/workspace/page.page.json'] },
    {
      resolvePath: async (path) => path,
      readTextWithMetadata: async () => {
        calls++;
        return { exists: true, content: '{}' };
      },
    },
  );
  assert.equal(result.isError, true);
  assert.match(result.content, /unresolved conflict/);
  assert.equal(calls, 0);
});

test('embedded flow staging reports the canonical owner before attempting draft synchronization', async () => {
  for (const content of [
    { id: 'flow', type: 'workflow-flow', moduleId: 'business', attrs: {} },
    { id: 'flow', type: 'workflow-flow', attrs: { moduleId: '  ' } },
    { id: 'flow', type: 'workflow-flow', attrs: { moduleId: 42 } },
  ]) {
    let flushes = 0;
    let stages = 0;
    const tools = createLocodeArtifactRuntimeTools(
      {
        stageArtifacts: async () => {
          stages++;
        },
      } as never,
      {
        prepareArtifactStage: async () => {
          flushes++;
          throw new Error('opaque save error');
        },
      },
    );
    const result = await finishRuntimeTool(
      tools.find((item) => item.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME)!,
      { paths: ['/workspace/order.flow.json'] },
      {
        cwd: () => '/workspace',
        resolvePath: async (path: string) => path,
        readTextWithMetadata: async () => ({ exists: true, content: JSON.stringify(content) }),
      } as never,
    );
    assert.equal(result.isError, true);
    assert.match(result.content, /FLOW_MODULE_REQUIRED.*order\.flow\.json.*attrs\.moduleId/);
    assert.equal(flushes, 0);
    assert.equal(stages, 0);
  }
});

test('flow owner preflight still stages only the fresh synchronized content and authoritative versions', async () => {
  const calls: string[] = [];
  const before = {
    id: 'flow',
    name: 'Local flow',
    type: 'workflow-flow',
    attrs: { moduleId: 'business' },
    nodes: [],
    edges: [],
  };
  const after = { ...before, id: 'remote-flow', name: 'Saved flow' };
  const tools = createLocodeArtifactRuntimeTools(
    {
      stageArtifacts: async (artifacts: unknown[]) => {
        calls.push('stage');
        assert.deepEqual(artifacts, [
          {
            fileType: 'flow',
            path: 'order.flow.json',
            fileId: 'remote-flow',
            name: 'Saved flow',
            moduleId: 'business',
            content: {
              ...after,
              id: 'remote-flow',
              attrs: { moduleId: 'business', flowCode: 'remote-flow', flowName: 'Saved flow' },
            },
            expectedNodeRevision: '9',
            expectedContentRevision: '8',
          },
        ]);
        return { ok: true, issues: [], artifacts: [], stageId: 'stage' };
      },
    } as never,
    {
      prepareArtifactStage: async () => {
        calls.push('flush');
      },
      resolveArtifactReference: async (_path, source, synced) => {
        calls.push('identity');
        assert.equal(synced, true);
        assert.equal(source.version, 'saved-version');
        assert.deepEqual(JSON.parse(source.content), after);
        return { fileId: 'remote-flow', expectedNodeRevision: '9', expectedContentRevision: '8' };
      },
    },
  );
  const result = await finishRuntimeTool(
    tools.find((item) => item.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME)!,
    { paths: ['/workspace/order.flow.json'] },
    {
      cwd: () => '/workspace',
      resolvePath: async (path: string) => path,
      readTextWithMetadata: async () => {
        const synced = calls.includes('flush');
        calls.push(synced ? 'fresh-read' : 'owner-read');
        return {
          exists: true,
          content: JSON.stringify(synced ? after : before),
          version: synced ? 'saved-version' : 'local-version',
        };
      },
    } as never,
  );
  assert.equal(result.isError, undefined, result.content);
  assert.deepEqual(calls, ['owner-read', 'flush', 'fresh-read', 'identity', 'stage']);
});

test('a valid local flow owner does not bypass a synchronization conflict', async () => {
  const calls: string[] = [];
  const tools = createLocodeArtifactRuntimeTools(
    {
      stageArtifacts: async () => {
        assert.fail('must not stage');
      },
    } as never,
    {
      prepareArtifactStage: async () => {
        calls.push('flush');
        throw new Error('version conflict');
      },
    },
  );
  const result = await finishRuntimeTool(
    tools.find((item) => item.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME)!,
    { paths: ['/workspace/order.flow.json'] },
    {
      cwd: () => '/workspace',
      resolvePath: async (path: string) => path,
      readTextWithMetadata: async () => {
        calls.push('owner-read');
        return {
          exists: true,
          content: JSON.stringify({
            id: 'flow',
            name: 'Local flow',
            type: 'workflow-flow',
            attrs: { moduleId: 'business' },
            nodes: [],
            edges: [],
          }),
        };
      },
    } as never,
  );
  assert.equal(result.isError, true);
  assert.match(result.content, /version conflict/);
  assert.deepEqual(calls, ['owner-read', 'flush']);
});

test('validate and diff remain read-only with an embedded staging barrier installed', async () => {
  const tools = createLocodeArtifactRuntimeTools(
    {
      validateArtifactsWithContext: async () => ({ ok: true, issues: [] }),
      diffArtifacts: async () => ({ ok: true, artifacts: [] }),
    } as never,
    {
      prepareArtifactStage: async () => {
        assert.fail('read-only tools must not flush drafts');
      },
    },
  );
  const workspace = {
    cwd: () => '/workspace',
    resolvePath: async (path: string) => path,
    readTextWithMetadata: async () => ({
      exists: true,
      content: JSON.stringify(validPageContent('page')),
    }),
  };
  for (const name of [LOCODE_ARTIFACT_VALIDATE_TOOL_NAME, LOCODE_ARTIFACT_DIFF_TOOL_NAME]) {
    const result = await finishRuntimeTool(
      tools.find((item) => item.name === name)!,
      { paths: ['/workspace/page.page.json'] },
      workspace,
    );
    assert.equal(result.isError, undefined, result.content);
  }
});

test('runtime artifact paths use the adapter root and keep nested project directories', async () => {
  for (const [root, resolved] of [
    ['/workspace', '/workspace/pages/dashboard.page.json'],
    ['/custom-root', '/custom-root/pages/dashboard.page.json'],
    ['C:\\repo\\workspace', 'c:\\REPO\\workspace\\pages\\dashboard.page.json'],
  ]) {
    let received: unknown;
    const tools = createLocodeArtifactRuntimeTools({
      applicationId: 'app1',
      validateArtifactsWithContext: async (artifacts: unknown[]) => {
        received = artifacts;
        return { ok: true, issues: [] };
      },
    } as never);
    const tool = tools.find((candidate) => candidate.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME)!;
    const result = await finishRuntimeTool(tool, { paths: ['../pages/dashboard.page.json'] }, {
      cwd: () => root,
      resolvePath: async () => resolved,
      readTextWithMetadata: async () => ({
        exists: true,
        content: JSON.stringify({ id: 'page', name: 'Page', body: { component: 'Container' } }),
      }),
    } as never);
    assert.equal(result.isError, undefined, result.content);
    assert.equal((received as Array<{ path: string }>)[0].path, 'pages/dashboard.page.json');
  }
});

test('runtime artifact paths reject a sibling root prefix', async () => {
  let called = false;
  const tools = createLocodeArtifactRuntimeTools({
    applicationId: 'app1',
    validateArtifactsWithContext: async () => {
      called = true;
      return { ok: true, issues: [] };
    },
  } as never);
  const tool = tools.find((candidate) => candidate.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME)!;
  const result = await finishRuntimeTool(tool, { paths: ['/workspace-other/page.page.json'] }, {
    cwd: () => '/workspace',
    resolvePath: async (path: string) => path,
    readTextWithMetadata: async () => ({ exists: true, content: '{}' }),
  } as never);
  assert.equal(result.isError, true);
  assert.match(result.content, /outside the workspace root/);
  assert.equal(called, false);
});

test('default embedded workspace hides React file capability and rejects before any read', async () => {
  let reads = 0;
  let resolves = 0;
  let calls = 0;
  const tools = createLocodeArtifactRuntimeTools(
    {
      applicationId: 'app1',
      validateArtifactsWithContext: async () => {
        calls += 1;
        return { ok: true };
      },
    } as never,
    { trustedReactPageCodeUseCase: 'explicit-user-confirmed' },
  );
  const validate = tools.find((tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME)!;
  assert.doesNotMatch(validate.description, /TSX|react-page/i);
  assert.doesNotMatch(JSON.stringify(validate.inputSchema), /codePageUseCase|page\.tsx/);
  const workspace = {
    cwd: () => '/workspace',
    resolvePath: async (path: string) => {
      resolves += 1;
      return path;
    },
    readTextWithMetadata: async () => {
      reads += 1;
      return { exists: true, content: '{}' };
    },
  };
  for (const entry of [
    '/workspace/a.page.tsx',
    { path: '/workspace/a.page.json', codePageUseCase: 'json-impractical' },
  ]) {
    const result = await finishRuntimeTool(
      validate,
      { paths: ['/workspace/valid.page.json', entry] },
      workspace,
    );
    assert.equal(result.isError, true);
    assert.match(result.content, /does not support React page files/);
  }
  assert.equal(resolves, 0);
  assert.equal(reads, 0);
  assert.equal(calls, 0);
});
