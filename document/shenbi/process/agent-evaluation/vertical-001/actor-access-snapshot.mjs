import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { connectActor } from './actor-client.mjs';

const outputPath = process.argv[2];
assert.ok(outputPath, 'Explicit output path required');
const ids = [
  '6367092985e478d8bb1ac7',
  '6ee970ec815ef310114b71',
  'd6f05a9de92ef7e83de493',
  'adba441d42e44a31fbc274',
];
const actors = [];
for (const role of ['A', 'B', 'U']) {
  try {
    const { client, userCode } = await connectActor(role);
    const mcp = [];
    for (const fileId of ids) {
      try {
        await client.request(`/dde/meta/mcp-tools/${fileId}`, {
          query: { topUnit: 'Toftxj8v', applicationId: 'TestOnt01' },
        });
        mcp.push({ fileId, visible: true });
      } catch (error) {
        mcp.push({
          fileId,
          visible: error.businessCode === 403 || error.httpStatus === 403 ? false : null,
          httpStatus: error.httpStatus ?? null,
          businessCode: error.businessCode ?? null,
          errorType: error.name,
        });
      }
    }
    // Published list endpoint is read-only. No business body, rows or credentials are saved.
    const started = Date.now();
    let list;
    try {
      const result = await client.requestWithResponse('/dde/run/6ee970ec815ef310114b71', {
        method: 'GET',
        query: { pageNo: 1, pageSize: 5 },
      });
      list = {
        httpStatus: result.status,
        businessCode: result.businessCode ?? null,
        executionAttempted: true,
        durationMs: Date.now() - started,
        responseKind: Array.isArray(result.data) ? 'array' : typeof result.data,
      };
    } catch (error) {
      list = {
        httpStatus: error.httpStatus ?? null,
        businessCode: error.businessCode ?? null,
        executionAttempted: true,
        durationMs: Date.now() - started,
        errorType: error.name,
      };
    }
    actors.push({
      role,
      userCode,
      login: 'verified',
      mcp,
      list,
      semanticAcceptance: null,
    });
  } catch (error) {
    actors.push({
      role,
      login: 'failed',
      errorType: error.name,
      semanticAcceptance: null,
    });
  }
}
const report = {
  caseId: 'VERTICAL-001',
  observedAt: new Date().toISOString(),
  actors,
  boundaries: [
    'Three existing documented test accounts; isolated token sessions, no browser login or account/permission change.',
    'Only MCP discovery and the published read-only evaluation list were called; no mutation or original business endpoint.',
    'A denied privileged account or an empty response does not prove owner filtering or successful lifecycle behavior.',
    'Raw responses, business rows and credentials are excluded from the saved evidence.',
  ],
};
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(actors, null, 2));
