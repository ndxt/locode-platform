import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LocodeArtifactService } from '../src/artifactService.js';
import { createStageRecord, MemoryStageRepository } from '../src/stageRepository.js';
import { flowDocumentToBackendFormat } from '../src/flowDraft.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import {
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
} from '../src/toolDefinitions.js';

const cases = JSON.parse(
  readFileSync(
    new URL(
      '../../../../../packages/schema/tests/fixtures/workflow-topology.json',
      import.meta.url,
    ),
    'utf8',
  ),
).map((item: { name: string; document: Record<string, unknown>; codes: string[] }) => ({
  ...item,
  document: {
    ...item.document,
    // The shared fixtures isolate topology and omit geometry. Supply canonical coordinates
    // for this full-artifact transport test without changing topology, properties or codes.
    nodes: (item.document.nodes as Array<Record<string, unknown>>).map((node, index) => ({
      x: index * 300,
      y: index * 300,
      ...node,
    })),
  },
}));

test('embedded agent hydrates workspace flows and rejects invalid topology before staging', async () => {
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    fetchImpl: async () =>
      new Response(JSON.stringify({ code: 0, data: {} }), {
        headers: { 'Content-Type': 'application/json' },
      }),
  });
  const tools = createLocodeArtifactRuntimeTools(service);
  for (const name of [LOCODE_ARTIFACT_VALIDATE_TOOL_NAME, LOCODE_ARTIFACT_STAGE_TOOL_NAME]) {
    const tool = tools.find((item) => item.name === name)!;
    const execution = tool.execute({ paths: ['/workspace/invalid.flow.json'] }, {
      services: {
        sessionId: 'test',
        currentDirectory: '/workspace',
        permissionChannel: { request: async () => ({ behavior: 'allow' }) },
        workspace: {
          cwd: () => '/workspace',
          resolvePath: async (path: string) => path,
          readTextWithMetadata: async () => ({
            exists: true,
            content: JSON.stringify({
              ...cases[1].document,
              attrs: { ...cases[1].document.attrs, moduleId: 'business' },
            }),
          }),
        },
      },
    } as never);
    let result = await execution.next();
    while (!result.done) result = await execution.next();
    assert.match(result.value.content, /FLOW_OUTGOING_LIMIT/);
    assert.doesNotMatch(result.value.content, /"stageId"/);
  }
});
for (const { name, document, codes } of cases) {
  test(`MCP topology: ${name}`, () => {
    const service = new LocodeArtifactService({
      projectGeneration: '7',
      applicationId: 'app1',
      baseUrl: 'https://locode.example',
    });
    const result = service.validateArtifacts([
      { fileType: 'flow', moduleId: 'business', content: document },
    ]);
    assert.deepEqual(
      [
        ...new Set(
          result.issues
            .filter(
              (issue) => issue.code?.startsWith('FLOW_') && !issue.code.startsWith('FLOW_LAYOUT_'),
            )
            .map((issue) => issue.code),
        ),
      ],
      codes,
    );
  });
}

for (const frozenOnly of [false, true]) {
  test(`unfinished old stage is rejected before writes (frozenOnly=${frozenOnly})`, async () => {
    const repository = new MemoryStageRepository();
    const invalid = { ...cases[1].document, id: 'flow1' };
    const valid = { ...invalid, edges: invalid.edges.slice(0, 1) };
    const record = createStageRecord({
      id: 'old',
      kind: 'artifact',
      applicationId: 'app1',
      payload: [
        {
          input: { fileType: 'flow', content: frozenOnly ? valid : invalid },
          fileId: 'flow1',
          moduleId: 'business',
          operation: 'update',
        },
      ],
    });
    record.preparedRequest = {
      expectedGeneration: '7',
      operations: [
        {
          kind: 'upsert',
          fileType: 'flow',
          draft: {
            flowCode: 'flow1',
            flowName: invalid.name,
            moduleId: 'business',
            flowJsonDesc: flowDocumentToBackendFormat(invalid),
          },
        },
      ],
    };
    await repository.put(record);
    let writes = 0;
    const service = new LocodeArtifactService({
      projectGeneration: '7',
      applicationId: 'app1',
      baseUrl: 'https://locode.example',
      stageRepository: repository,
      fetchImpl: async (_url, init) => {
        if (init?.method && init.method !== 'GET') writes++;
        return new Response(
          JSON.stringify({
            code: 0,
            data: { generation: '7', applicationId: 'app1', topUnit: 'tenant' },
          }),
          { headers: { 'Content-Type': 'application/json' } },
        );
      },
    });
    await assert.rejects(() => service.commitStage('old'), /FLOW_OUTGOING_LIMIT/);
    assert.equal(writes, 0);
    record.state = 'completed';
    record.result = { stageId: 'old', committed: [] };
    await repository.update(record);
    assert.equal((await service.commitStage('old')).replayed, true);
    assert.equal(writes, 0);
  });
}
