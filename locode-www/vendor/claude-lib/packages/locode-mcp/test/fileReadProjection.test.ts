import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { LOCODE_FILE_READ_TOOL_NAME } from '../src/toolDefinitions.js';

function service() {
  return new LocodeArtifactService({
    projectGeneration: '7',
    baseUrl: 'https://locode.invalid',
    applicationId: 'app',
    authToken: 'test',
  });
}

for (const docType of ['requirement', 'ontology', 'document', 'tableDesign'] as const) {
  test(`public ${docType} read carries one complete body and retains backend metadata`, async () => {
    const api = service();
    const source = 'Full requirement with unicode: 完整验收条件\n'.repeat(400);
    const content = { id: 'ontology', constraints: [source], nullable: null };
    const raw = {
      docId: 'file',
      applicationId: 'app',
      moduleId: 'module',
      docType: docType,
      lastUpdateTime: '2026-09-28 21:40:21',
      deleted: false,
      docContent: docType === 'requirement' ? source : JSON.stringify(content),
    };
    const read = {
      ref: { fileId: 'file', docType, name: 'Draft', moduleId: 'module', raw },
      ...(docType === 'requirement' ? { source } : { content }),
    };
    const before = JSON.stringify(read);
    let calls = 0;
    api.readFile = async (input) => {
      assert.equal(input.fileId, 'file');
      calls++;
      return read;
    };
    const output = (await executeLocodeArtifactTool(api, LOCODE_FILE_READ_TOOL_NAME, {
      fileId: 'file',
    })) as typeof read;
    assert.equal(calls, 1);
    assert.equal(output.ref.raw.docContent, undefined);
    assert.deepEqual(output.ref.raw, {
      docId: 'file',
      applicationId: 'app',
      moduleId: 'module',
      docType: docType,
      lastUpdateTime: '2026-09-28 21:40:21',
      deleted: false,
    });
    assert.equal(output.ref.moduleId, 'module');
    assert.equal(output.source, read.source);
    assert.deepEqual(output.content, read.content);
    assert.equal(JSON.stringify(read), before, 'internal verification read must remain intact');
    assert.ok(JSON.stringify(output).length < before.length * 0.6);
  });
}

test('structured page, API and flow bodies, including explicit empty values, are unchanged', async () => {
  for (const docType of ['page', 'mobile', 'api', 'flow', 'react-page'] as const) {
    const api = service();
    const read = {
      ref: { fileId: 'file', docType, name: 'Draft', raw: { version: 3, publishTime: null } },
      content: { meta: { fakeData: null }, nodes: [], source: '' },
      ...(docType === 'react-page' ? { source: '', modules: { 'helper.ts': '' } } : {}),
    };
    api.readFile = async () => read;
    assert.deepEqual(await executeLocodeArtifactTool(api, LOCODE_FILE_READ_TOOL_NAME, {}), read);
  }
});

test('public reads preserve backend errors and actually reread changed metadata and body', async () => {
  const api = service();
  let version = 0;
  api.readFile = async () => {
    version++;
    if (version === 3) throw new Error('Document identity, application scope or type differs');
    return {
      ref: {
        fileId: 'file',
        docType: 'requirement',
        name: 'Draft',
        raw: { docContent: `v${version}`, version },
      },
      source: `v${version}`,
    };
  };
  for (const expected of [1, 2]) {
    const output = (await executeLocodeArtifactTool(api, LOCODE_FILE_READ_TOOL_NAME, {})) as any;
    assert.equal(output.source, `v${expected}`);
    assert.equal(output.ref.raw.version, expected);
    assert.equal(output.ref.raw.docContent, undefined);
  }
  await assert.rejects(executeLocodeArtifactTool(api, LOCODE_FILE_READ_TOOL_NAME, {}), /identity/);
});
