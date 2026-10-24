import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWorkflow } from '@shenbi/schema';
import { LocodeArtifactService } from '../src/artifactService.js';

const document = () => ({
  id: 'flow1',
  name: 'Definition reminders',
  type: 'workflow-flow',
  attrs: { moduleId: 'business' },
  nodes: [
    { id: 'start', type: 'start', x: 0, y: 0, properties: {} },
    { id: 'work', type: 'auto', x: 0, y: 160, properties: { optType: 'N' } },
    { id: 'end', type: 'end', x: 0, y: 320, properties: {} },
    { id: 'unused', type: 'auto', x: 300, y: 160, properties: {} },
  ],
  edges: [
    { id: 'to-work', startNodeId: 'start', endNodeId: 'work', properties: {} },
    { id: 'to-end', startNodeId: 'work', endNodeId: 'end', properties: {} },
  ],
});

function service() {
  return new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
    fetchImpl: async (url, init) => {
      assert.ok(!init?.method || init.method === 'GET', 'Validation and staging do not write');
      const path = new URL(String(url)).pathname;
      const data = path.endsWith('/snapshot')
        ? {
            mode: 'v2',
            generation: '7',
            revision: '1',
            fileTree: {
              version: 1,
              applicationId: 'app1',
              updatedAt: 1,
              nodes: [],
              tombstones: [],
            },
          }
        : path.endsWith('/app/info/app1')
          ? { generation: '7', applicationId: 'app1', topUnit: 'tenant' }
          : [];
      return new Response(JSON.stringify({ code: 0, data }), {
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
}

test('MCP consumes the exact shared workflow report without a second topology checker', () => {
  const content = document();
  const before = structuredClone(content);
  const result = service().validateArtifacts([{ fileType: 'flow', moduleId: 'business', content }]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.diagnostics, [{ artifactIndex: 0, issues: validateWorkflow(content) }]);
  assert.ok(result.diagnostics?.[0]?.issues.some((issue) => issue.level === 'error'));
  assert.ok(result.diagnostics?.[0]?.issues.some((issue) => issue.level === 'warning'));
  assert.deepEqual(content, before);
});

test('workflow definition reminders do not prevent context validation or staging', async () => {
  const content = document();
  const host = service();
  const artifacts = [{ fileType: 'flow' as const, moduleId: 'business', content }];
  const validation = await host.validateArtifactsWithContext(artifacts);
  assert.equal(validation.ok, true, JSON.stringify(validation));
  assert.deepEqual(validation.diagnostics, [
    { artifactIndex: 0, issues: validateWorkflow(content) },
  ]);
  const staged = await host.stageArtifacts(artifacts);
  assert.equal(staged.ok, true, JSON.stringify(staged));
  assert.ok(staged.stageId);
  assert.deepEqual(staged.diagnostics, validation.diagnostics);
});
