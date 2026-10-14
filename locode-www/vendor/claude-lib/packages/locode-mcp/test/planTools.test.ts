import test from 'node:test';
import assert from 'node:assert/strict';
import type { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { getLocodeCapabilityMetadata } from '../src/locodeCapabilityMetadata.js';
import { LOCODE_PLAN_READ_TOOL_NAME, LOCODE_PLAN_STAGE_TOOL_NAME } from '../src/toolDefinitions.js';

const baseline = {
  applicationId: 'app1',
  planDocId: 'plan1',
  expectedGeneration: '1',
  expectedNodeRevision: '8',
  expectedContentRevision: '7',
  expectedDigest: 'a'.repeat(64),
  source: '# Human Markdown\n',
};
function fixture() {
  const calls: Array<{ name: string; input: unknown }> = [];
  const service = {
    applicationId: 'app1',
    async readBusinessProgress(input: unknown) {
      calls.push({ name: 'read', input });
      return { source: '# Human Markdown\n', freshAcceptanceVerified: false };
    },
    async stageBusinessProgress(input: unknown) {
      calls.push({ name: 'stage', input });
      return { stageId: 'plan-stage', persisted: false };
    },
  } as unknown as LocodeArtifactService;
  return { calls, service };
}
test('ordinary plan tools share strict input/result contracts in external and browser adapters', async () => {
  for (const [name, input] of [
    [LOCODE_PLAN_READ_TOOL_NAME, { applicationId: 'app1', planDocId: 'plan1' }],
    [LOCODE_PLAN_STAGE_TOOL_NAME, baseline],
  ] as const) {
    const f = fixture();
    const expected = await executeLocodeArtifactTool(f.service, name, input);
    const tool = createLocodeArtifactRuntimeTools(f.service).find((entry) => entry.name === name)!;
    const iterator = tool.execute(input, { services: { sessionId: 'browser' } } as never);
    let result = await iterator.next();
    while (!result.done) result = await iterator.next();
    assert.equal(result.value!.isError, undefined);
    assert.deepEqual(result.value!.data, expected);
    assert.equal(f.calls.length, 2);
    assert.deepEqual(f.calls[0], f.calls[1]);
    assert.equal(Object.hasOwn(f.calls[0]!.input as object, 'applicationId'), false);
  }
});
test('caller proof, stale baseline syntax and foreign application reject before dispatch', async () => {
  const f = fixture();
  for (const input of [
    { ...baseline, proof: true },
    { ...baseline, expectedGeneration: '01' },
    { ...baseline, expectedDigest: 'bad' },
    { ...baseline, scope: {} },
    { ...baseline, source: undefined },
    { ...baseline, applicationId: 'app2' },
  ])
    await assert.rejects(executeLocodeArtifactTool(f.service, LOCODE_PLAN_STAGE_TOOL_NAME, input));
  assert.equal(f.calls.length, 0);
});
test('plan read is a native observation and stage is a possible write without business execution', () => {
  assert.deepEqual(getLocodeCapabilityMetadata(LOCODE_PLAN_READ_TOOL_NAME)?.effects, {
    workspace: 'none',
    external: 'read',
    observationMode: 'always',
  });
  assert.deepEqual(getLocodeCapabilityMetadata(LOCODE_PLAN_STAGE_TOOL_NAME)?.effects, {
    workspace: 'none',
    external: 'write',
    observationMode: 'never',
  });
});
