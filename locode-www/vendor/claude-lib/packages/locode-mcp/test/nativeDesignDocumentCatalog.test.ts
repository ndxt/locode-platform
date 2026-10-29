import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';

const native = {
  docId: 'native-document',
  applicationId: 'app',
  docType: 'tableDesign',
  docName: 'Native ER',
  deleted: false,
};
function fixture(initial: unknown) {
  let payload = initial;
  const requests: string[] = [];
  const service = new LocodeArtifactService({
    applicationId: 'app',
    baseUrl: 'https://example.invalid',
    apiPrefix: '/apis/locode',
    fetchImpl: async (url) => {
      const path = new URL(String(url)).pathname;
      requests.push(path);
      if (!path.endsWith('/app/document/list/app'))
        throw new Error('Local/workspace/catalog fallback must not run.');
      return new Response(JSON.stringify({ code: 0, data: payload }), {
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  return {
    service,
    requests,
    set(value: unknown) {
      payload = value;
    },
  };
}

test('native design candidates come from one fresh application-wide list without local VFS or resource/module inference', async () => {
  const f = fixture([
    { ...native, moduleId: 'module-A', docContent: '{"version":1,"resourceId":"db-A"}' },
    { ...native, docId: 'other-module-document', moduleId: 'module-B', docName: 'Other ER' },
    { ...native, docId: 'deleted', deleted: true },
    { ...native, docId: 'ordinary', docType: 'requirement' },
  ]);
  assert.deepEqual(await f.service.readNativeDesignDocuments(), {
    documents: [
      {
        docId: native.docId,
        applicationId: 'app',
        docType: 'tableDesign',
        docName: native.docName,
        moduleId: 'module-A',
      },
      {
        docId: 'other-module-document',
        applicationId: 'app',
        docType: 'tableDesign',
        docName: 'Other ER',
        moduleId: 'module-B',
      },
    ],
  });
  assert.deepEqual(f.requests, ['/apis/locode/app/document/list/app']);
  f.set([]);
  assert.deepEqual(await f.service.readNativeDesignDocuments(), { documents: [] });
  assert.equal(f.requests.length, 2);
});

for (const [label, payload] of [
  ['not an array', { documents: [native] }],
  ['null row', [null]],
  [
    'local-only VFS placeholder',
    [{ fileId: 'local-db', remoteId: 'local-db', name: 'Local ER', docType: 'tableDesign' }],
  ],
  ['missing docId', [{ applicationId: 'app', docType: 'tableDesign', deleted: false }]],
  ['padded native identity', [{ ...native, docId: ' native-document ' }]],
  ['foreign application', [{ ...native, applicationId: 'other-app' }]],
  ['missing native document type', [{ docId: 'native-document', applicationId: 'app' }]],
  ['malformed deletion flag', [{ ...native, deleted: 'F' }]],
  ['unknown deletion flag', [{ ...native, deleted: null }]],
  ['invalid module identity', [{ ...native, moduleId: 42 }]],
  ['duplicate native identity', [native, native]],
] as const) {
  test(`native catalog refuses ${label} instead of converting it into zero saved candidates`, async () => {
    const f = fixture(payload);
    await assert.rejects(f.service.readNativeDesignDocuments(), /DESIGN_DOCUMENT_DISCOVERY/);
    assert.equal(f.requests.length, 1);
  });
}
