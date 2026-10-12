import test from 'node:test';
import assert from 'node:assert/strict';
import type { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { getLocodeCapabilityMetadata } from '../src/locodeCapabilityMetadata.js';
import {
  LOCODE_PROGRESS_REVIEW_TOOL_NAME,
  LOCODE_PROGRESS_VERIFY_TOOL_NAME,
} from '../src/toolDefinitions.js';

const selected = {
  applicationId: 'app1',
  planDocId: 'plan1',
  expectedGeneration: '1',
  expectedNodeRevision: '8',
  expectedContentRevision: '7',
  expectedDigest: 'a'.repeat(64),
  targetPaths: ['/sample/list.api.json'],
};
const reviewed = {
  kind: 'artifact',
  path: '/sample/list.api.json',
  fileId: 'api1',
  fileType: 'api',
  generation: '1',
  nodeRevision: '6',
  contentRevision: '5',
  digest: 'b'.repeat(64),
};

function fixture() {
  const calls: Array<{ name: string; input: unknown; signal: unknown }> = [];
  const service = {
    applicationId: 'app1',
    async reviewBusinessProgress(input: unknown, signal: unknown) {
      calls.push({ name: 'review', input, signal });
      return { reviewedTargets: [reviewed], persisted: false };
    },
    async verifyBusinessProgress(input: unknown, signal: unknown) {
      calls.push({ name: 'verify', input, signal });
      return { stageId: 'reviewed-stage', persisted: false, freshAcceptanceVerified: false };
    },
  } as unknown as LocodeArtifactService;
  return { service, calls };
}

test('review and verify share strict inputs and results in stdio and browser adapters', async () => {
  const signal = new AbortController().signal;
  for (const [name, input] of [
    [LOCODE_PROGRESS_REVIEW_TOOL_NAME, selected],
    [LOCODE_PROGRESS_VERIFY_TOOL_NAME, { ...selected, reviewedTargets: [reviewed] }],
  ] as const) {
    const f = fixture();
    const expected = await executeLocodeArtifactTool(f.service, name, input, undefined, {
      sessionId: 'stdio',
      signal,
    });
    const tool = createLocodeArtifactRuntimeTools(f.service).find((entry) => entry.name === name)!;
    const iterator = tool.execute(input, {
      services: { sessionId: 'browser', abortSignal: signal },
    } as never);
    let result = await iterator.next();
    while (!result.done) result = await iterator.next();
    assert.equal(result.value!.isError, undefined);
    assert.deepEqual(result.value!.data, expected);
    assert.equal(f.calls.length, 2);
    assert.deepEqual(f.calls[0], f.calls[1]);
    assert.equal(f.calls[0]!.signal, signal);
    assert.equal(Object.hasOwn(f.calls[0]!.input as object, 'applicationId'), false);
  }
});

test('proof, replacement content, checks and malformed baselines reject before service dispatch', async () => {
  const malformed = [
    { ...selected, verification: { saved: true } },
    { ...selected, targetPaths: [] },
    { ...selected, targetPaths: ['one', 'two', 'three', 'four'] },
    { ...selected, targetPaths: ['one', 'one'] },
    { ...selected, expectedDigest: 'not-a-sha256' },
    { ...selected, expectedGeneration: '01' },
    { ...selected, reviewedTargets: [{ ...reviewed, source: 'new body' }] },
    { ...selected, reviewedTargets: [{ ...reviewed, verification: { saved: true } }] },
    { ...selected, reviewedTargets: [{ ...reviewed, checks: [] }] },
    { ...selected, reviewedTargets: [{ ...reviewed, fileType: 'document' }] },
    { ...selected, reviewedTargets: [{ ...reviewed, nodeRevision: '1.0' }] },
    { ...selected, reviewedTargets: [] },
    { ...selected, reviewedTargets: Array.from({ length: 101 }, () => reviewed) },
  ];
  const f = fixture();
  for (const input of malformed) {
    const name = Object.hasOwn(input, 'reviewedTargets')
      ? LOCODE_PROGRESS_VERIFY_TOOL_NAME
      : LOCODE_PROGRESS_REVIEW_TOOL_NAME;
    await assert.rejects(
      executeLocodeArtifactTool(f.service, name, input),
      /LOCODE_TOOL_INPUT_INVALID/,
    );
  }
  await assert.rejects(
    executeLocodeArtifactTool(f.service, LOCODE_PROGRESS_REVIEW_TOOL_NAME, {
      ...selected,
      applicationId: 'app2',
    }),
    /does not match/,
  );
  assert.equal(f.calls.length, 0);
});

test('fixed browser progress tools reject blank, foreign or padded application selectors before dispatch', async () => {
  const f = fixture();
  for (const name of [LOCODE_PROGRESS_REVIEW_TOOL_NAME, LOCODE_PROGRESS_VERIFY_TOOL_NAME]) {
    const tool = createLocodeArtifactRuntimeTools(f.service).find((entry) => entry.name === name)!;
    for (const applicationId of [' ', 'app2', 'app1 ']) {
      const iterator = tool.execute(
        {
          ...selected,
          applicationId,
          ...(name === LOCODE_PROGRESS_VERIFY_TOOL_NAME ? { reviewedTargets: [reviewed] } : {}),
        },
        { services: { sessionId: 'browser' } } as never,
      );
      let result = await iterator.next();
      while (!result.done) result = await iterator.next();
      assert.equal(result.value!.isError, true);
    }
  }
  assert.equal(f.calls.length, 0);
});

test('review is an observation and verification staging is classified as a possible write', () => {
  assert.deepEqual(getLocodeCapabilityMetadata(LOCODE_PROGRESS_REVIEW_TOOL_NAME)?.effects, {
    workspace: 'none',
    external: 'read',
    observationMode: 'always',
  });
  assert.deepEqual(getLocodeCapabilityMetadata(LOCODE_PROGRESS_VERIFY_TOOL_NAME)?.effects, {
    workspace: 'none',
    external: 'write',
    observationMode: 'never',
  });
});
