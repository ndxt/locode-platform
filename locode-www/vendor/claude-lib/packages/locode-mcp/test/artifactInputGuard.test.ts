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
  assert.match(result.content, /LOCODE_ARTIFACTS_REQUIRED/);
  assert.equal(stageCalls, 0);
});

test('artifact runtime preserves a valid artifact payload larger than 7KB', async () => {
  const largeText = '页面大字段'.repeat(2_000);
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
  assert.ok(Buffer.byteLength(JSON.stringify(input), 'utf8') > 7 * 1024);

  let receivedSize = 0;
  const tools = createLocodeArtifactRuntimeTools({
    applicationId: 'app1',
    stageArtifacts: async (artifacts: unknown[]) => {
      receivedSize = Buffer.byteLength(JSON.stringify(artifacts), 'utf8');
      return {
        ok: true,
        issues: [],
        stageId: 'large-stage',
        artifacts: [
          {
            artifactIndex: 0,
            fileType: 'page',
            fileId: 'large-page',
            name: '大页面',
            moduleId: 'app1_files',
            operation: 'create',
          },
        ],
      };
    },
  } as never);
  const stageTool = tools.find((tool) => tool.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME);
  assert.ok(stageTool);

  const result = await finishRuntimeTool(stageTool, input);

  assert.equal(result.isError, undefined);
  assert.equal((result.data as { stageId?: string }).stageId, 'large-stage');
  assert.ok(receivedSize > 7 * 1024);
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

async function finishRuntimeTool(
  tool: ReturnType<typeof createLocodeArtifactRuntimeTools>[number],
  input: unknown,
) {
  const iterator = tool.execute(input, {} as never);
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
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}
