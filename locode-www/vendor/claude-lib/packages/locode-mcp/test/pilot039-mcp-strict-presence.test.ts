import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '../src/artifactService.js';
import { LocodeBackendClient } from '../src/client.js';
import { LocodeDatabaseService } from '../src/databaseService.js';
import { LocodeFlowRuntimeService } from '../src/flowRuntimeService.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { LOCODE_ARTIFACT_VALIDATE_TOOL_NAME } from '../src/toolDefinitions.js';
import type { LocodeArtifactInput } from '../src/types.js';

for (const saved of [
  { ref: { fileId: 'api-1', fileType: 'api' } },
  { ref: { fileId: 'api-1', fileType: 'api' }, content: undefined },
]) {
  test(`native verification preserves structural diagnostics for ${Object.hasOwn(saved, 'content') ? 'undefined' : 'omitted'} content without validating local intent`, async () => {
    const validations: LocodeArtifactInput[][] = [];
    let issueCodes: Array<string | undefined> = [];
    const validator = new LocodeArtifactService({
      applicationId: 'app1',
      projectGeneration: '7',
      fetchImpl: async () => {
        throw new Error('Invalid content must fail before native I/O.');
      },
    });
    const tools = createLocodeArtifactRuntimeTools({
      applicationId: 'app1',
      withRequestSignal(signal: AbortSignal) {
        signal.throwIfAborted();
        return this;
      },
      observedProjectGeneration: () => '7',
      readFile: async () => saved,
      validateArtifactsWithContext: async (artifacts: LocodeArtifactInput[]) => {
        validations.push(artifacts);
        const result = await validator.validateArtifactsWithContext(artifacts);
        issueCodes = result.issues.map((issue) => issue.code);
        return result;
      },
    } as never);
    const verifier = tools.find(
      (tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
    )?.taskVerification;
    assert.ok(verifier);
    const services = {
      workspace: {
        cwd: () => '/workspace',
        resolvePath: async (path: string) => path,
        readTextWithMetadata: async () => ({
          exists: true,
          content: JSON.stringify({
            id: 'api-1',
            type: 'api-gateway',
            name: 'Reviewed local intent',
            nodes: [],
            edges: [],
          }),
        }),
      },
      currentDirectory: '/workspace',
      abortSignal: new AbortController().signal,
    } as never;
    const evidence = await verifier.read('/workspace/api.api.json', services);
    assert.equal(evidence.valid, false);
    assert.equal(evidence.actual, undefined);
    assert.ok(issueCodes.includes('ARTIFACT_CONTENT_INVALID'));
    assert.ok(evidence.details.includes('error: content must be a JSON object.'));
    assert.equal(validations.length, 1);
    const actualInput = validations[0]?.[0];
    assert.ok(actualInput);
    assert.equal(Object.hasOwn(actualInput, 'content'), false);
    assert.equal(actualInput.content, undefined);
  });
}

test('flow pagination omits unavailable fields and retains native zero values', async () => {
  let pageDesc: Record<string, unknown> = {};
  const client = new LocodeBackendClient({
    baseUrl: 'https://example.test',
    fetchImpl: async () => Response.json({ code: 0, data: { objList: [], pageDesc } }),
  });
  const service = new LocodeFlowRuntimeService(client);
  const omitted = await service.listInstances();
  assert.deepEqual(omitted, { rows: [], total: 0 });
  assert.equal(Object.hasOwn(omitted, 'pageNo'), false);
  assert.equal(Object.hasOwn(omitted, 'pageSize'), false);
  pageDesc = { totalRows: 0, pageNo: 0, pageSize: 0 };
  assert.deepEqual(await service.listInstances(), {
    rows: [],
    total: 0,
    pageNo: 0,
    pageSize: 0,
  });
});

test('dictionary projection preserves raw data while omitting unavailable optional fields', async () => {
  const nativeCatalog = { catalogCode: 'LEAVE_TYPE' };
  const nativeEntry = { dataCode: 'SICK', dataOrder: 0 };
  const requests: string[] = [];
  const service = new LocodeDatabaseService({
    applicationId: 'app1',
    expectedGeneration: () => '7',
    getApplicationInfo: async () => ({ applicationId: 'app1', raw: {} }),
    client: new LocodeBackendClient({
      baseUrl: 'https://example.test',
      fetchImpl: async (url, init) => {
        assert.equal(init?.method, 'GET');
        const path = new URL(String(url)).pathname;
        requests.push(path);
        return Response.json({
          code: 0,
          data: path.endsWith('/res/dict/details/LEAVE_TYPE') ? [nativeEntry] : [nativeCatalog],
        });
      },
    }),
  });
  const list = await service.listDictionaries();
  assert.deepEqual(list.catalogs, [{ catalogCode: 'LEAVE_TYPE', raw: nativeCatalog }]);
  const read = await service.readDictionary({ catalogCode: 'LEAVE_TYPE' });
  assert.deepEqual(read.entries, [{ dataCode: 'SICK', dataOrder: 0, raw: nativeEntry }]);
  assert.ok(requests.some((path) => path.endsWith('/res/dict/details/LEAVE_TYPE')));
  assert.deepEqual(nativeEntry, { dataCode: 'SICK', dataOrder: 0 });
});
