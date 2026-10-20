import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { LOCODE_ARTIFACT_VALIDATE_TOOL_NAME } from '../src/toolDefinitions.js';
import { normalizeWorkflowFlowIntent } from '@shenbi/schema';
import { backendFormatToFlowDocument, flowDocumentToBackendFormat } from '../src/flowDraft.js';
const source = () => ({
  id: 'flow',
  name: 'Name',
  type: 'workflow-flow' as const,
  attrs: { moduleId: 'module' },
  nodes: [
    { id: 's', type: 'start', x: 0, y: 0, properties: {} },
    { id: 'e', type: 'end', x: 200, y: 200, properties: {} },
  ],
  edges: [{ id: 't', startNodeId: 's', endNodeId: 'e', properties: { transCondition: '1' } }],
});
test('actual service preparation rejects name conflicts before any native write', async () => {
  let writes = 0;
  const service = new LocodeArtifactService({
    applicationId: 'app',
    baseUrl: 'https://invalid.test',
    fetchImpl: async (_url, init) => {
      if ((init?.method ?? 'GET') !== 'GET') writes++;
      throw new Error('No external IO in this test');
    },
  });
  const author = source();
  const content = { ...author, attrs: { ...author.attrs, flowName: 'Other' } };
  const result = await service.stageArtifacts([
    { fileType: 'flow', fileId: 'flow', moduleId: 'module', content },
  ]);
  assert.equal(result.ok, false);
  assert.ok(
    result.issues.some(
      (issue) => issue.code === 'FLOW_INTENT_CONFLICT' && issue.target === '/attrs/flowName',
    ),
  );
  assert.equal(writes, 0);
});
test('host prepare uses authored projection and independent native mutation remains a mismatch', async () => {
  const author = source();
  let actual = backendFormatToFlowDocument(
    flowDocumentToBackendFormat(author),
    author.id,
    author.name,
  );
  const tools = createLocodeArtifactRuntimeTools({
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'app',
    observedProjectGeneration: () => '7',
    readFile: async () => ({
      ref: { fileId: 'flow', fileType: 'flow', moduleId: 'module' },
      content: actual,
    }),
    validateArtifactsWithContext: async () => ({ ok: true, issues: [] }),
  } as never);
  const verifier = tools.find(
    (tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  )!.taskVerification!;
  const services = {
    workspace: {
      cwd: () => '/workspace',
      resolvePath: async (path: string) => path,
      readTextWithMetadata: async () => ({ exists: true, content: JSON.stringify(author) }),
    },
    currentDirectory: '/workspace',
    abortSignal: new AbortController().signal,
  } as never;
  const expected = normalizeWorkflowFlowIntent(author).document;
  assert.deepEqual(await verifier.prepare!('/workspace/flow.flow.json', services), expected);
  let evidence = await verifier.read('/workspace/flow.flow.json', services);
  assert.deepEqual(evidence.expected, expected);
  assert.deepEqual(evidence.actual, expected);
  ((actual.nodes[0] as Record<string, unknown>).properties as Record<string, unknown>).nodeName =
    'Independent native change';
  evidence = await verifier.read('/workspace/flow.flow.json', services);
  assert.deepEqual(evidence.expected, expected);
  assert.notDeepEqual(evidence.actual, expected);
});
