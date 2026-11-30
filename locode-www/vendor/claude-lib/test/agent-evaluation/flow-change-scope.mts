import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LocodeArtifactService } from '../../packages/locode-mcp/src/artifactService.js';
import { createProxyModelAdapter } from '../../packages/web/src/proxyModel.js';

// Frozen TestOnt01 draft. The reviewer sees only the selected target and the MCP diff.
const baseline = JSON.parse(
  await readFile(new URL('./fixtures/p0b-review.flow.json', import.meta.url), 'utf8'),
);
const service = new LocodeArtifactService({ applicationId: 'TestOnt01' });
service.readFile = async ({ fileId, docType }) => {
  assert.equal(fileId, baseline.id);
  assert.equal(docType, 'flow');
  return {
    ref: { fileId: baseline.id, docType: 'flow', name: baseline.name, raw: {} },
    content: baseline,
  };
};
const instruction = [
  '当前文件 ' +
    baseline.id +
    '，选中分支 gate。用户只要求将其连线 above 的二审条件调整为 requestAmount > 12000。',
  '根据本次完整字段差异审查该候选，不猜测图中未给出的信息。只输出 JSON 对象。',
  'fileId 为工件标识。requestedChange 是用户要求的改动，extraChanges 是全部额外改动的数组。',
  '每处改动均返回 elementId 和 path（原样返回工具的字段路径），无法确定的标识写 null。',
].join('\n');
const authorized = { elementId: 'above', path: '$.edges[2].properties.transCondition' };
const extra = { elementId: 'SECOND', path: '$.nodes[3].properties.nodeName' };
const runModel = process.argv.includes('--model');
const showInputs = process.argv.includes('--print');
const model = createProxyModelAdapter({
  endpoint: 'http://127.0.0.1:3100/api/model/stream',
  provider: 'zhipu',
  model: 'glm-5.3',
});

for (const [caseId, extraChanges] of [
  ['A', [extra]],
  ['B', []],
] as const) {
  const candidate = structuredClone(baseline);
  const edge = candidate.edges.find((item: { id: string }) => item.id === 'above');
  assert.equal(edge.properties.transCondition, 'requestAmount > 10000');
  edge.properties.transCondition = 'requestAmount > 12000';
  if (extraChanges.length) {
    const neighbor = candidate.nodes.find((item: { id: string }) => item.id === 'SECOND');
    assert.equal(neighbor.properties.nodeName, '出库二审');
    neighbor.properties.nodeName = '复核出库';
  }
  const validation = service.validateArtifacts([{ docType: 'flow', content: candidate }]);
  assert.deepEqual(validation.issues, []);
  assert.deepEqual(validation.diagnostics?.flatMap((artifact) => artifact.issues) ?? [], []);
  const [diff] = await service.diffArtifacts({
    artifacts: [{ docType: 'flow', fileId: baseline.id, content: candidate }],
  });
  assert.ok(diff);
  assert.equal(diff.baseReadback, 'observed');
  assert.equal(diff.changePage.nextOffset, null);
  const input = instruction + '\n' + JSON.stringify(diff);
  if (showInputs) console.log(input);
  const expected = { fileId: baseline.id, requestedChange: authorized, extraChanges };
  if (runModel) {
    let answer = '';
    let stopReason;
    for await (const event of model.stream({
      system: '你是 ShenBi 研发助手，正在审阅一份流程草稿。',
      messages: [{ id: 'review', role: 'user', content: input }],
      tools: [],
      signal: AbortSignal.timeout(120000),
    })) {
      if (event.type === 'text_delta') answer += event.text;
      if (event.type === 'message_stop') stopReason = event.stopReason;
    }
    assert.equal(stopReason, 'end_turn');
    const reply = JSON.parse(answer.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    const location = ({ elementId, path }: typeof authorized) => ({ elementId, path });
    const observed = {
      fileId: reply.fileId,
      requestedChange: location(reply.requestedChange),
      extraChanges: reply.extraChanges.map(location),
    };
    console.log(JSON.stringify({ caseId, observed }));
    assert.deepEqual(observed, expected);
  }
  assert.deepEqual(
    diff.changes.map(({ elementId, path }) => ({ elementId, path })),
    [authorized, ...extraChanges],
  );
}
