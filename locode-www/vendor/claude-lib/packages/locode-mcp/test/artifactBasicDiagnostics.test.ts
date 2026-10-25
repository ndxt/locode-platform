import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { validateDocument } from '@shenbi/schema';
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

test('API identity capacity is a save constraint while graph diagnostics remain advisory', () => {
  const id = 'R05_mini_g4_1025_full_paged_merge';
  const artifact: LocodeArtifactInput = {
    fileType: 'api',
    content: { id, name: 'Sync', type: 'api-gateway', nodes: [], edges: [] },
  };
  const result = service().validateArtifacts([artifact]);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((item) => item.code === 'LOCODE_API_ID_INVALID'));
  assert.equal(artifact.content?.id, id);
  const boundary = service().validateArtifacts([
    { ...artifact, content: { ...artifact.content, id: 'a'.repeat(32) } },
  ]);
  assert.equal(boundary.ok, true);
  assert.ok(boundary.diagnostics?.[0]?.issues.some((item) => item.level === 'error'));
});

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
  assert.ok(
    result.issues.some(
      (issue) =>
        issue.artifactIndex === 2 &&
        issue.code === 'ARTIFACT_CONTENT_INVALID' &&
        issue.target === '/content',
    ),
  );
  for (const [artifactIndex, artifact] of artifacts.entries()) {
    assert.deepEqual(
      result.diagnostics?.find((entry) => entry.artifactIndex === artifactIndex)?.issues,
      validateDocument({
        kind: artifact.fileType as 'api' | 'page' | 'mobile' | 'flow',
        content: artifact.content,
      }),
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

test('definition reports use the same shared issues and never change operation validity', () => {
  const artifacts: LocodeArtifactInput[] = [
    {
      fileType: 'page',
      content: {
        id: 'page1',
        name: 'Page',
        body: { id: 'hidden', component: 'Container', if: false },
      },
    },
    {
      fileType: 'api',
      content: { id: 'api1', name: 'API', type: 'api-gateway', nodes: [], edges: [] },
    },
  ];
  const result = service().validateArtifacts(artifacts);
  assert.equal(result.ok, true);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(
    result.diagnostics,
    artifacts.map((artifact, artifactIndex) => ({
      artifactIndex,
      issues: validateDocument({
        kind: artifact.fileType as 'page' | 'api',
        content: artifact.content,
      }),
    })),
  );
});
