import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import type { LocodeArtifactInput } from '../src/types.js';

function service() {
  return new LocodeArtifactService({
    applicationId: '__validation__',
    baseUrl: 'https://validation.invalid',
    fetchImpl: async () => {
      throw new Error('Basic validation must not access the backend.');
    },
  });
}

test('basic artifact errors locate the exact field without echoing or changing rejected values', () => {
  const artifacts = [
    { fileType: 'api', content: { id: 'api1', name: 'API', type: 'private-wrong-type' } },
    { fileType: 'mobile', content: { id: 'page1', name: 'Page' } },
    { fileType: 'api', content: null },
    { fileType: 'api', content: { type: 'api-gateway' } },
    { fileType: 'flow', content: { id: 'flow1', name: 'Flow', type: 'private-wrong-type' } },
  ] as unknown as LocodeArtifactInput[];
  const original = structuredClone(artifacts);
  const result = service().validateArtifacts(artifacts);
  assert.equal(result.ok, false);
  for (const [artifactIndex, code, target] of [
    [0, 'ARTIFACT_API_TYPE_INVALID', '/content/type'],
    [1, 'ARTIFACT_PAGE_BODY_REQUIRED', '/content/body'],
    [2, 'ARTIFACT_CONTENT_INVALID', '/content'],
    [3, 'ARTIFACT_ID_REQUIRED', '/content/id'],
    [3, 'ARTIFACT_NAME_REQUIRED', '/content/name'],
    [4, 'ARTIFACT_FLOW_TYPE_INVALID', '/content/type'],
  ] as const) {
    assert.ok(
      result.issues.some(
        (issue) =>
          issue.artifactIndex === artifactIndex && issue.code === code && issue.target === target,
      ),
      `${code} at ${target}`,
    );
  }
  assert.deepEqual(artifacts, original);
  assert.ok(!JSON.stringify(result.issues).includes('private-wrong-type'));
});

test('document and code-page basic errors retain their source and field distinction', () => {
  const artifacts = [
    { fileType: 'md', docType: 'workspace', source: 7 },
    { fileType: 'document', docType: 'unsupported', content: [] },
    { fileType: 'react-page', source: '' },
    { fileType: 'invalid', content: {} },
  ] as unknown as LocodeArtifactInput[];
  const result = service().validateArtifacts(artifacts);
  for (const [artifactIndex, code, target] of [
    [0, 'ARTIFACT_DOCUMENT_TYPE_INVALID', '/docType'],
    [0, 'ARTIFACT_DOCUMENT_BODY_INVALID', '/source'],
    [0, 'ARTIFACT_NAME_REQUIRED', '/name'],
    [1, 'ARTIFACT_DOCUMENT_BODY_INVALID', '/content'],
    [2, 'ARTIFACT_CODE_PAGE_USE_CASE_REQUIRED', '/codePageUseCase'],
    [2, 'ARTIFACT_SOURCE_REQUIRED', '/source'],
    [3, 'ARTIFACT_FILE_TYPE_INVALID', '/fileType'],
  ] as const) {
    assert.ok(
      result.issues.some(
        (issue) =>
          issue.artifactIndex === artifactIndex && issue.code === code && issue.target === target,
      ),
      `${code} at ${target}`,
    );
  }
});

test('existing dedicated page and Gateway rules still keep their own codes and targets', () => {
  const result = service().validateArtifacts([
    {
      fileType: 'page',
      content: {
        id: 'page1',
        name: 'Page',
        body: { id: 'body1', component: 'TextArea', props: {} },
      },
    },
    {
      fileType: 'api',
      content: { id: 'api1', name: 'API', type: 'api-gateway', nodes: [], edges: [] },
    },
  ]);
  assert.ok(
    result.issues.some((issue) => issue.code === 'component-textarea-standalone' && issue.target),
  );
  assert.ok(
    result.issues.some((issue) => issue.code === 'start-node-count-invalid' && issue.target),
  );
});
