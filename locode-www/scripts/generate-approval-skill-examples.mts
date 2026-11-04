import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createTaskPageTemplate } from '../packages/editor-plugins/workflow/src/flow-task-page-template.js';
import { changeLanguage } from '../packages/i18n/src/instance.js';

// Maintenance-only generator. Agent resources contain the resulting portable JSON,
// not this script or its editor/runtime dependencies.
// Run from locode-www:
// node vendor/claude-lib/node_modules/tsx/dist/cli.mjs scripts/generate-approval-skill-examples.mts [--check]
const loadSource = createRequire(import.meta.url);
const { layoutWorkflow }: typeof import('../packages/workflow-layout/src/index.js') = loadSource(
  '../packages/workflow-layout/src/index.ts',
);
const {
  buildWorkflowApprovalFragment,
}: typeof import('../packages/schema/types/workflow-approval.js') = loadSource(
  '../packages/schema/types/workflow-approval.ts',
);
const {
  normalizeWorkflowFlowIntent,
}: typeof import('../packages/schema/types/workflow-flow-intent.js') = loadSource(
  '../packages/schema/types/workflow-flow-intent.ts',
);

function fragment(mode: 'S' | 'L' | 'F', code: string, y: number, param?: string) {
  let sequence = 0;
  const role = { roleType: 'BJ', roleCode: '<actual-module-participant-role-code>' };
  return buildWorkflowApprovalFragment({
    mode,
    nodeCode: code,
    param,
    reject: 'route',
    position: { x: 0, y },
    approveProperties: {
      optType: 'A',
      optCode: mode === 'F' ? '<actual-dynamic-approval-page-id>' : '<actual-approval-page-id>',
      ...role,
    },
    expansionProperties: { nodeCode: 'SIGN_EXPAND', unitExp: 'flowUnit', ...role },
    idFactory: {
      nodeId: (prefix) => `node-${code.toLowerCase()}-${prefix}`,
      edgeId: () => `edge-${code.toLowerCase()}-${++sequence}`,
    },
  });
}

const sign = fragment('S', 'SIGN', 160);
const layer = fragment('L', 'LAYER', 500, 'approverList');
const free = fragment('F', 'FREE_CHAIN', 720, 'firstApprover');
const edge = (id: string, startNodeId: string, endNodeId: string, transCondition?: string) => ({
  id,
  startNodeId,
  endNodeId,
  properties: transCondition ? { transCondition } : {},
});
const authored = normalizeWorkflowFlowIntent({
  id: '4f8a91c2a00a',
  name: '审批流程示例',
  type: 'workflow-flow',
  attrs: {
    moduleId: '<actual-business-module-id>',
    flowTag: 'approval-example',
    expireOpt: 'O',
    layoutDirection: 'vertical',
    flowDesc:
      '组合教学示例：替换实际模块、办理页、办件角色和人员变量后使用。APPLY 供发起补正；L 保留非相邻复审，F 可能沿用此前同意记录自动完成。',
  },
  nodes: [
    { id: 'node-start', type: 'start', x: 52, y: 0, properties: { nodeName: '开始' } },
    {
      id: 'node-apply',
      type: 'commonly',
      x: 0,
      y: 60,
      properties: {
        nodeName: '发起与补正',
        nodeCode: 'APPLY',
        optType: 'A',
        optCode: '<actual-application-task-page-id>',
        optParam: '{"mode":"form"}',
        roleType: 'EN',
        powerExp: 'U(C)',
        unitExp: 'D(F)',
        noticeType: 'N',
        limitType: 'N',
        expireOpt: 'O',
      },
    },
    ...sign.nodes,
    ...layer.nodes,
    ...free.nodes,
    { id: 'node-end', type: 'end', x: 0, y: 940, properties: { nodeName: '审批通过结束' } },
    {
      id: 'node-rejected',
      type: 'end',
      x: 320,
      y: 940,
      properties: { nodeName: '审批否决结束' },
    },
  ],
  edges: [
    edge('edge-start-apply', 'node-start', 'node-apply'),
    edge('edge-apply-sign', 'node-apply', sign.entryNodeId),
    ...sign.edges,
    edge('edge-sign-pass', sign.resultNodeId, layer.entryNodeId, sign.passCondition),
    edge('edge-sign-reject', sign.resultNodeId, 'node-rejected', sign.rejectCondition),
    ...layer.edges,
    edge('edge-layer-pass', layer.resultNodeId, free.entryNodeId, layer.passCondition),
    edge('edge-layer-reject', layer.resultNodeId, 'node-rejected', layer.rejectCondition),
    ...free.edges,
    edge('edge-free-pass', free.resultNodeId, 'node-end', free.passCondition),
    edge('edge-free-reject', free.resultNodeId, 'node-rejected', free.rejectCondition),
  ],
  variables: [],
  stages: [],
  roles: [],
  organizes: [],
}).document;
const laidOut = await layoutWorkflow(authored, { operation: 'rearrange', direction: 'vertical' });
assert.equal(laidOut.status, 'candidate');

await changeLanguage('zh-CN');
const taskPage = {
  ...createTaskPageTemplate({
    submitGatewayId: '<actual-submit-api-runtime-id>',
    approvalMode: 'F',
  }),
  id: 'approval-task-example',
  docType: 'page',
  surface: 'page',
  name: '动态审批办理页示例',
  description:
    '结构示例：替换真实提交 API 的运行 ID，并配置其字段映射与业务终态回写。S/O/W/L 不使用下一审批人字段；普通 APPLY 需独立普通办理页。',
};
for (const [name, content] of [
  ['approval-flow.flow.json', laidOut.document],
  ['approval-task.page.json', taskPage],
] as const) {
  const path = fileURLToPath(
    new URL(`../skills/locode-flow/references/examples/${name}`, import.meta.url),
  );
  const body = JSON.stringify(content, null, 2) + '\n';
  if (process.argv.includes('--check')) {
    assert.equal((await readFile(path, 'utf8')).replaceAll('\r\n', '\n'), body, `${name} drifted`);
  } else {
    await writeFile(path, body);
  }
  console.log(`${process.argv.includes('--check') ? 'Checked' : 'Generated'} ${name}`);
}
