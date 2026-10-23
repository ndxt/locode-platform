import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { LocodeBackendClient } from '../src/client.js';

test('workspace conflict explains the nested failure instead of the outer OK wrapper', async () => {
  const client = new LocodeBackendClient({
    baseUrl: 'https://locode.example',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          code: 0,
          message: 'OK',
          data: {
            status: 'conflict',
            code: 'WORKSPACE_CONFLICT',
            message: '工作区已包含相同节点的更新',
          },
        }),
        { status: 409 },
      ),
  });
  await assert.rejects(
    client.request('/app/workspace/app1/commit', { method: 'POST' }),
    /工作区已包含相同节点的更新/,
  );
});

function fixture(unsupported = false) {
  const docId = '12345678901234567890123456789012';
  const nodes = [
    { id: 'folder', type: 'directory', name: '业务设计', parentId: null },
    {
      id: 'model-node',
      type: 'file',
      name: '订单模型',
      parentId: 'folder',
      remoteId: docId,
      fileType: unsupported ? 'unknown-type' : 'ontology',
      docType: 'ontology',
    },
  ];
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    fetchImpl: async (url) => {
      const path = new URL(String(url)).pathname;
      let data: unknown = [];
      if (path.endsWith('/app/info/app1'))
        data = { generation: '7', applicationId: 'app1', topUnit: 'tenant' };
      if (path.endsWith('/app/workspace/app1/snapshot'))
        data = {
          mode: 'v2',
          generation: '7',
          revision: '5',
          fileTree: { version: 1, applicationId: 'app1', nodes },
        };
      if (path.endsWith('/app/document/list/app1'))
        data = [{ docId, docName: '订单模型', docType: 'ontology' }];
      if (path.endsWith('/app/workspace/app1/contents:batch'))
        data = {
          items: [
            {
              status: 'ok',
              draft: {
                docId,
                applicationId: 'app1',
                moduleId: 'mod1',
                docType: 'ontology',
                docContent: '{"ontologyId":"order"}',
              },
            },
          ],
        };
      return new Response(JSON.stringify({ code: 0, data }), {
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  return { service, docId };
}

test('ontology workspace identity and directory remain available to Agent context and reads', async () => {
  const { service, docId } = fixture();
  const tree = await service.listFileTree();
  assert.equal(
    tree.nodes.find((n) => n.id === 'model-node')?.path,
    '/业务设计/订单模型.ontology.json',
  );
  const context = await service.getContext();
  const ref = context.artifacts.find((a) => a.fileId === docId);
  assert.equal(ref?.fileType, 'ontology');
  assert.equal(ref?.path, '业务设计/订单模型.ontology.json');
  const read = await service.readFile({ fileId: docId, fileType: 'ontology' });
  assert.equal(read.content?.ontologyId, 'order');
});

test('invalid workspace cannot silently produce an invented unclassified context', async () => {
  await assert.rejects(fixture(true).service.getContext(), /Unsupported workspace node type/);
});
