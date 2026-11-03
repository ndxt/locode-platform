import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const loadSource = createRequire(import.meta.url);
const { flowDocumentToBackendFormat } = loadSource(
  '../vendor/claude-lib/packages/locode-mcp/src/flowDraft.ts',
);
const { buildWorkflowApprovalFragment } = loadSource(
  '../packages/schema/types/workflow-approval.ts',
);
const { normalizeWorkflowFlowIntent } = loadSource(
  '../packages/schema/types/workflow-flow-intent.ts',
);

// Isolated acceptance data; all three fragments use the editor's production constructor.
const scenarios: Record<string, unknown> = {};
for (const [mode, title, param] of [
  ['L', '出库验收－逐层审批', 'approverList'],
  ['S', '出库验收－并行会签', undefined],
  ['F', '出库验收－动态后加签', 'outbound-u1'],
] as const) {
  const request = {
    mode,
    nodeCode: 'APPROVE',
    param,
    reject: 'route',
    approveProperties: {
      stageCode: 'S1',
      optType: 'A',
      roleType: 'BJ',
      roleCode: 'macro-reviewers',
    },
    expansionProperties: {
      nodeCode: 'EXPAND',
      stageCode: 'S1',
      roleType: 'BJ',
      roleCode: 'macro-reviewers',
    },
    position: { x: 200, y: 180 },
  };
  let sequence = 0;
  const fragment = buildWorkflowApprovalFragment({
    ...request,
    idFactory: {
      nodeId: (prefix: string) => `out-${mode}-${prefix}-${++sequence}`,
      edgeId: () => `out-${mode}-edge-${++sequence}`,
    },
  });
  const terminalCodes = { agree: 'APPROVED', reject: 'REJECTED' };
  const document = normalizeWorkflowFlowIntent({
    id: `TEST_OUTBOUND_${mode}`,
    name: title,
    type: 'workflow-flow',
    attrs: { moduleId: 'test-module-outbound' },
    nodes: [
      {
        id: `out-${mode}-start`,
        type: 'start',
        x: 200,
        y: 60,
        properties: { nodeCode: 'START', stageCode: 'S1' },
      },
      ...fragment.nodes,
      ...Object.entries(terminalCodes).map(([outcome, nodeCode], index) => ({
        id: `out-${mode}-end-${outcome}`,
        type: 'end',
        x: 100 + index * 240,
        y: 550,
        properties: { nodeCode, stageCode: 'S1' },
      })),
    ],
    edges: [
      {
        id: `out-${mode}-entry`,
        startNodeId: `out-${mode}-start`,
        endNodeId: fragment.entryNodeId,
        properties: {},
      },
      ...fragment.edges,
      ...Object.keys(terminalCodes).map((outcome) => ({
        id: `out-${mode}-result-${outcome}`,
        startNodeId: fragment.resultNodeId,
        endNodeId: `out-${mode}-end-${outcome}`,
        properties: {
          transCondition: outcome === 'agree' ? fragment.passCondition : fragment.rejectCondition,
        },
      })),
    ],
  }).document;
  scenarios[mode] = {
    request,
    fragment,
    terminalCodes,
    document,
    nativeFlow: flowDocumentToBackendFormat(document),
  };
}
const fixture = {
  source: {
    generator: 'locode-www/scripts/generate-outbound-approval-fixtures.mts',
    constructor: 'packages/schema/types/workflow-approval.ts#buildWorkflowApprovalFragment',
    codec: 'vendor/claude-lib/packages/locode-mcp/src/flowDraft.ts#flowDocumentToBackendFormat',
  },
  scenarios,
};
const output = fileURLToPath(
  new URL(
    '../../locode-background-apis/src/test/resources/workflow/outbound-approval-macros.json',
    import.meta.url,
  ),
);
const body = JSON.stringify(fixture, null, 2) + '\n';
if (process.argv.includes('--check')) {
  assert.equal(await readFile(output, 'utf8'), body, 'Regenerate outbound approval fixtures.');
  console.log('All three outbound approval fixtures match the production macro and codec.');
} else {
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, body);
  console.log(output);
}
